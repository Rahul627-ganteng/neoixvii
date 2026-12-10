-- ============================================================================
-- Pelanggan (riwayat per orang), rincian laporan harian, dan ulasan yang diisi admin
--   1. pelanggan            : satu baris per orang; pesanan tersambung lewat orders.pelanggan_id
--                             (otomatis dari nomor WhatsApp, atau dari nama kalau tanpa nomor)
--   2. pesanan lama         : semua pesanan yang sudah ada langsung dikelompokkan per orang
--   3. gabung / pindah      : gabungkan pelanggan yang ternyata orang yang sama, pindahkan pesanan
--   4. v_pelanggan          : ringkasan per orang (jumlah pesanan, total belanja, aplikasi, member)
--   5. ulasan_admin         : admin menulis ulasan + bintang dari menu Pesanan, langsung tampil
--   6. laporan_rincian      : apa saja yang terjual per hari, pelanggan baru vs langganan berulang
-- Jalankan di SQL Editor Supabase SETELAH 20261209000000_kampanye_sale_1212.sql. Aman dijalankan ulang.
-- Tidak mengubah status, stok, komisi, atau notifikasi pesanan mana pun.
-- ============================================================================

-- ---------------------------------------------------------------- 1. tabel pelanggan
create table if not exists public.pelanggan (
  id         bigint generated always as identity primary key,
  nama       text not null check (length(btrim(nama)) between 1 and 80),
  wa         text unique,
  email      text check (email is null or length(email) <= 120),
  catatan    text check (catatan is null or length(catatan) <= 1000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists pelanggan_nama_idx on public.pelanggan (lower(nama));
alter table public.pelanggan enable row level security;
drop policy if exists admin_semua on public.pelanggan;
create policy admin_semua on public.pelanggan for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.pelanggan from anon;

alter table public.orders add column if not exists pelanggan_id bigint references public.pelanggan(id) on delete set null;
create index if not exists orders_pelanggan_idx on public.orders (pelanggan_id, created_at desc);

-- cari pelanggan dari nomor WhatsApp (atau nama kalau tanpa nomor); buat baru kalau belum ada
create or replace function public._pelanggan_untuk(p_nama text, p_wa text)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  v_wa   text := public._rapikan_wa(p_wa);
  v_nama text := nullif(btrim(regexp_replace(coalesce(p_nama, ''), '\s+', ' ', 'g')), '');
  v_id   bigint;
begin
  if v_wa is not null then
    select id into v_id from public.pelanggan where wa = v_wa;
    if v_id is null then
      insert into public.pelanggan (nama, wa) values (left(coalesce(v_nama, '+' || v_wa), 80), v_wa)
      on conflict (wa) do update set updated_at = now()
      returning id into v_id;
    end if;
    return v_id;
  end if;
  if v_nama is null then return null; end if;
  select id into v_id from public.pelanggan where wa is null and lower(nama) = lower(left(v_nama, 80)) order by id limit 1;
  if v_id is null then
    insert into public.pelanggan (nama) values (left(v_nama, 80)) returning id into v_id;
  end if;
  return v_id;
end $$;
revoke execute on function public._pelanggan_untuk(text, text) from public, anon, authenticated;

-- pesanan baru (website, panel, affiliate) otomatis tersambung ke pelanggannya
create or replace function public._pesanan_pelanggan()
returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.pelanggan_id is null then
    new.pelanggan_id := public._pelanggan_untuk(new.customer_name, new.customer_wa);
  end if;
  return new;
exception when others then
  raise warning 'pelanggan pesanan gagal: %', sqlerrm;
  return new;
end $$;
revoke execute on function public._pesanan_pelanggan() from public, anon, authenticated;
drop trigger if exists pesanan_pelanggan on public.orders;
create trigger pesanan_pelanggan before insert or update of customer_wa, customer_name on public.orders
  for each row execute function public._pesanan_pelanggan();

-- ---------------------------------------------------------------- 2. pesanan lama → per orang
-- (hanya mengisi pelanggan_id; trigger lain di orders hanya jalan saat status berubah)
create or replace function public.susun_pelanggan()
returns int
language plpgsql security definer set search_path = '' as $$
declare r record; v_awal bigint; n int := 0;
begin
  if session_user not in ('postgres', 'supabase_admin') and not public.is_admin() then raise exception 'Hanya admin'; end if;
  select coalesce(max(id), 0) into v_awal from public.pelanggan;
  for r in select id, customer_name, customer_wa from public.orders where pelanggan_id is null order by created_at loop
    update public.orders set pelanggan_id = public._pelanggan_untuk(r.customer_name, r.customer_wa) where id = r.id;
    n := n + 1;
  end loop;
  -- pelanggan yang baru dibuat memakai nama dari pesanan terbarunya
  update public.pelanggan p set nama = x.nama
  from (select distinct on (pelanggan_id) pelanggan_id, left(btrim(regexp_replace(customer_name, '\s+', ' ', 'g')), 80) as nama
        from public.orders where pelanggan_id is not null and btrim(coalesce(customer_name, '')) <> ''
        order by pelanggan_id, (customer_name = lower(customer_name)), created_at desc) x  -- utamakan nama yang ada huruf besarnya
  where x.pelanggan_id = p.id and p.id > v_awal;
  return n;
end $$;
revoke execute on function public.susun_pelanggan() from public, anon;
grant execute on function public.susun_pelanggan() to authenticated;
select public.susun_pelanggan();

-- ---------------------------------------------------------------- 3. gabung & pindah
-- Gabungkan beberapa pelanggan ke satu (pesanan ikut pindah). Nomor/email yang hilang diisi dari yang digabung,
-- nomor lain dicatat di catatan supaya tidak hilang.
create or replace function public.gabung_pelanggan(p_utama bigint, p_lain bigint[])
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u public.pelanggan; r public.pelanggan; n int := 0; m int; v_digabung int := 0;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  select * into u from public.pelanggan where id = p_utama for update;
  if u.id is null then raise exception 'Pelanggan utama tidak ditemukan'; end if;
  for r in select * from public.pelanggan where id = any(coalesce(p_lain, '{}')) and id <> p_utama order by id for update loop
    update public.orders set pelanggan_id = u.id where pelanggan_id = r.id;
    get diagnostics m = row_count; n := n + m;
    delete from public.pelanggan where id = r.id;
    if u.wa is null and r.wa is not null then
      u.wa := r.wa;
    elsif r.wa is not null and r.wa <> u.wa then
      u.catatan := left(concat_ws(E'\n', u.catatan, 'No. lain: +' || r.wa), 1000);
    end if;
    u.email := coalesce(u.email, r.email);
    if r.catatan is not null then u.catatan := left(concat_ws(E'\n', u.catatan, r.catatan), 1000); end if;
    v_digabung := v_digabung + 1;
  end loop;
  update public.pelanggan set wa = u.wa, email = u.email, catatan = u.catatan, updated_at = now() where id = u.id;
  return jsonb_build_object('id', u.id, 'digabung', v_digabung, 'pesanan_dipindah', n);
end $$;
revoke execute on function public.gabung_pelanggan(bigint, bigint[]) from public, anon;
grant execute on function public.gabung_pelanggan(bigint, bigint[]) to authenticated;

-- Pindahkan satu pesanan ke pelanggan lain; p_pelanggan null = jadikan pelanggan baru (memisahkan yang salah gabung)
create or replace function public.pindah_pesanan_pelanggan(p_order bigint, p_pelanggan bigint default null)
returns bigint
language plpgsql security definer set search_path = '' as $$
declare o public.orders; v_id bigint := p_pelanggan; v_wa text;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null then raise exception 'Pesanan tidak ditemukan'; end if;
  if v_id is null then
    v_wa := public._rapikan_wa(o.customer_wa);
    if v_wa is not null and exists (select 1 from public.pelanggan where wa = v_wa) then v_wa := null; end if;
    insert into public.pelanggan (nama, wa)
    values (left(coalesce(nullif(btrim(o.customer_name), ''), 'Tanpa nama'), 80), v_wa) returning id into v_id;
  elsif not exists (select 1 from public.pelanggan where id = v_id) then
    raise exception 'Pelanggan tujuan tidak ditemukan';
  end if;
  update public.orders set pelanggan_id = v_id where id = o.id;
  -- pelanggan lama yang jadi kosong dibiarkan; bisa dihapus dari menu Pelanggan
  return v_id;
end $$;
revoke execute on function public.pindah_pesanan_pelanggan(bigint, bigint) from public, anon;
grant execute on function public.pindah_pesanan_pelanggan(bigint, bigint) to authenticated;

-- ---------------------------------------------------------------- 4. ringkasan per pelanggan
create or replace view public.v_pelanggan with (security_invoker = true) as
select p.id, p.nama, p.wa, p.email, p.catatan, p.created_at, p.updated_at,
       coalesce(s.pesanan, 0)  as pesanan,          -- dibayar / aktif / selesai
       coalesce(s.semua, 0)    as pesanan_semua,    -- termasuk menunggu bayar & batal
       coalesce(s.belanja, 0)  as belanja,
       s.pertama, s.terakhir,
       coalesce(s.aktif, 0)    as langganan_aktif,
       s.berakhir_terdekat,
       coalesce(a.aplikasi, '{}'::text[]) as aplikasi,
       m.id as member_id, m.is_active as member_aktif, m.kode_ajak, m.token as member_token
from public.pelanggan p
left join lateral (
  select count(*) filter (where o.status in ('dibayar', 'aktif', 'selesai'))::int as pesanan,
         count(*)::int as semua,
         coalesce(sum(o.total) filter (where o.status in ('dibayar', 'aktif', 'selesai')), 0)::bigint as belanja,
         min(o.created_at) filter (where o.status <> 'batal') as pertama,
         max(o.created_at) filter (where o.status <> 'batal') as terakhir,
         count(*) filter (where o.status = 'aktif')::int as aktif,
         min(coalesce(o.ends_earliest, o.ends_on)) filter (where o.status = 'aktif' and o.ends_on >= (now() at time zone 'Asia/Jakarta')::date) as berakhir_terdekat
  from public.orders o where o.pelanggan_id = p.id
) s on true
left join lateral (
  select array_agg(distinct i.app_name order by i.app_name) as aplikasi
  from public.order_items i join public.orders o on o.id = i.order_id
  where o.pelanggan_id = p.id and o.status in ('dibayar', 'aktif', 'selesai')
) a on true
left join public.members m on m.wa = p.wa;
revoke all on public.v_pelanggan from anon;
grant select on public.v_pelanggan to authenticated;

-- ---------------------------------------------------------------- 5. ulasan dari admin
-- p_ulasan: [{"app": "<nama aplikasi di pesanan>", "rating": 1-5, "isi": "…"}]
-- Nama tampil kosong = nama pembeli disamarkan ("Siti A."). p_tampil = langsung tampil di website.
-- Link ulasan/garansi pembeli tetap bisa dipakai (garansi tetap jalan); ulasan admin tidak tertimpa.
create or replace function public.ulasan_admin(p_kode text, p_ulasan jsonb, p_nama text default null, p_tampil boolean default true)
returns int
language plpgsql security definer set search_path = '' as $$
declare
  o      public.orders;
  e      jsonb;
  v_app  record;
  v_id   bigint;
  v_isi  text;
  v_nil  int;
  v_nama text;
  v_n    int := 0;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  select * into o from public.orders where code = p_kode;
  if o.id is null then raise exception 'Pesanan % tidak ditemukan', p_kode; end if;
  if p_ulasan is null or jsonb_typeof(p_ulasan) <> 'array' or jsonb_array_length(p_ulasan) = 0 then
    raise exception 'Isi minimal satu ulasan';
  end if;
  if jsonb_array_length(p_ulasan) > 10 then raise exception 'Maksimal 10 aplikasi per pesanan'; end if;
  v_nama := coalesce(nullif(btrim(p_nama), ''), public.samarkan_nama(o.customer_name));
  if length(v_nama) > 40 then raise exception 'Nama tampil maksimal 40 huruf'; end if;
  for e in select * from jsonb_array_elements(p_ulasan) loop
    v_nil := case when (e->>'rating') ~ '^[1-5]$' then (e->>'rating')::int end;
    if v_nil is null then raise exception 'Nilai harus 1 sampai 5 bintang'; end if;
    v_isi := nullif(btrim(regexp_replace(coalesce(e->>'isi', ''), '[\r\n]{3,}', E'\n\n', 'g')), '');
    if length(v_isi) > 600 then raise exception 'Ulasan maksimal 600 huruf'; end if;
    select a.id, coalesce(a.name, oi.app_name) as name into v_app
    from public.order_items oi
    left join public.variants v on v.id = oi.variant_id
    left join public.plan_groups g on g.id = v.group_id
    left join public.apps a on a.id = g.app_id
    where oi.order_id = o.id and (coalesce(a.name, oi.app_name) = e->>'app' or oi.app_name = e->>'app')
    limit 1;
    if not found then raise exception 'Aplikasi % tidak ada di pesanan ini', e->>'app'; end if;
    v_id := coalesce(v_app.id, public.cocokkan_app(v_app.name));
    insert into public.reviews (order_id, app_id, app_name, rating, body, display_name, lang, purchased_on, status)
    values (o.id, v_id, v_app.name, v_nil, v_isi, v_nama, o.lang, (o.created_at at time zone 'Asia/Jakarta')::date,
            case when p_tampil then 'tampil' else 'menunggu' end)
    on conflict (order_id, app_name) do update
      set rating = excluded.rating, body = excluded.body, display_name = excluded.display_name, app_id = excluded.app_id,
          status = case when p_tampil then 'tampil' else public.reviews.status end, updated_at = now();
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function public.ulasan_admin(text, jsonb, text, boolean) from public, anon;
grant execute on function public.ulasan_admin(text, jsonb, text, boolean) to authenticated;

-- ---------------------------------------------------------------- 6. rincian laporan
-- Per hari (tanggal dibayar, WIB): pesanan, omzet, HPP, komisi, apa saja yang terjual, dan siapa yang beli.
-- Ditambah: pelanggan unik / baru / berulang dan 10 pelanggan dengan belanja terbesar di rentang itu.
create or replace function public.laporan_rincian(p_dari date, p_sampai date)
returns jsonb
language plpgsql stable security invoker set search_path = '' as $$
declare v jsonb;
begin
  if not public.is_admin() then raise exception 'Hanya admin'; end if;
  if p_dari is null or p_sampai is null or p_sampai < p_dari then raise exception 'Rentang tanggal tidak valid'; end if;
  if p_sampai - p_dari > 400 then raise exception 'Rentang rincian maksimal 400 hari'; end if;

  with o as (
    select o.id, o.code, o.customer_name, o.total, o.channel, o.pelanggan_id, o.created_at, o.member_id,
           (coalesce(o.paid_at, o.delivered_at, o.created_at) at time zone 'Asia/Jakarta')::date as tgl
    from public.orders o
    where o.status in ('dibayar', 'aktif', 'selesai')
  ), o2 as (
    select o.*, coalesce((select sum(commission) from public.affiliate_sales a where a.order_id = o.id), 0)::bigint as komisi
    from o where o.tgl between p_dari and p_sampai
  ), i as (
    select i.order_id, i.app_name, i.plan_label, i.variant_label, greatest(coalesce(i.qty, 1), 1) as qty, i.price, i.hpp,
           o2.tgl, o2.total, sum(i.price) over (partition by i.order_id) as normal
    from public.order_items i join o2 on o2.id = i.order_id
  ), i2 as (
    select i.*, (case when normal > 0 then round(price::numeric * total / normal) else price end)::bigint as bayar from i
  ), pertama as (
    select pelanggan_id, min(tgl) as tgl from o where pelanggan_id is not null group by pelanggan_id
  )
  select jsonb_build_object(
    'dari', p_dari, 'sampai', p_sampai,
    'hari', coalesce((select jsonb_agg(h order by h->>'tgl' desc) from (
      select jsonb_build_object(
        'tgl', d.tgl,
        'pesanan', (select count(*) from o2 where o2.tgl = d.tgl),
        'omzet', (select coalesce(sum(total), 0) from o2 where o2.tgl = d.tgl),
        'hpp', (select coalesce(sum(coalesce(hpp, 0)), 0) from i2 where i2.tgl = d.tgl),
        'komisi', (select coalesce(sum(komisi), 0) from o2 where o2.tgl = d.tgl),
        'tanpa_hpp', (select count(*) from i2 where i2.tgl = d.tgl and hpp is null),
        'item', (select coalesce(jsonb_agg(jsonb_build_object('app', app_name, 'paket', paket, 'qty', qty, 'omzet', omzet) order by omzet desc, app_name), '[]'::jsonb)
                 from (select app_name, concat_ws(' · ', nullif(plan_label, ''), nullif(variant_label, '')) as paket,
                              sum(qty)::int as qty, sum(bayar)::bigint as omzet
                       from i2 where i2.tgl = d.tgl group by 1, 2) x),
        'daftar', (select coalesce(jsonb_agg(jsonb_build_object('kode', o2.code, 'nama', o2.customer_name, 'total', o2.total,
                                    'pelanggan', o2.pelanggan_id, 'baru', p.tgl = o2.tgl, 'member', o2.member_id is not null, 'sumber', o2.channel)
                                    order by o2.created_at), '[]'::jsonb)
                   from o2 left join pertama p on p.pelanggan_id = o2.pelanggan_id where o2.tgl = d.tgl)
      ) as h
      from (select distinct tgl from o2) d) z), '[]'::jsonb),
    'pelanggan', (select jsonb_build_object(
        'unik', count(distinct o2.pelanggan_id),
        'baru', count(distinct o2.pelanggan_id) filter (where p.tgl between p_dari and p_sampai),
        'berulang', count(distinct o2.pelanggan_id) filter (where p.tgl < p_dari),
        'member', count(*) filter (where o2.member_id is not null))
      from o2 left join pertama p on p.pelanggan_id = o2.pelanggan_id),
    'top', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'nama', nama, 'wa', wa, 'pesanan', n, 'belanja', belanja) order by belanja desc) from (
        select pl.id, pl.nama, pl.wa, count(*)::int as n, sum(o2.total)::bigint as belanja
        from o2 join public.pelanggan pl on pl.id = o2.pelanggan_id
        group by pl.id, pl.nama, pl.wa order by sum(o2.total) desc limit 10) t), '[]'::jsonb)
  ) into v;
  return v;
end $$;
revoke execute on function public.laporan_rincian(date, date) from public, anon;
grant execute on function public.laporan_rincian(date, date) to authenticated;

-- cek cepat: jumlah pelanggan & pesanan yang sudah tersambung
select (select count(*) from public.pelanggan) as pelanggan,
       (select count(*) from public.orders where pelanggan_id is not null) as pesanan_tersambung,
       (select count(*) from public.orders where pelanggan_id is null) as pesanan_belum;
