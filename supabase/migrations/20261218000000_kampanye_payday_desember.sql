-- ============================================================================
-- Kampanye "Payday Sale Desember" (25 – 31 Desember 2026): 1 promo + 12 bundle.
--   • Isi, harga, dan stok sama dengan Payday Sale 29 Nov – 3 Des (file 20261129000000).
--   • 9 bundle sama seperti Tanggal Tua Sale (stok sama); Canva + Lightroom jadi Rp95.000.
--     "Maraton Nonton" tidak ikut: varian Disney+ Sharing 6U 1 Bulan (V0026) sudah tidak aktif di katalog.
--   • 3 bundle baru (deal breaker gajian): Bebas Iklan 3 Bulan, Nonton Empat Layar, Kebut Tugas Akhir.
--   • Semua bundle terikat ke promo ini (promo_id), aktif 29 Nov – 3 Des, lalu hilang sendiri.
--   • Stok bundle = jumlah slot promo; berkurang otomatis setiap ada pesanan.
--   • harga_tetap = false: kalau HPP di panel sudah naik, website otomatis menaikkan harga
--     ke batas aman (HPP + margin minimum), jadi tidak ada paket yang dijual rugi.
--   • "3 bulan" untuk Canva Head dan ChatGPT Plus = paket 1 bulan × 3 (bundle_items.qty).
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
  -- kode varian + nama aplikasi yang diharapkan (dicek supaya tidak salah paket kalau kode pernah berubah)
  v_paket constant jsonb := '{
    "capcut_3b":   {"code": "V0135", "app": "Capcut",        "varian": "3 Bulan"},
    "capcut_6b":   {"code": "V0136", "app": "Capcut",        "varian": "6 Bulan"},
    "capcut_1t":   {"code": "V0137", "app": "Capcut",        "varian": "1 Tahun"},
    "lr_preset":   {"code": "V0145", "app": "Lightroom Pro", "varian": "1 Tahun Preset"},
    "canva_tp_1t": {"code": "V0107", "app": "Canva",         "varian": "1 Tahun"},
    "canva_head":  {"code": "V0110", "app": "Canva",         "varian": "Head 1 Bulan"},
    "gemini_1t":   {"code": "V0101", "app": "Gemini AI",     "varian": "1 Tahun Priv"},
    "gpt_8u_1b":   {"code": "V0090", "app": "Chatgpt Plus",  "varian": "8U 1 Bulan"},
    "spotify_3b":  {"code": "V0172", "app": "Spotify",            "varian": "Indplan 3 Bulan"},
    "yt_3b":       {"code": "V0078", "app": "Youtube Indplan",    "varian": "3 Bulan"},
    "nf_1b":       {"code": "V0004", "app": "Netflix",            "varian": "1 Bulan"},
    "viu_prem_1b": {"code": "V0019", "app": "Viu",                "varian": "1B Sharing"},
    "prime_1b":    {"code": "V0052", "app": "Amazon Prime Video", "varian": "1 Bulan (2 User)"},
    "hbo_1b":      {"code": "V0048", "app": "HBO STANDAR",        "varian": "1 Bulan"},
    "grammarly_1b":{"code": "V0156", "app": "Grammarly",          "varian": "1 Bulan"},
    "quillbot_1b": {"code": "V0160", "app": "Quillbot",           "varian": "1 Bulan"},
    "scribd_1b":   {"code": "V0167", "app": "Scribd",             "varian": "1 Bulan"},
    "wps_1t":      {"code": "V0159", "app": "WPS Pro",            "varian": "1 Tahun"}
  }'::jsonb;
  v_bundles constant jsonb := '[
    {"name": "Bos Desain 3 Bulan", "name_en": "Design Boss 3 Months", "price": 149000, "stock": 12, "best": true,
     "desc": "Canva Head 3 bulan (bisa undang tim) + Lightroom Plus Preset 1 tahun.",
     "desc_en": "Canva Head for 3 months (invite your team) + Lightroom Plus Preset 1 year.",
     "items": [["canva_head", 3], ["lr_preset", 1]]},
    {"name": "Estetik Setahun Anti Boncos", "name_en": "Aesthetic Year, Budget Safe", "price": 95000, "stock": 20, "best": false,
     "desc": "Dua aplikasi setahun: Canva Team Pro 1 tahun + Lightroom Plus Preset 1 tahun.",
     "desc_en": "Two apps for a full year: Canva Team Pro 1 year + Lightroom Plus Preset 1 year.",
     "items": [["canva_tp_1t", 1], ["lr_preset", 1]]},
    {"name": "Sultan Konten Setahun", "name_en": "Content Sultan, 1 Year", "price": 299000, "stock": 5, "best": false,
     "desc": "Paket kreator paling lengkap: CapCut Sharing 1 tahun + Lightroom Plus Preset 1 tahun + Canva Team Pro 1 tahun.",
     "desc_en": "The complete creator kit: CapCut Sharing 1 year + Lightroom Plus Preset 1 year + Canva Team Pro 1 year.",
     "items": [["capcut_1t", 1], ["lr_preset", 1], ["canva_tp_1t", 1]]},
    {"name": "Tangga Hemat CapCut 3 Bulan", "name_en": "CapCut Saver Ladder, 3 Months", "price": 69000, "stock": 7, "best": false,
     "desc": "CapCut Sharing 3 bulan. Makin panjang durasinya, makin murah per bulannya.",
     "desc_en": "CapCut Sharing for 3 months. The longer you go, the cheaper each month gets.",
     "items": [["capcut_3b", 1]]},
    {"name": "Tangga Hemat CapCut 6 Bulan", "name_en": "CapCut Saver Ladder, 6 Months", "price": 125000, "stock": 5, "best": false,
     "desc": "CapCut Sharing 6 bulan, jatuhnya sekitar Rp20.800 per bulan.",
     "desc_en": "CapCut Sharing for 6 months, about Rp20,800 a month.",
     "items": [["capcut_6b", 1]]},
    {"name": "Tangga Hemat CapCut 1 Tahun", "name_en": "CapCut Saver Ladder, 1 Year", "price": 219000, "stock": 3, "best": false,
     "desc": "CapCut Sharing 1 tahun, jatuhnya sekitar Rp18.250 per bulan. Slot paling sedikit.",
     "desc_en": "CapCut Sharing for 1 year, about Rp18,250 a month. Fewest slots.",
     "items": [["capcut_1t", 1]]},
    {"name": "Duo Otak Encer", "name_en": "Big Brain Duo", "price": 229000, "stock": 7, "best": false,
     "desc": "Dua AI sekaligus: Gemini Pro privat 1 tahun + ChatGPT Plus 3 bulan.",
     "desc_en": "Two AIs at once: Gemini Pro private 1 year + ChatGPT Plus 3 months.",
     "items": [["gemini_1t", 1], ["gpt_8u_1b", 3]]},
    {"name": "Asisten Pribadi 3 Bulan", "name_en": "Personal Assistant, 3 Months", "price": 159000, "stock": 10, "best": false,
     "desc": "ChatGPT Plus 3 bulan, diperpanjang tiap bulan oleh admin.",
     "desc_en": "ChatGPT Plus for 3 months, renewed monthly by our admin.",
     "items": [["gpt_8u_1b", 3]]},
    {"name": "Freelancer Siap Tempur", "name_en": "Battle-Ready Freelancer", "price": 239000, "stock": 5, "best": false,
     "desc": "Canva Team Pro 1 tahun + CapCut Sharing 6 bulan + Gemini Pro privat 1 tahun.",
     "desc_en": "Canva Team Pro 1 year + CapCut Sharing 6 months + Gemini Pro private 1 year.",
     "items": [["canva_tp_1t", 1], ["capcut_6b", 1], ["gemini_1t", 1]]},
    {"name": "Gajian Bebas Iklan 3 Bulan", "name_en": "Payday Ad-Free, 3 Months", "price": 99000, "stock": 6, "best": false,
     "desc": "Spotify Premium 3 bulan + YouTube Premium 3 bulan. Musik dan video tanpa iklan sampai akhir Maret.",
     "desc_en": "Spotify Premium 3 months + YouTube Premium 3 months. Ad-free music and video until late March.",
     "items": [["spotify_3b", 1], ["yt_3b", 1]]},
    {"name": "Nonton Empat Layar Sebulan", "name_en": "Four-Screen Binge Month", "price": 79000, "stock": 8, "best": false,
     "desc": "Empat platform sekaligus selama sebulan: Netflix 1P1U + Viu Premium+ + Prime Video + HBO Standar.",
     "desc_en": "Four platforms for a month: Netflix 1P1U + Viu Premium+ + Prime Video + HBO Standard.",
     "items": [["nf_1b", 1], ["viu_prem_1b", 1], ["prime_1b", 1], ["hbo_1b", 1]]},
    {"name": "Kebut Tugas Akhir Semester", "name_en": "End-of-Semester Sprint", "price": 59000, "stock": 10, "best": false,
     "desc": "Paket UAS & skripsi: Grammarly + Quillbot + Scribd privat 1 bulan, plus WPS Pro 1 tahun.",
     "desc_en": "Finals & thesis kit: Grammarly + Quillbot + Scribd private for 1 month, plus WPS Pro for 1 year.",
     "items": [["grammarly_1b", 1], ["quillbot_1b", 1], ["scribd_1b", 1], ["wps_1t", 1]]}
  ]'::jsonb;
  v_mulai  constant date := '2026-12-25';
  v_sampai constant date := '2026-12-31';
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
  delete from public.bundles where promo_id in (select id from public.promos where title = 'Payday Sale Desember');
  delete from public.promos where title = 'Payday Sale Desember';

  -- 3. promo
  select coalesce(min(sort), 0) - 10 into v_sort from public.promos;   -- tampil paling atas
  insert into public.promos (title, title_en, body, body_en, link_url, lencana, warna, starts_on, ends_on, is_active, sort, hitung_mundur)
  values ('Payday Sale Desember', 'December Payday Sale',
          'Gajian Desember, tutup tahun dengan langganan premium. 12 paket spesial: desain, video, AI, nonton, musik bebas iklan, sampai paket tugas akhir. Slot terbatas, hanya 25 – 31 Desember.',
          'December payday: close the year with premium apps. 12 special packs: design, video, AI, streaming, ad-free music and a study kit. Limited slots, 25 – 31 December only.',
          '/promo/', 'Sampai 31 Des', '#e61e32', v_mulai, v_sampai, true, v_sort, true)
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

-- 5. cek hasil: harga_tampil harus sama dengan price. Kalau lebih tinggi, berarti HPP di panel sudah naik
--    dan website memakai batas aman; sesuaikan harga di poster/video atau naikkan harganya di menu Promo & bundle.
select b.name, b.price as harga_promo, a.harga_tampil, a.total_normal, b.stock_qty as slot, a.semua_tersedia
from public.bundles b
join public.v_bundle_admin a on a.id = b.id
where b.promo_id = (select id from public.promos where title = 'Payday Sale Desember')
order by b.sort;
