// Poster promo otomatis: ambil kampanye & bundle yang sedang berjalan, lengkap dengan hitung mundur
// sampai promo berakhir. Format Story (1080×1920, aman di zona 84–996 × 180–1740) dan Feed (1080×1350).
// Pratinjau berdetak tiap detik; gambar PNG diambil dengan sisa waktu saat tombol unduh ditekan.
import { el, q, toast } from './alat.js';

const CTA = 'KLIK LINK DI BIO ATAU CHAT ADMIN SEKARANG!';
const FORMAT = { story: { w: 1080, h: 1920, label: 'Story 9:16', lain: 3 }, feed: { w: 1080, h: 1350, label: 'Feed 4:5', lain: 2 } };
const TEMA = { merah: 'Merah', hitam: 'Hitam elegan' };

// nama aplikasi sesuai aturan konten IXVII.CO
const namaApp = (n) => {
  const s = String(n ?? '');
  if (/lightroom/i.test(s)) return 'Lightroom Plus Preset';
  if (/netflix/i.test(s)) return 'Netf';
  if (/disney/i.test(s)) return 'Dis+';
  return s;
};
const ribu = (n) => (n % 1000 === 0 ? `${n / 1000}K` : `Rp${Number(n).toLocaleString('id-ID')}`);
const rpPenuh = (n) => `Rp${Number(n).toLocaleString('id-ID')}`;
const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

/** Sisa waktu sampai `akhir` (Date) → {hari, jam, menit, detik, lewat}. */
function sisa(akhir) {
  const ms = akhir - Date.now();
  if (ms <= 0) return { hari: 0, jam: 0, menit: 0, detik: 0, lewat: true };
  const s = Math.floor(ms / 1000);
  return { hari: Math.floor(s / 86400), jam: Math.floor((s % 86400) / 3600), menit: Math.floor((s % 3600) / 60), detik: s % 60, lewat: false };
}
const dua = (n) => String(n).padStart(2, '0');
const akhirDari = (tgl) => (tgl ? new Date(`${tgl}T23:59:59+07:00`) : null);
const keLokal = (d) => { const z = new Date(d.getTime() + 7 * 3600e3); return z.toISOString().slice(0, 16); };   // untuk input datetime-local (WIB)
const dariLokal = (v) => new Date(`${v}:00+07:00`);
const teksAkhir = (d) => { const z = new Date(d.getTime() + 7 * 3600e3); return `${z.getUTCDate()} ${BULAN[z.getUTCMonth()]} ${dua(z.getUTCHours())}.${dua(z.getUTCMinutes())} WIB`; };

export async function halamanPoster(supabase, halaman) {
  let data;
  try { data = await q(supabase.rpc('promo_json')); }
  catch (err) { halaman.replaceChildren(el('div', { class: 'msg err' }, 'Gagal memuat promo: ' + err.message)); return; }
  const promos = data?.promos ?? [];
  const bundles = (data?.bundles ?? []).filter((b) => !b.habis);

  // pilihan sumber: tiap kampanye (dengan bundlenya) + "bundle tanpa kampanye"
  const sumber = promos.map((p) => ({ id: 'p' + p.id, judul: p.title, sub: p.body, lencana: p.lencana, ends: p.ends,
    bundles: bundles.filter((b) => b.kampanye === p.id) }));
  const lepas = bundles.filter((b) => !b.kampanye || !promos.some((p) => p.id === b.kampanye));
  if (lepas.length) sumber.push({ id: 'lepas', judul: 'Promo spesial', sub: '', lencana: 'PROMO', ends: lepas.map((b) => b.ends).filter(Boolean).sort()[0] ?? null, bundles: lepas });
  if (!sumber.length) {
    halaman.replaceChildren(el('section', { class: 'card' }, el('h2', {}, 'Poster promo'),
      el('p', { class: 'muted' }, 'Belum ada promo atau bundle yang sedang berjalan. Aktifkan dulu di menu Promo & bundle.')));
    return;
  }

  const s = { sumber: sumber[0].id, format: 'story', tema: 'merah', utama: null, pilih: new Set(), judul: '', sub: '', akhir: null, gambar: null };
  const aktif = () => sumber.find((x) => x.id === s.sumber);
  function setSumber(id) {
    s.sumber = id;
    const a = aktif();
    const urut = a.bundles.slice().sort((x, y) => (y.best ? 1 : 0) - (x.best ? 1 : 0) || y.price - x.price);
    s.utama = urut[0]?.id ?? null;
    s.pilih = new Set(urut.slice(1, 1 + FORMAT.story.lain).map((b) => b.id));
    s.judul = a.judul; s.sub = a.sub || '';
    s.akhir = akhirDari(a.ends);
  }
  setSumber(sumber[0].id);

  // ---------------------------------------------------------------- kontrol
  const kontrol = el('div');
  function gambarKontrol() {
    const a = aktif();
    const pilihSumber = el('select', {}, sumber.map((x) => el('option', { value: x.id, selected: x.id === s.sumber }, `${x.judul}${x.ends ? ` (s/d ${x.ends})` : ''} · ${x.bundles.length} bundle`)));
    pilihSumber.addEventListener('change', () => { setSumber(pilihSumber.value); gambarKontrol(); gambar(); });
    const tombolGrup = (obj, kunci) => el('div', { class: 'row tab' }, Object.entries(obj).map(([k, v]) => el('button', {
      type: 'button', class: 'kecil ' + (s[kunci] === k ? '' : 'sec'), 'aria-pressed': String(s[kunci] === k),
      onclick: () => { s[kunci] = k; gambarKontrol(); gambar(); },
    }, typeof v === 'string' ? v : v.label)));
    const judul = el('input', { type: 'text', maxlength: 40, value: s.judul });
    judul.addEventListener('input', () => { s.judul = judul.value; gambar(); });
    const sub = el('input', { type: 'text', maxlength: 90, value: s.sub, placeholder: 'Opsional, mis. "Diskon sampai 40% untuk paket tahunan"' });
    sub.addEventListener('input', () => { s.sub = sub.value; gambar(); });
    const akhir = el('input', { type: 'datetime-local', value: s.akhir ? keLokal(s.akhir) : '' });
    akhir.addEventListener('change', () => { s.akhir = akhir.value ? dariLokal(akhir.value) : null; gambar(); });
    const gbr = el('input', { type: 'file', accept: 'image/*' });
    gbr.addEventListener('change', () => {
      const f = gbr.files?.[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => { s.gambar = r.result; gambar(); };
      r.readAsDataURL(f);
    });
    const maks = FORMAT[s.format].lain;
    const daftarBundle = a.bundles.length ? el('div', { class: 'poster-bundle' }, a.bundles.map((b) => {
      const utama = el('input', { type: 'radio', name: 'utama', checked: s.utama === b.id, 'aria-label': `Jadikan ${b.name} paket utama` });
      utama.addEventListener('change', () => { s.utama = b.id; s.pilih.delete(b.id); gambarKontrol(); gambar(); });
      const ikut = el('input', { type: 'checkbox', checked: s.pilih.has(b.id), disabled: s.utama === b.id, 'aria-label': `Tampilkan ${b.name}` });
      ikut.addEventListener('change', () => { if (ikut.checked) s.pilih.add(b.id); else s.pilih.delete(b.id); gambarKontrol(); gambar(); });
      return el('div', { class: 'row', style: 'gap:8px;flex-wrap:nowrap' }, utama, ikut,
        el('span', { style: 'flex:1' }, el('b', {}, b.name), el('span', { class: 'muted' }, ` · ${ribu(b.price)}${b.normal > b.price ? ` (normal ${ribu(b.normal)})` : ''}${b.stok != null ? ` · sisa ${b.stok}` : ''}`)));
    })) : el('p', { class: 'muted' }, 'Kampanye ini belum punya bundle. Poster tetap bisa dibuat dari judul & hitung mundurnya.');
    kontrol.replaceChildren(
      el('label', { class: 'f' }, el('span', {}, 'Promo yang dibuatkan poster'), pilihSumber),
      el('div', { class: 'grid2', style: 'margin-top:8px' },
        el('div', {}, el('span', { class: 'muted' }, 'Ukuran'), tombolGrup(FORMAT, 'format')),
        el('div', {}, el('span', { class: 'muted' }, 'Warna'), tombolGrup(TEMA, 'tema'))),
      el('div', { class: 'grid2', style: 'margin-top:8px' },
        el('label', { class: 'f' }, el('span', {}, 'Judul besar'), judul),
        el('label', { class: 'f' }, el('span', {}, 'Kalimat pendukung'), sub),
        el('label', { class: 'f' }, el('span', {}, 'Hitung mundur sampai (WIB)'), akhir),
        el('label', { class: 'f' }, el('span', {}, 'Ilustrasi (opsional)'), gbr)),
      el('h3', { class: 'judul-kecil' }, `Bundle di poster: ● paket utama, ☑ ikut tampil (maks ${maks} untuk ${FORMAT[s.format].label})`),
      daftarBundle);
  }

  // ---------------------------------------------------------------- poster
  const bingkai = el('div', { class: 'inv-bingkai poster-bingkai' });
  const catatanMuat = el('p', { class: 'muted' });
  const skala = el('div', { class: 'inv-skala' });
  bingkai.append(skala);
  let angka = null;   // node angka hitung mundur, diperbarui tiap detik

  function kotakWaktu() {
    const box = (label) => { const n = el('b', {}, '00'); return [n, el('div', { class: 'px-kotak' }, n, el('span', {}, label))]; };
    const [h, kh] = box('HARI'), [j, kj] = box('JAM'), [m, km] = box('MENIT'), [d, kd] = box('DETIK');
    angka = { h, j, m, d };
    return el('div', { class: 'px-hitung' }, kh, kj, km, kd);
  }
  function detak() {
    if (!angka || !s.akhir) return;
    const t = sisa(s.akhir);
    angka.h.textContent = dua(t.hari); angka.j.textContent = dua(t.jam); angka.m.textContent = dua(t.menit); angka.d.textContent = dua(t.detik);
  }

  function gambar() {
    const a = aktif();
    const f = FORMAT[s.format];
    const utama = a.bundles.find((b) => b.id === s.utama);
    const lain = a.bundles.filter((b) => s.pilih.has(b.id) && b.id !== s.utama).slice(0, f.lain);
    const hemat = utama && utama.normal > utama.price ? Math.round(((utama.normal - utama.price) / utama.normal) * 100) : 0;
    const t = s.akhir ? sisa(s.akhir) : null;
    angka = null;
    const poster = el('article', { class: `px px-${s.format} px-${s.tema}`, style: `width:${f.w}px;height:${f.h}px` },
      s.gambar ? el('div', { class: 'px-ilustrasi', style: `background-image:url(${s.gambar})` }) : null,
      el('div', { class: 'px-isi' },
        el('header', { class: 'px-kepala' },
          el('img', { src: '/assets/brand/logo-putih.png', alt: 'IXVII.CO' }),
          el('span', { class: 'px-lencana' }, (a.lencana || 'PROMO').toUpperCase())),
        el('div', { class: 'px-judul' }, (s.judul || 'PROMO').toUpperCase()),
        s.sub ? el('div', { class: 'px-sub' }, s.sub) : null,
        s.akhir ? el('div', { class: 'px-waktu' },
          el('div', { class: 'px-label' }, t?.lewat ? 'PROMO SUDAH BERAKHIR' : 'BERAKHIR DALAM'),
          kotakWaktu(),
          el('div', { class: 'px-sampai' }, `s/d ${teksAkhir(s.akhir)}`)) : null,
        utama ? el('div', { class: 'px-utama' },
          hemat >= 5 ? el('div', { class: 'px-hemat' }, `HEMAT ${hemat}%`) : null,
          utama.best ? el('div', { class: 'px-best' }, 'PALING LAKU') : null,
          el('div', { class: 'px-nama' }, utama.name),
          el('div', { class: 'px-app' }, [...new Set(utama.items.map((i) => namaApp(i.app)))].join(' + ')),
          el('div', { class: 'px-durasi' }, [...new Set(utama.items.map((i) => i.d))].join(' · ')),
          el('div', { class: 'px-harga' },
            utama.normal > utama.price ? el('s', {}, rpPenuh(utama.normal)) : null,
            el('b', {}, ribu(utama.price))),
          utama.stok != null ? el('div', { class: 'px-stok' }, utama.stok <= 3 ? `TINGGAL ${utama.stok} SLOT!` : `SISA ${utama.stok} SLOT`) : null) : null,
        lain.length ? el('div', { class: 'px-lain' }, lain.map((b) => el('div', { class: 'px-baris' },
          el('div', {}, el('b', {}, b.name), el('small', {}, [...new Set(b.items.map((i) => namaApp(i.app)))].join(' + '))),
          el('div', { class: 'px-baris-harga' }, b.normal > b.price ? el('s', {}, ribu(b.normal)) : null, el('b', {}, ribu(b.price)))))) : null,
        el('footer', { class: 'px-cta' }, el('b', {}, CTA), el('span', {}, 'ixviico.shop · @ixvii.co'))));
    skala.replaceChildren(poster);
    // pastikan semua isi tetap di dalam zona aman: kurangi bundle tambahan kalau tidak muat
    const isi = poster.querySelector('.px-isi');
    const luber = () => isi.scrollHeight > isi.clientHeight + 1;
    let buang = 0;
    while (luber() && isi.querySelector('.px-baris')) { const r = [...isi.querySelectorAll('.px-baris')].pop(); r.remove(); buang++; }
    if (!isi.querySelector('.px-baris')) isi.querySelector('.px-lain')?.remove();
    if (luber()) isi.querySelector('.px-sub')?.remove();
    catatanMuat.textContent = buang ? `${buang} bundle tidak muat di ${f.label}, jadi tidak ditampilkan.` : '';
    detak();
    requestAnimationFrame(pas);
  }
  function pas() {
    const p = skala.firstElementChild;
    if (!p) return;
    const sk = Math.min(1, bingkai.clientWidth / p.offsetWidth, 640 / p.offsetHeight);
    skala.style.transform = `scale(${sk})`;
    bingkai.style.height = `${p.offsetHeight * sk}px`;
    skala.style.marginLeft = `${Math.max(0, (bingkai.clientWidth - p.offsetWidth * sk) / 2)}px`;
  }
  const jam = setInterval(() => { if (!document.body.contains(bingkai)) { clearInterval(jam); return; } detak(); }, 1000);
  window.addEventListener('resize', pas);

  async function unduh() {
    const p = skala.firstElementChild;
    detak();
    toast('Menyiapkan poster…');
    try {
      const { toPng } = await import('https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/+esm');
      await document.fonts.ready;
      const f = FORMAT[s.format];
      const url = await toPng(p, { width: f.w, height: f.h, pixelRatio: 1, cacheBust: true });
      const nama = `poster-${(s.judul || 'promo').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}-${s.format}-${new Date().toISOString().slice(0, 10)}.png`;
      const a = el('a', { href: url, download: nama }); document.body.append(a); a.click(); a.remove();
      toast('Poster diunduh');
    } catch (err) { toast('Gagal membuat gambar: ' + err.message, true); }
  }

  halaman.replaceChildren(
    el('section', { class: 'card' }, el('h2', {}, 'Poster promo'),
      el('p', { class: 'sub' }, 'Pilih promo yang sedang berjalan, atur isinya, lalu unduh. Hitung mundur di gambar memakai sisa waktu saat tombol unduh ditekan; untuk Story, tambahkan juga stiker Hitung Mundur Instagram ke tanggal yang sama.'),
      kontrol),
    el('section', { class: 'card' }, el('h2', {}, 'Pratinjau'), bingkai, catatanMuat,
      el('div', { class: 'row', style: 'margin-top:12px' },
        el('button', { type: 'button', onclick: unduh }, 'Unduh poster (PNG)'),
        el('button', { type: 'button', class: 'sec', onclick: () => { s.format = s.format === 'story' ? 'feed' : 'story'; gambarKontrol(); gambar(); } }, 'Ganti ukuran'))));
  gambarKontrol();
  gambar();
}
