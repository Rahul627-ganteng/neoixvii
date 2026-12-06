-- ============================================================================
-- Kampanye "Sale 12.12" (9 – 12 Desember 2026) + promo reseller 155K (s.d. 12 Des)
--   • 1 promo + 6 paket utama (Tangga Hemat CapCut = 3 pilihan) + 8 satuan durasi panjang = 16 bundle.
--   • Hero: Kreator Setahun (Canva Team Pro + Lightroom Plus Preset + CapCut Sharing, 1 tahun).
--   • Harga normal = harga katalog live per 6 Des 2026. Semua harga promo sudah dicek di atas HPP + margin minimum.
--   • harga_tetap = false: kalau HPP di panel lebih tinggi dari data terakhir, website otomatis menaikkan
--     harga ke batas aman, jadi tidak ada paket yang dijual rugi. Lihat hasil cek di bagian paling bawah.
--   • Satuan Disney+ 3 bulan: HPP-nya belum terisi di data terakhir. Kalau di panel masih kosong, website
--     menampilkan harga normal (120K) sampai HPP diisi.
--   • Stok bundle = slot promo; berkurang otomatis tiap pesanan, bundle hilang sendiri kalau habis / lewat 12 Des.
-- Aman dijalankan ulang: kampanye lama berjudul sama dihapus dulu, lalu dibuat ulang.
-- ============================================================================
do $$
declare
  v_promo  bigint;
  v_bundle bigint;
  v_var    bigint;
  v_sort   int;
  b        jsonb;
  it       jsonb;
  i        int := 0;
  v_paket constant jsonb := '{
    "canva_1t":   {"code": "V0107", "app": "Canva",           "varian": "1 Tahun"},
    "canva_6b":   {"code": "V0106", "app": "Canva",           "varian": "6 Bulan"},
    "canva_head": {"code": "V0111", "app": "Canva",           "varian": "1 Tahun (Gar 6)"},
    "lr_preset":  {"code": "V0145", "app": "Lightroom Pro",   "varian": "1 Tahun Preset"},
    "capcut_3b":  {"code": "V0135", "app": "Capcut",          "varian": "3 Bulan"},
    "capcut_6b":  {"code": "V0136", "app": "Capcut",          "varian": "6 Bulan"},
    "capcut_1t":  {"code": "V0137", "app": "Capcut",          "varian": "1 Tahun"},
    "gemini_6b":  {"code": "V0178", "app": "Gemini AI",       "varian": "6 Bulan"},
    "yt_6b":      {"code": "V0079", "app": "Youtube Indplan", "varian": "6 Bulan"},
    "nf_3b":      {"code": "V0006", "app": "Netflix",         "varian": "3 Bulan"},
    "dis_3b":     {"code": "V0023", "app": "Disney+",         "varian": "3 Bulan Prem"},
    "claude_1b":  {"code": "V0097", "app": "Claude AI",       "varian": "5U 1 Bulan"},
    "meitu_1b":   {"code": "V0152", "app": "Meitu VIP+",      "varian": "1 Bulan"}
  }'::jsonb;
  v_bundles constant jsonb := '[
    {"name": "Kreator Setahun", "name_en": "Creator Year", "price": 289000, "stock": 12, "best": true,
     "desc": "Trio editing paling laku: Canva Team Pro + Lightroom Plus Preset + CapCut Sharing, semuanya aktif 1 tahun.",
     "desc_en": "Our best-selling editing trio: Canva Team Pro + Lightroom Plus Preset + CapCut Sharing, all active for 1 year.",
     "items": [["canva_1t", 1], ["lr_preset", 1], ["capcut_1t", 1]]},
    {"name": "Kreator Hemat 6 Bulan", "name_en": "Creator Saver, 6 Months", "price": 179000, "stock": 12, "best": false,
     "desc": "Canva Team Pro 6 bulan + CapCut Sharing 6 bulan + Lightroom Plus Preset 1 tahun.",
     "desc_en": "Canva Team Pro 6 months + CapCut Sharing 6 months + Lightroom Plus Preset 1 year.",
     "items": [["canva_6b", 1], ["capcut_6b", 1], ["lr_preset", 1]]},
    {"name": "Estetik Setahun", "name_en": "Aesthetic Year", "price": 89000, "stock": 12, "best": false,
     "desc": "Canva Team Pro 1 tahun + Lightroom Plus Preset 1 tahun.",
     "desc_en": "Canva Team Pro 1 year + Lightroom Plus Preset 1 year.",
     "items": [["canva_1t", 1], ["lr_preset", 1]]},
    {"name": "Tangga Hemat CapCut 3 Bulan", "name_en": "CapCut Saver Ladder, 3 Months", "price": 69000, "stock": 12, "best": false,
     "desc": "CapCut Sharing 3 bulan, sekitar Rp23.000 per bulan.",
     "desc_en": "CapCut Sharing for 3 months, about Rp23,000 a month.",
     "items": [["capcut_3b", 1]]},
    {"name": "Tangga Hemat CapCut 6 Bulan", "name_en": "CapCut Saver Ladder, 6 Months", "price": 119000, "stock": 12, "best": false,
     "desc": "CapCut Sharing 6 bulan, sekitar Rp19.850 per bulan.",
     "desc_en": "CapCut Sharing for 6 months, about Rp19,850 a month.",
     "items": [["capcut_6b", 1]]},
    {"name": "Tangga Hemat CapCut 1 Tahun", "name_en": "CapCut Saver Ladder, 1 Year", "price": 219000, "stock": 12, "best": false,
     "desc": "CapCut Sharing 1 tahun, sekitar Rp18.250 per bulan.",
     "desc_en": "CapCut Sharing for 1 year, about Rp18,250 a month.",
     "items": [["capcut_1t", 1]]},
    {"name": "Bos Desain Setahun", "name_en": "Design Boss Year", "price": 169000, "stock": 12, "best": false,
     "desc": "Canva Head 1 tahun (kamu pegang akunnya, bisa undang tim) + Lightroom Plus Preset 1 tahun.",
     "desc_en": "Canva Head for 1 year (you own the account and can invite your team) + Lightroom Plus Preset 1 year.",
     "items": [["canva_head", 1], ["lr_preset", 1]]},
    {"name": "Sultan Kreator + AI", "name_en": "Creator Sultan + AI", "price": 399000, "stock": 12, "best": false,
     "desc": "Canva Team Pro + Lightroom Plus Preset + CapCut Sharing 1 tahun, ditambah Gemini AI Pro 6 bulan.",
     "desc_en": "Canva Team Pro + Lightroom Plus Preset + CapCut Sharing for 1 year, plus Gemini AI Pro for 6 months.",
     "items": [["canva_1t", 1], ["lr_preset", 1], ["capcut_1t", 1], ["gemini_6b", 1]]},
    {"name": "12.12 · Gemini AI Pro 6 Bulan", "name_en": "12.12 · Gemini AI Pro 6 Months", "price": 115000, "stock": 12, "best": false,
     "desc": "Satuan durasi panjang: Gemini AI Pro 6 bulan.", "desc_en": "Long-duration single: Gemini AI Pro for 6 months.",
     "items": [["gemini_6b", 1]]},
    {"name": "12.12 · YouTube Premium 6 Bulan", "name_en": "12.12 · YouTube Premium 6 Months", "price": 105000, "stock": 12, "best": false,
     "desc": "Satuan durasi panjang: YouTube Premium 6 bulan.", "desc_en": "Long-duration single: YouTube Premium for 6 months.",
     "items": [["yt_6b", 1]]},
    {"name": "12.12 · Netflix 1P1U 3 Bulan", "name_en": "12.12 · Netflix 1P1U 3 Months", "price": 115000, "stock": 12, "best": false,
     "desc": "Satuan durasi panjang: Netflix 1P1U 3 bulan.", "desc_en": "Long-duration single: Netflix 1P1U for 3 months.",
     "items": [["nf_3b", 1]]},
    {"name": "12.12 · Disney+ Premium 3 Bulan", "name_en": "12.12 · Disney+ Premium 3 Months", "price": 115000, "stock": 12, "best": false,
     "desc": "Satuan durasi panjang: Disney+ Sharing Premium 3 bulan.", "desc_en": "Long-duration single: Disney+ Shared Premium for 3 months.",
     "items": [["dis_3b", 1]]},
    {"name": "12.12 · Claude AI 1 Bulan", "name_en": "12.12 · Claude AI 1 Month", "price": 105000, "stock": 12, "best": false,
     "desc": "Claude AI Sharing 5U 1 bulan.", "desc_en": "Claude AI Shared 5U for 1 month.",
     "items": [["claude_1b", 1]]},
    {"name": "12.12 · Meitu VIP+ 1 Bulan", "name_en": "12.12 · Meitu VIP+ 1 Month", "price": 33000, "stock": 12, "best": false,
     "desc": "Meitu VIP+ 1 bulan.", "desc_en": "Meitu VIP+ for 1 month.",
     "items": [["meitu_1b", 1]]},
    {"name": "12.12 · Canva Team Pro 1 Tahun", "name_en": "12.12 · Canva Team Pro 1 Year", "price": 45000, "stock": 12, "best": false,
     "desc": "Satuan durasi panjang: Canva Team Pro 1 tahun.", "desc_en": "Long-duration single: Canva Team Pro for 1 year.",
     "items": [["canva_1t", 1]]},
    {"name": "12.12 · Lightroom Plus Preset 1 Tahun", "name_en": "12.12 · Lightroom Plus Preset 1 Year", "price": 59000, "stock": 12, "best": false,
     "desc": "Satuan durasi panjang: Lightroom Plus Preset 1 tahun.", "desc_en": "Long-duration single: Lightroom Plus Preset for 1 year.",
     "items": [["lr_preset", 1]]}
  ]'::jsonb;
  v_mulai  constant date := '2026-12-09';
  v_sampai constant date := '2026-12-12';
  v_key    text;
  v_cek    record;
begin
  -- 1. pastikan semua kode varian masih menunjuk paket yang benar
  for v_key in select jsonb_object_keys(v_paket) loop
    select v.id, a.name as app, v.label into v_cek
    from public.variants v
    join public.plan_groups g on g.id = v.group_id
    join public.apps a on a.id = g.app_id
    where v.code = v_paket->v_key->>'code';
    if v_cek.id is null then
      raise exception 'Kode % (%) tidak ada di katalog. Sesuaikan kodenya di file ini.', v_paket->v_key->>'code', v_key;
    end if;
    if v_cek.app <> v_paket->v_key->>'app' or v_cek.label <> v_paket->v_key->>'varian' then
      raise exception 'Kode % sekarang berisi "% %", bukan "% %". Sesuaikan kodenya di file ini.',
        v_paket->v_key->>'code', v_cek.app, v_cek.label, v_paket->v_key->>'app', v_paket->v_key->>'varian';
    end if;
  end loop;

  -- 2. hapus kampanye lama dengan judul sama (pesanan lama tetap tercatat)
  delete from public.bundles where promo_id in (select id from public.promos where title = 'Sale 12.12');
  delete from public.promos where title = 'Sale 12.12';

  -- 3. promo
  select coalesce(min(sort), 0) - 10 into v_sort from public.promos;   -- tampil paling atas
  insert into public.promos (title, title_en, body, body_en, link_url, lencana, warna, starts_on, ends_on, is_active, sort, hitung_mundur)
  values ('Sale 12.12', '12.12 Sale',
          'Sale akhir tahun: trio Canva + Lightroom Plus Preset + CapCut setahun cuma 289K, 6 paket pilihan, plus satuan durasi panjang (Gemini, YouTube, Claude, nonton). Slot terbatas, hanya 9 – 12 Desember.',
          'Year-end sale: the Canva + Lightroom Plus Preset + CapCut trio for a full year at just 289K, 6 picks, plus long-duration singles (Gemini, YouTube, Claude, streaming). Limited slots, 9 – 12 December only.',
          '/promo/', 'Sampai 12 Des', '#e61e32', v_mulai, v_sampai, true, v_sort, true)
  returning id into v_promo;

  -- 4. bundle
  select coalesce(max(sort), 0) into v_sort from public.bundles;
  for b in select * from jsonb_array_elements(v_bundles) loop
    i := i + 1;
    insert into public.bundles (name, name_en, description, description_en, price, harga_tetap, stock_qty, best_deal,
                                promo_id, starts_on, ends_on, is_active, sort)
    values (b->>'name', b->>'name_en', b->>'desc', b->>'desc_en', (b->>'price')::int, false, (b->>'stock')::int,
            (b->>'best')::boolean, v_promo, v_mulai, v_sampai, true, v_sort + i * 10)
    returning id into v_bundle;
    for it in select * from jsonb_array_elements(b->'items') loop
      select id into v_var from public.variants where code = v_paket->(it->>0)->>'code';
      insert into public.bundle_items (bundle_id, variant_id, qty) values (v_bundle, v_var, (it->>1)::int);
    end loop;
  end loop;
end $$;

-- 5. program reseller: 155K untuk 12 slot pertama, sampai 12 Des 23.59 WIB.
--    Website belum bisa menghitung slot otomatis: setelah 12 booking lunas, ubah harga promo ke 199.000
--    di panel admin (menu Reseller), atau tutup periodenya.
update public.reseller_program set
  aktif = true,
  label_promo = 'Promo 12.12',
  periode_teks = 'Harga 155K khusus 12 slot pertama, sampai 12 Desember',
  harga_promo = 155000,
  mulai = '2026-12-06 00:00:00+07',
  sampai = '2026-12-12 23:59:59+07',
  slot_teks = 'Cuma 12 slot di harga 155K. Slot berikutnya naik jadi 199K.',
  updated_at = now()
where id = 1;

-- 6. cek hasil: harga_tampil harus sama dengan price. Kalau lebih tinggi, berarti HPP di panel sudah naik
--    dan website memakai batas aman; sesuaikan harga di poster/video atau naikkan harganya di menu Promo & bundle.
select b.name, b.price as harga_promo, a.harga_tampil, a.total_normal, b.stock_qty as slot, a.semua_tersedia
from public.bundles b
join public.v_bundle_admin a on a.id = b.id
where b.promo_id = (select id from public.promos where title = 'Sale 12.12')
order by b.sort;
