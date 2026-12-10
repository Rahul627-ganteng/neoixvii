// Invoice generator: versi detail (A4, bisa cetak/PDF) dan versi simple (struk untuk dikirim di WhatsApp).
// Alurnya: kirim template ke pembeli → pembeli isi & kirim balik → tempel di sini → invoice terisi otomatis.
// Semua dibuat di browser; draft & riwayat disimpan di perangkat ini saja (tidak masuk database).
import { el, rp, toast, tautanWa, rapikanWa, isian } from './alat.js';
import { ambilKatalog } from '/js/api.js';

const SIMPAN_RIWAYAT = 'ixvii-invoice-riwayat';
const SIMPAN_NOMOR = 'ixvii-invoice-nomor';
const SIMPAN_DRAFT = 'ixvii-invoice-draft';

export const TEMPLATE_PEMBELI = `*FORM DATA PEMBELI · IXVII.CO*
Halo kak, isi data di bawah lalu kirim balik ke chat ini ya 🙏

Nama lengkap:
No. WhatsApp:
Email akun (kalau perlu):
Pesanan:
- (nama aplikasi + durasi, contoh: Canva Pro 1 Tahun)
Metode bayar: (QRIS / transfer bank / e-wallet)
Kode promo / affiliate:
Catatan: `;

// ---------------------------------------------------------------- penyimpanan kecil
const baca = (k, awal) => { try { return JSON.parse(localStorage.getItem(k)) ?? awal; } catch { return awal; } };
const tulis = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* penyimpanan penuh / mode privat */ } };
const hariIniWib = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Jakarta' });
const tglPanjang = (iso) => (iso ? new Date(iso + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '–');
const angka = (s) => Number(String(s ?? '').replace(/[^\d]/g, '')) || 0;

function nomorBaru(tgl) {
  const kunci = tgl.replaceAll('-', '');
  const n = baca(SIMPAN_NOMOR, {});
  const urut = (n[kunci] ?? 0) + 1;
  return { nomor: `INV/IXVII/${kunci}/${String(urut).padStart(3, '0')}`, kunci, urut };
}
function pakaiNomor(kunci, urut) {
  const n = baca(SIMPAN_NOMOR, {});
  if ((n[kunci] ?? 0) < urut) { n[kunci] = urut; tulis(SIMPAN_NOMOR, n); }
}

// ---------------------------------------------------------------- baca template yang diisi pembeli
const KUNCI = [
  ['nama', /^(nama( lengkap)?|name)$/],
  ['wa', /^(no\.? ?(wa|whatsapp|hp|telp|telepon)|whatsapp|wa|nomor( wa| hp)?)$/],
  ['email', /^(e-?mail( akun)?( \(.*\))?)$/],
  ['pesanan', /^(pesanan|order|produk|aplikasi|item)$/],
  ['bayar', /^(metode( bayar| pembayaran)?|pembayaran|bayar( via)?)$/],
  ['kode', /^(kode( promo)?( \/ affiliate)?|kode affiliate|kupon|voucher)$/],
  ['catatan', /^(catatan|note|keterangan)$/],
];
const kunciDari = (label) => {
  const l = label.toLowerCase().replace(/\(.*?\)/g, '').replace(/\s+/g, ' ').trim();
  return KUNCI.find(([, re]) => re.test(l))?.[0] ?? null;
};
const bersih = (v) => v.replace(/^[*_~\s]+|[*_~\s]+$/g, '').replace(/^\((.*)\)$/, '').trim();

export function bacaTemplate(teks) {
  const hasil = { nama: '', wa: '', email: '', bayar: '', kode: '', catatan: '', pesanan: [] };
  let aktif = null;
  for (const mentah of String(teks).split(/\r?\n/)) {
    const baris = mentah.trim();
    if (!baris) continue;
    const m = baris.match(/^[*_]*([^:*_]{2,40}?)[*_]*\s*[:：]\s*(.*)$/);
    const k = m ? kunciDari(m[1]) : null;
    if (k) {
      aktif = k;
      const v = bersih(m[2]);
      if (k === 'pesanan') { if (v) hasil.pesanan.push(v); }
      else hasil[k] = v;
      continue;
    }
    if (aktif === 'pesanan' && /^([-•*]|\d+[.)])\s*/.test(baris)) {
      const v = bersih(baris.replace(/^([-•*]|\d+[.)])\s*/, ''));
      if (v) hasil.pesanan.push(v);
    } else if (aktif === 'catatan') hasil.catatan = (hasil.catatan ? hasil.catatan + ' ' : '') + bersih(baris);
  }
  hasil.wa = hasil.wa ? rapikanWa(hasil.wa) : '';
  return hasil;
}

// cocokkan "Canva Pro 1 Tahun x2" dengan katalog → nama, durasi, harga
function cocokkan(baris, katalog) {
  let qty = 1;
  const t = baris.replace(/\s*(?:x|×)\s*(\d+)\s*$/i, (_, n) => { qty = Number(n) || 1; return ''; }).trim();
  const kecil = t.toLowerCase();
  const app = katalog.filter((a) => kecil.includes(a.nama.toLowerCase())).sort((a, b) => b.nama.length - a.nama.length)[0];
  if (!app) return { produk: t, durasi: '', qty, harga: 0 };
  const sisa = kecil.replace(app.nama.toLowerCase(), '');
  const cocok = app.varian.filter((v) => v.d && sisa.includes(String(v.d).toLowerCase()));
  const v = (cocok.length ? cocok : []).sort((a, b) => (a.p ?? 0) - (b.p ?? 0))[0];
  return v ? { produk: app.nama, durasi: `${v.d}${v.tipe ? ' · ' + v.tipe : ''}`, qty, harga: v.p ?? 0 }
    : { produk: app.nama, durasi: t.slice(app.nama.length).trim(), qty, harga: 0 };
}

// ---------------------------------------------------------------- hitung
function hitung(d) {
  const sub = d.item.reduce((s, i) => s + angka(i.harga) * (Number(i.qty) || 1), 0);
  const total = Math.max(0, sub - angka(d.diskon) + angka(d.biaya));
  const dibayar = d.status === 'LUNAS' ? total : d.status === 'DP' ? Math.min(total, angka(d.dibayar)) : 0;
  return { sub, total, dibayar, sisa: total - dibayar };
}

const GARANSI = 'Garansi aktif setelah pembeli mengirim screenshot login + detail akun maksimal 1×24 jam sejak akun diterima. Garansi berlaku selama masa aktif paket sesuai ketentuan di ixviico.shop/garansi.';

// ---------------------------------------------------------------- tampilan invoice
function stempel(status) {
  const label = { LUNAS: 'LUNAS', DP: 'DP', BELUM: 'BELUM LUNAS' }[status] ?? status;
  return el('div', { class: `inv-stempel s-${status.toLowerCase()}` }, label);
}

function invoiceDetail(d, h, toko) {
  const baris = d.item.filter((i) => i.produk).map((i, n) => el('tr', {},
    el('td', { class: 'c' }, String(n + 1)),
    el('td', {}, el('b', {}, i.produk), i.durasi ? el('div', { class: 'inv-kecil' }, i.durasi) : null),
    el('td', { class: 'c' }, String(Number(i.qty) || 1)),
    el('td', { class: 'n' }, rp(angka(i.harga))),
    el('td', { class: 'n' }, rp(angka(i.harga) * (Number(i.qty) || 1)))));
  const totalBaris = [
    ['Subtotal', rp(h.sub)],
    angka(d.diskon) ? [`Diskon${d.kode ? ` (${d.kode})` : ''}`, '−' + rp(angka(d.diskon))] : null,
    angka(d.biaya) ? [d.biayaLabel || 'Biaya lain', rp(angka(d.biaya))] : null,
  ].filter(Boolean);
  return el('article', { class: 'inv inv-detail' },
    el('header', { class: 'inv-kepala' },
      el('img', { src: '/assets/brand/logo-putih.png', alt: 'IXVII.CO', class: 'inv-logo', crossorigin: 'anonymous' }),
      el('div', { class: 'inv-judul' }, el('div', {}, 'INVOICE'), el('small', {}, d.nomor))),
    el('section', { class: 'inv-info' },
      el('div', {},
        el('div', { class: 'inv-label' }, 'Ditagihkan kepada'),
        el('div', { class: 'inv-nama' }, d.nama || '–'),
        d.wa ? el('div', {}, '+' + rapikanWa(d.wa)) : null,
        d.email ? el('div', {}, d.email) : null),
      el('div', { class: 'inv-meta' },
        el('div', {}, el('span', {}, 'Tanggal'), el('b', {}, tglPanjang(d.tanggal))),
        d.tempo ? el('div', {}, el('span', {}, 'Jatuh tempo'), el('b', {}, tglPanjang(d.tempo))) : null,
        el('div', {}, el('span', {}, 'Pembayaran'), el('b', {}, d.bayar || '–')),
        d.kode ? el('div', {}, el('span', {}, 'Kode promo'), el('b', {}, d.kode)) : null,
        el('div', {}, el('span', {}, 'Status'), stempel(d.status)))),
    el('table', { class: 'inv-tabel' },
      el('thead', {}, el('tr', {}, el('th', { class: 'c' }, '#'), el('th', {}, 'Produk'), el('th', { class: 'c' }, 'Qty'), el('th', { class: 'n' }, 'Harga'), el('th', { class: 'n' }, 'Jumlah'))),
      el('tbody', {}, baris.length ? baris : el('tr', {}, el('td', { colspan: 5, class: 'c inv-kecil' }, 'Belum ada produk')))),
    el('section', { class: 'inv-bawah' },
      el('div', { class: 'inv-catatan' },
        d.catatan ? el('div', {}, el('div', { class: 'inv-label' }, 'Catatan'), el('p', {}, d.catatan)) : null,
        el('div', {}, el('div', { class: 'inv-label' }, 'Ketentuan garansi'), el('p', {}, GARANSI))),
      el('div', { class: 'inv-total' },
        totalBaris.map(([k, v]) => el('div', { class: 'inv-tb' }, el('span', {}, k), el('b', {}, v))),
        el('div', { class: 'inv-tb inv-grand' }, el('span', {}, 'TOTAL'), el('b', {}, rp(h.total))),
        d.status === 'DP' ? [el('div', { class: 'inv-tb' }, el('span', {}, 'Sudah dibayar'), el('b', {}, rp(h.dibayar))),
          el('div', { class: 'inv-tb inv-sisa' }, el('span', {}, 'Sisa tagihan'), el('b', {}, rp(h.sisa)))] : null)),
    el('footer', { class: 'inv-kaki' },
      el('b', {}, 'Terima kasih sudah belanja di IXVII.CO'),
      el('span', {}, ['ixviico.shop', toko?.whatsapp_number ? 'WA +' + toko.whatsapp_number : null, '@ixvii.co'].filter(Boolean).join('  ·  '))));
}

function invoiceSimple(d, h) {
  const item = d.item.filter((i) => i.produk);
  return el('article', { class: 'inv inv-simple' },
    el('div', { class: 'is-kepala' },
      el('img', { src: '/assets/brand/logo-putih.png', alt: 'IXVII.CO', crossorigin: 'anonymous' }),
      el('div', { class: 'is-judul' }, 'INVOICE'),
      el('div', { class: 'is-no' }, d.nomor)),
    el('div', { class: 'is-isi' },
      el('div', { class: 'is-baris' }, el('span', {}, 'Tanggal'), el('b', {}, tglPanjang(d.tanggal))),
      el('div', { class: 'is-baris' }, el('span', {}, 'Nama'), el('b', {}, d.nama || '–')),
      el('hr'),
      item.map((i) => el('div', { class: 'is-item' },
        el('div', {}, el('b', {}, i.produk + ((Number(i.qty) || 1) > 1 ? ` ×${i.qty}` : '')), i.durasi ? el('small', {}, i.durasi) : null),
        el('b', {}, rp(angka(i.harga) * (Number(i.qty) || 1))))),
      angka(d.diskon) ? el('div', { class: 'is-baris' }, el('span', {}, 'Diskon'), el('b', {}, '−' + rp(angka(d.diskon)))) : null,
      angka(d.biaya) ? el('div', { class: 'is-baris' }, el('span', {}, d.biayaLabel || 'Biaya lain'), el('b', {}, rp(angka(d.biaya)))) : null,
      el('hr'),
      el('div', { class: 'is-total' }, el('span', {}, 'TOTAL'), el('b', {}, rp(h.total))),
      d.status === 'DP' ? el('div', { class: 'is-baris' }, el('span', {}, 'Sisa tagihan'), el('b', {}, rp(h.sisa))) : null,
      el('div', { class: 'is-status' }, stempel(d.status), d.bayar ? el('span', {}, 'via ' + d.bayar) : null),
      el('p', { class: 'is-garansi' }, 'Kirim screenshot login + detail akun maks. 1×24 jam untuk mengaktifkan garansi.')),
    el('div', { class: 'is-kaki' }, 'Terima kasih! · ixviico.shop'));
}

function teksWa(d, h) {
  const item = d.item.filter((i) => i.produk);
  return [
    '*INVOICE IXVII.CO*',
    `No: ${d.nomor}`,
    `Tanggal: ${tglPanjang(d.tanggal)}`,
    `Nama: ${d.nama || '-'}`,
    '────────────',
    ...item.map((i, n) => `${n + 1}. ${i.produk}${i.durasi ? ' (' + i.durasi + ')' : ''}${(Number(i.qty) || 1) > 1 ? ' ×' + i.qty : ''} — ${rp(angka(i.harga) * (Number(i.qty) || 1))}`),
    '────────────',
    `Subtotal: ${rp(h.sub)}`,
    angka(d.diskon) ? `Diskon${d.kode ? ' (' + d.kode + ')' : ''}: −${rp(angka(d.diskon))}` : null,
    angka(d.biaya) ? `${d.biayaLabel || 'Biaya lain'}: ${rp(angka(d.biaya))}` : null,
    `*Total: ${rp(h.total)}*`,
    d.status === 'DP' ? `Sudah dibayar: ${rp(h.dibayar)} · Sisa: ${rp(h.sisa)}` : null,
    `Status: ${{ LUNAS: 'LUNAS ✅', DP: 'DP', BELUM: 'BELUM LUNAS' }[d.status]}${d.bayar ? ' · ' + d.bayar : ''}`,
    '',
    'Garansi aktif setelah kakak kirim screenshot login + detail akun maks. 1×24 jam sejak akun diterima.',
    'Terima kasih sudah belanja di IXVII.CO 🙏',
    'ixviico.shop',
  ].filter((x) => x != null).join('\n');
}

async function salin(teks) {
  try { await navigator.clipboard.writeText(teks); toast('Tersalin'); }
  catch {
    const t = el('textarea', {}, teks); document.body.append(t); t.select();
    try { document.execCommand('copy'); toast('Tersalin'); } catch { toast('Gagal menyalin, salin manual ya', true); }
    t.remove();
  }
}

// ---------------------------------------------------------------- halaman
export async function halamanInvoice(supabase, halaman) {
  const [katalogHasil, tokoHasil] = await Promise.allSettled([
    ambilKatalog(),
    supabase.from('store_settings').select('whatsapp_number,payment_info').eq('id', 1).maybeSingle(),
  ]);
  const katalog = katalogHasil.status === 'fulfilled' ? katalogHasil.value.apps : [];
  const toko = tokoHasil.status === 'fulfilled' ? tokoHasil.value.data : null;

  // pilihan produk dari katalog (ketik → muncul saran)
  const pilihan = [];
  for (const a of katalog) for (const v of a.varian) pilihan.push({ label: `${a.nama} — ${v.d}${v.tipe ? ' · ' + v.tipe : ''}`, produk: a.nama, durasi: `${v.d}${v.tipe ? ' · ' + v.tipe : ''}`, harga: v.p ?? 0 });
  const daftar = el('datalist', { id: 'invProduk' }, pilihan.map((p) => el('option', { value: p.label })));

  const awal = () => {
    const tgl = hariIniWib();
    const { nomor } = nomorBaru(tgl);
    return { nomor, tanggal: tgl, tempo: '', status: 'LUNAS', bayar: '', nama: '', wa: '', email: '', kode: '', diskon: '', biaya: '', biayaLabel: '', dibayar: '', catatan: '', item: [{ produk: '', durasi: '', qty: 1, harga: '' }], versi: 'detail' };
  };
  let d = baca(SIMPAN_DRAFT, null) ?? awal();

  // ---- template untuk pembeli
  const waTujuan = el('input', { type: 'tel', inputmode: 'tel', placeholder: '0812… (opsional)' });
  const kartuTemplate = el('section', { class: 'card' },
    el('h2', {}, '1. Template untuk pembeli'),
    el('p', { class: 'sub' }, 'Kirim ke pembeli, minta diisi lalu dikirim balik. Balasannya tinggal ditempel di langkah 2.'),
    el('pre', { class: 'inv-template' }, TEMPLATE_PEMBELI),
    el('div', { class: 'row' },
      el('button', { type: 'button', onclick: () => salin(TEMPLATE_PEMBELI) }, 'Salin template'),
      waTujuan,
      el('button', { type: 'button', class: 'sec', onclick: () => {
        const n = rapikanWa(waTujuan.value);
        if (!n) return toast('Isi nomor WA pembeli dulu', true);
        window.open(tautanWa(n, TEMPLATE_PEMBELI), '_blank', 'noopener');
      } }, 'Kirim lewat WA')));

  // ---- tempel balasan
  const tempel = el('textarea', { rows: 7, placeholder: 'Tempel balasan pembeli di sini…' });
  const kartuTempel = el('section', { class: 'card' },
    el('h2', {}, '2. Tempel data pembeli'),
    el('p', { class: 'sub' }, 'Nama, WA, email, pesanan, dan metode bayar terisi otomatis. Harga diambil dari katalog kalau nama aplikasi & durasinya cocok.'),
    tempel,
    el('div', { class: 'row' }, el('button', { type: 'button', onclick: () => {
      if (!tempel.value.trim()) return toast('Tempel balasan pembeli dulu', true);
      const b = bacaTemplate(tempel.value);
      Object.assign(d, { nama: b.nama || d.nama, wa: b.wa || d.wa, email: b.email || d.email, bayar: b.bayar || d.bayar, kode: b.kode || d.kode, catatan: b.catatan || d.catatan });
      if (b.pesanan.length) d.item = b.pesanan.map((p) => cocokkan(p, katalog));
      const tanpaHarga = d.item.filter((i) => i.produk && !angka(i.harga)).length;
      gambarForm(); segarkan();
      toast(tanpaHarga ? `Terisi. ${tanpaHarga} produk belum ketemu harganya, isi manual ya.` : 'Data pembeli terisi');
    } }, 'Isi otomatis'), el('button', { type: 'button', class: 'sec', onclick: () => { tempel.value = ''; } }, 'Kosongkan')));

  // ---- formulir
  const form = el('div', {});
  const kartuForm = el('section', { class: 'card' }, el('h2', {}, '3. Detail invoice'), daftar, form);

  function inp(kunci, attrs = {}) {
    const tag = attrs.tag || 'input';
    const e = el(tag, { ...(tag === 'input' ? { type: 'text' } : {}), ...attrs, tag: null, value: d[kunci] ?? '' });
    e.addEventListener('input', () => { d[kunci] = e.value; segarkan(); });
    return e;
  }
  function gambarForm() {
    const status = el('select', {}, [['LUNAS', 'Lunas'], ['DP', 'DP / bayar sebagian'], ['BELUM', 'Belum lunas']].map(([v, t]) => el('option', { value: v, selected: d.status === v }, t)));
    status.addEventListener('change', () => { d.status = status.value; gambarForm(); segarkan(); });
    const item = d.item.map((it, n) => {
      const produk = el('input', { type: 'text', list: 'invProduk', placeholder: 'Ketik nama aplikasi…', value: it.produk });
      produk.addEventListener('change', () => {
        const p = pilihan.find((x) => x.label === produk.value);
        if (p) Object.assign(it, { produk: p.produk, durasi: p.durasi, harga: p.harga });
        else it.produk = produk.value;
        gambarForm(); segarkan();
      });
      produk.addEventListener('input', () => { it.produk = produk.value; segarkan(); });
      const durasi = el('input', { type: 'text', placeholder: 'Durasi / tipe', value: it.durasi });
      durasi.addEventListener('input', () => { it.durasi = durasi.value; segarkan(); });
      const qty = el('input', { type: 'number', min: 1, inputmode: 'numeric', value: it.qty, 'aria-label': 'Jumlah' });
      qty.addEventListener('input', () => { it.qty = Math.max(1, Number(qty.value) || 1); segarkan(); });
      const harga = el('input', { type: 'text', inputmode: 'numeric', placeholder: 'Harga', value: it.harga ? Number(angka(it.harga)).toLocaleString('id-ID') : '' });
      harga.addEventListener('input', () => { it.harga = angka(harga.value); segarkan(); });
      harga.addEventListener('blur', () => { harga.value = it.harga ? Number(it.harga).toLocaleString('id-ID') : ''; });
      const hapus = el('button', { type: 'button', class: 'sec', 'aria-label': `Hapus produk ${n + 1}`, onclick: () => { d.item.splice(n, 1); if (!d.item.length) d.item.push({ produk: '', durasi: '', qty: 1, harga: '' }); gambarForm(); segarkan(); } }, '✕');
      return el('div', { class: 'inv-item' }, produk, durasi, qty, harga, hapus);
    });
    form.replaceChildren(
      el('div', { class: 'inv-grid' },
        isian('Nomor invoice', inp('nomor')),
        isian('Tanggal', inp('tanggal', { type: 'date' })),
        isian('Status', status),
        d.status === 'DP' ? isian('Sudah dibayar (Rp)', inp('dibayar', { inputmode: 'numeric' })) : null,
        d.status !== 'LUNAS' ? isian('Jatuh tempo (opsional)', inp('tempo', { type: 'date' })) : null,
        isian('Metode bayar', inp('bayar', { placeholder: 'QRIS / transfer BCA / DANA…' }))),
      el('h3', { class: 'inv-sub' }, 'Pembeli'),
      el('div', { class: 'inv-grid' },
        isian('Nama', inp('nama')),
        isian('No. WhatsApp', inp('wa', { type: 'tel', inputmode: 'tel' })),
        isian('Email', inp('email', { type: 'email' }))),
      el('h3', { class: 'inv-sub' }, 'Produk'),
      el('div', { class: 'inv-items' }, item),
      el('button', { type: 'button', class: 'sec', onclick: () => { d.item.push({ produk: '', durasi: '', qty: 1, harga: '' }); gambarForm(); segarkan(); } }, '+ Tambah produk'),
      el('div', { class: 'inv-grid', style: 'margin-top:12px' },
        isian('Kode promo / affiliate', inp('kode')),
        isian('Diskon (Rp)', inp('diskon', { inputmode: 'numeric' })),
        isian('Biaya lain (Rp)', inp('biaya', { inputmode: 'numeric' }), 'Misal biaya admin / kode unik'),
        isian('Nama biaya lain', inp('biayaLabel', { placeholder: 'Biaya admin' }))),
      isian('Catatan (opsional)', inp('catatan', { tag: 'textarea', rows: 2 })));
  }

  // ---- pratinjau & tombol
  const pilihVersi = el('div', { class: 'inv-versi', role: 'group', 'aria-label': 'Versi invoice' });
  const bingkai = el('div', { class: 'inv-bingkai' });
  const skala = el('div', { class: 'inv-skala' });
  bingkai.append(skala);
  const ringkas = el('div', { class: 'inv-ringkas' });

  function gambarVersi() {
    pilihVersi.replaceChildren(...[['detail', 'Detail (A4)'], ['simple', 'Simple (struk WA)']].map(([v, t]) =>
      el('button', { type: 'button', class: d.versi === v ? '' : 'sec', 'aria-pressed': String(d.versi === v), onclick: () => { d.versi = v; gambarVersi(); segarkan(); } }, t)));
  }
  let jeda;
  function segarkan() {
    const h = hitung(d);
    const inv = d.versi === 'simple' ? invoiceSimple(d, h) : invoiceDetail(d, h, toko);
    skala.replaceChildren(inv);
    ringkas.textContent = `Total ${rp(h.total)}${d.status === 'DP' ? ` · sisa ${rp(h.sisa)}` : ''}`;
    requestAnimationFrame(pasSkala);
    clearTimeout(jeda);
    jeda = setTimeout(() => tulis(SIMPAN_DRAFT, d), 400);
  }
  function pasSkala() {
    const inv = skala.firstElementChild;
    if (!inv) return;
    const lebar = inv.offsetWidth, ruang = bingkai.clientWidth;
    const s = Math.min(1, ruang / lebar);
    skala.style.transform = `scale(${s})`;
    bingkai.style.height = `${inv.offsetHeight * s}px`;
  }
  window.addEventListener('resize', pasSkala);

  const namaFile = () => `${d.nomor.replaceAll('/', '-')}${d.versi === 'simple' ? '-simple' : ''}`;
  async function unduhPng() {
    const inv = skala.firstElementChild;
    toast('Menyiapkan gambar…');
    try {
      const { toPng } = await import('https://cdn.jsdelivr.net/npm/html-to-image@1.11.11/+esm');
      await document.fonts.ready;
      const url = await toPng(inv, { pixelRatio: 2, cacheBust: true, backgroundColor: '#ffffff' });
      const a = el('a', { href: url, download: namaFile() + '.png' }); document.body.append(a); a.click(); a.remove();
      simpanRiwayat();
    } catch (e) { toast('Gagal membuat gambar: ' + e.message, true); }
  }
  function cetak() {
    simpanRiwayat();
    document.body.classList.add('inv-mode-cetak', d.versi === 'simple' ? 'inv-cetak-simple' : 'inv-cetak-detail');
    const judulLama = document.title; document.title = namaFile();
    const selesai = () => { document.body.classList.remove('inv-mode-cetak', 'inv-cetak-simple', 'inv-cetak-detail'); document.title = judulLama; window.removeEventListener('afterprint', selesai); };
    window.addEventListener('afterprint', selesai);
    window.print();
    setTimeout(selesai, 1500);
  }
  function simpanRiwayat() {
    const m = d.nomor.match(/^INV\/IXVII\/(\d{8})\/(\d+)$/);
    if (m) pakaiNomor(m[1], Number(m[2]));
    const r = baca(SIMPAN_RIWAYAT, []).filter((x) => x.nomor !== d.nomor);
    r.unshift({ ...d, disimpan: Date.now() });
    tulis(SIMPAN_RIWAYAT, r.slice(0, 30));
    gambarRiwayat();
  }

  const kartuPratinjau = el('section', { class: 'card inv-kartu-pratinjau' },
    el('h2', {}, '4. Pratinjau & kirim'),
    pilihVersi, ringkas, bingkai,
    el('div', { class: 'row inv-aksi' },
      el('button', { type: 'button', onclick: unduhPng }, 'Unduh gambar (PNG)'),
      el('button', { type: 'button', class: 'sec', onclick: cetak }, 'Cetak / simpan PDF'),
      el('button', { type: 'button', class: 'sec', onclick: () => { salin(teksWa(d, hitung(d))); simpanRiwayat(); } }, 'Salin teks invoice'),
      el('button', { type: 'button', class: 'sec', onclick: () => {
        const n = rapikanWa(d.wa);
        if (!n) return toast('No. WhatsApp pembeli masih kosong', true);
        simpanRiwayat();
        window.open(tautanWa(n, teksWa(d, hitung(d))), '_blank', 'noopener');
      } }, 'Kirim teks ke WA pembeli'),
      el('button', { type: 'button', class: 'tautan', onclick: () => {
        if (!confirm('Mulai invoice baru? Isian yang sekarang akan dikosongkan (yang sudah diunduh/dikirim tetap ada di riwayat).')) return;
        d = awal(); tempel.value = ''; gambarForm(); gambarVersi(); segarkan();
      } }, 'Invoice baru')),
    el('p', { class: 'muted' }, 'Gambar PNG paling enak dikirim ke WhatsApp. Untuk PDF, pilih "Simpan sebagai PDF" di jendela cetak.'));

  // ---- riwayat
  const isiRiwayat = el('div', {});
  function gambarRiwayat() {
    const r = baca(SIMPAN_RIWAYAT, []);
    isiRiwayat.replaceChildren(r.length
      ? el('div', { class: 'inv-riwayat' }, r.map((x) => el('button', { type: 'button', class: 'sec', onclick: () => { d = { ...x }; delete d.disimpan; gambarForm(); gambarVersi(); segarkan(); window.scrollTo({ top: kartuForm.offsetTop - 80, behavior: 'smooth' }); } },
        el('b', {}, x.nomor), el('span', {}, `${x.nama || '–'} · ${rp(hitung(x).total)}`))))
      : el('p', { class: 'muted' }, 'Belum ada. Invoice tersimpan di sini setelah diunduh, dicetak, disalin, atau dikirim.'));
  }
  const kartuRiwayat = el('section', { class: 'card' }, el('h2', {}, 'Riwayat invoice (perangkat ini)'), isiRiwayat);

  halaman.replaceChildren(el('div', { class: 'inv-halaman' }, kartuTemplate, kartuTempel, kartuForm, kartuPratinjau, kartuRiwayat));
  gambarForm(); gambarVersi(); gambarRiwayat(); segarkan();
}
