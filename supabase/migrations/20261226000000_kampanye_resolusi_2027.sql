-- ============================================================================
-- Kampanye "Resolusi 2027" (28 Desember 2026 – 3 Januari 2027): 1 promo + 7 bundle.
--   • Hero: Resolusi Kreator Setahun (Canva Team Pro + Lightroom Plus Preset + CapCut Sharing, 1 tahun) 279K.
--   • Harga normal = harga katalog per 6 Des 2026. Semua harga promo sudah dicek di atas HPP + margin minimum
--     (HPP + Rp2.000 atau HPP / 0,85, mana yang lebih besar).
--   • harga_tetap = false: kalau HPP di panel sekarang lebih tinggi, website otomatis menaikkan harga ke batas
--     aman, jadi tidak ada paket yang dijual rugi. Lihat hasil cek di bagian paling bawah.
--   • Berjalan bersamaan dengan Payday Sale Desember sampai 31 Des; isi paketnya berbeda.
--   • Stok bundle = slot promo (12 per paket); berkurang otomatis tiap pesanan, hilang sendiri kalau habis / lewat 3 Jan.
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
    "canva_6b": {"code": "V0106", "app": "Canva", "varian": "6 Bulan"},
    "canva_1t": {"code": "V0107", "app": "Canva", "varian": "1 Tahun"},
    "lr_preset": {"code": "V0145", "app": "Lightroom Pro", "varian": "1 Tahun Preset"},
    "capcut_6b": {"code": "V0136", "app": "Capcut", "varian": "6 Bulan"},
    "capcut_1t": {"code": "V0137", "app": "Capcut", "varian": "1 Tahun"},
    "gemini_1t": {"code": "V0101", "app": "Gemini AI", "varian": "1 Tahun Priv"},
    "gpt_8u_1b": {"code": "V0090", "app": "Chatgpt Plus", "varian": "8U 1 Bulan"},
    "gpt_go_1b": {"code": "V0088", "app": "Chatgpt GO", "varian": "1 Bulan"},
    "pplx_1b": {"code": "V0103", "app": "Perplexity AI", "varian": "1 Bulan"},
    "wps_1t": {"code": "V0159", "app": "WPS Pro", "varian": "1 Tahun"},
    "goodnotes_1t": {"code": "V0168", "app": "Goodnotes", "varian": "1 Tahun"},
    "grammarly_1b": {"code": "V0156", "app": "Grammarly", "varian": "1 Bulan"},
    "quillbot_1b": {"code": "V0160", "app": "Quillbot", "varian": "1 Bulan"},
    "scribd_1b": {"code": "V0167", "app": "Scribd", "varian": "1 Bulan"},
    "vsco_1t": {"code": "V0126", "app": "VSCO", "varian": "1 Tahun"},
    "dazz_1t": {"code": "V0132", "app": "Dazz Cam", "varian": "1 Tahun"},
    "alight_1t": {"code": "V0128", "app": "Alight Motion Pro", "varian": "1 Tahun"},
    "nf_1b": {"code": "V0007", "app": "Netflix", "varian": "1Bulan"},
    "viu_1b": {"code": "V0019", "app": "Viu", "varian": "1B Sharing"},
    "hbo_1b": {"code": "V0050", "app": "HBO ULTIMATE", "varian": "1 Bulan"},
    "prime_1b": {"code": "V0052", "app": "Amazon Prime Video", "varian": "1 Bulan (2 User)"}
  }'::jsonb;
  v_bundles constant jsonb := '[
    {"name": "Resolusi Kreator Setahun", "name_en": "Creator Resolution, 1 Year", "price": 279000, "stock": 12, "best": true, "desc": "Trio editing paling laku untuk konsisten bikin konten sepanjang 2027: Canva Team Pro + Lightroom Plus Preset + CapCut Sharing, semuanya aktif 1 tahun.", "desc_en": "The best-selling editing trio to stay consistent all through 2027: Canva Team Pro + Lightroom Plus Preset + CapCut Shared, all active for 1 year.", "items": [["canva_1t", 1], ["lr_preset", 1], ["capcut_1t", 1]]},
    {"name": "Resolusi Kreator 6 Bulan", "name_en": "Creator Resolution, 6 Months", "price": 169000, "stock": 12, "best": false, "desc": "Mulai rutin posting tanpa keluar banyak: Canva Team Pro 6 bulan + CapCut Sharing 6 bulan + Lightroom Plus Preset 1 tahun.", "desc_en": "Start posting regularly without spending much: Canva Team Pro 6 months + CapCut Shared 6 months + Lightroom Plus Preset 1 year.", "items": [["canva_6b", 1], ["capcut_6b", 1], ["lr_preset", 1]]},
    {"name": "Resolusi Produktif", "name_en": "Productivity Resolution", "price": 129000, "stock": 12, "best": false, "desc": "Kerja dan belajar lebih rapi setahun penuh: Gemini AI Pro 1 tahun + Canva Team Pro 1 tahun + WPS Pro 1 tahun + Goodnotes 1 tahun.", "desc_en": "Work and study more neatly for a whole year: Gemini AI Pro, Canva Team Pro, WPS Pro and Goodnotes, all for 1 year.", "items": [["gemini_1t", 1], ["canva_1t", 1], ["wps_1t", 1], ["goodnotes_1t", 1]]},
    {"name": "Resolusi Otak AI", "name_en": "AI Brain Resolution", "price": 149000, "stock": 12, "best": false, "desc": "Tiga asisten AI sekaligus: ChatGPT Plus 1 bulan + Gemini AI Pro 1 tahun + Perplexity AI 1 bulan.", "desc_en": "Three AI assistants at once: ChatGPT Plus 1 month + Gemini AI Pro 1 year + Perplexity AI 1 month.", "items": [["gpt_8u_1b", 1], ["gemini_1t", 1], ["pplx_1b", 1]]},
    {"name": "Resolusi Skripsi Kelar", "name_en": "Thesis Done Resolution", "price": 69000, "stock": 12, "best": false, "desc": "Paket tugas akhir: Grammarly + Quillbot + Scribd + ChatGPT GO 1 bulan, ditambah WPS Pro 1 tahun.", "desc_en": "Final-project pack: Grammarly + Quillbot + Scribd + ChatGPT GO for 1 month, plus WPS Pro for 1 year.", "items": [["grammarly_1b", 1], ["quillbot_1b", 1], ["scribd_1b", 1], ["gpt_go_1b", 1], ["wps_1t", 1]]},
    {"name": "Resolusi Feed Estetik", "name_en": "Aesthetic Feed Resolution", "price": 69000, "stock": 12, "best": false, "desc": "Feed lebih estetik setahun: Lightroom Plus Preset + VSCO + Dazz Cam + Alight Motion Pro, semuanya 1 tahun.", "desc_en": "A more aesthetic feed all year: Lightroom Plus Preset + VSCO + Dazz Cam + Alight Motion Pro, all for 1 year.", "items": [["lr_preset", 1], ["vsco_1t", 1], ["dazz_1t", 1], ["alight_1t", 1]]},
    {"name": "Resolusi Healing", "name_en": "Healing Resolution", "price": 75000, "stock": 12, "best": false, "desc": "Libur tahun baru tetap ada tontonan: Netflix + Viu Premium+ + HBO Max Ultimate + Prime Video, semuanya 1 bulan.", "desc_en": "New Year holiday streaming: Netflix + Viu Premium+ + HBO Max Ultimate + Prime Video, all for 1 month.", "items": [["nf_1b", 1], ["viu_1b", 1], ["hbo_1b", 1], ["prime_1b", 1]]}
  ]'::jsonb;
  v_mulai  constant date := '2026-12-28';
  v_sampai constant date := '2027-01-03';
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
  delete from public.bundles where promo_id in (select id from public.promos where title = 'Resolusi 2027');
  delete from public.promos where title = 'Resolusi 2027';

  -- 3. promo
  select coalesce(min(sort), 0) - 10 into v_sort from public.promos;   -- tampil paling atas
  insert into public.promos (title, title_en, body, body_en, link_url, lencana, warna, starts_on, ends_on, is_active, sort, hitung_mundur)
  values ('Resolusi 2027', '2027 Resolutions',
          'Promo tahun baru: 7 paket Resolusi 2027 untuk kreator, kerja, AI, skripsi, feed estetik, sampai healing. Trio Canva + Lightroom Plus Preset + CapCut setahun cuma 279K. Slot terbatas, hanya 28 Desember – 3 Januari.',
          'New Year promo: 7 Resolution 2027 packs for creators, work, AI, theses, aesthetic feeds and healing. The Canva + Lightroom Plus Preset + CapCut trio for a full year at just 279K. Limited slots, 28 December – 3 January only.',
          '/promo/', 'Sampai 3 Jan', '#e61e32', v_mulai, v_sampai, true, v_sort, true)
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


-- cek hasil: harga_tampil harus sama dengan price. Kalau lebih tinggi, berarti HPP di panel sudah naik
-- dan website memakai batas aman; kabari aku supaya harga di poster/video disesuaikan.
select b.name, b.price as harga_promo, a.harga_tampil, a.total_normal, b.stock_qty as slot, a.semua_tersedia
from public.bundles b
join public.v_bundle_admin a on a.id = b.id
where b.promo_id = (select id from public.promos where title = 'Resolusi 2027')
order by b.sort;
