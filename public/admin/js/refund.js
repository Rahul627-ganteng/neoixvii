// Kalkulator refund: hitung refund prorata yang adil untuk pembeli tapi tidak bikin rugi,
// bandingkan dengan opsi lain (ganti akun, saldo/kupon), lalu siapkan template chat WhatsApp-nya.
// Tidak menulis apa pun ke database; aturan potongan disimpan di perangkat ini.
import { el, q, rp, toast, tautanWa, rapikanWa, isian, hariIni } from './alat.js';

export const KUNCI_REFUND = 'ixvii-refund-kode';
const SIMPAN_ATURAN = 'ixvii-refund-aturan';
const ATURAN_AWAL = { biaya: 2500, bulat: 1000, minHari: 1, bonusKupon: 10, potongBerubahPikiran: 100 };

const PENYEBAB = {
  kami: { label: 'Kendala dari kami (akun bermasalah & tidak bisa diganti)', singkat: 'kendala dari kami' },
  belumKirim: { label: 'Pembeli batal sebelum akun dikirim', singkat: 'batal sebelum akun dikirim' },
  berubah: { label: 'Pembeli berubah pikiran setelah akun dikirim', singkat: 'berubah pikiran' },
  langgar: { label: 'Pembeli melanggar aturan pemakaian (garansi hangus)', singkat: 'melanggar aturan' },
};

const baca = () => { try { return { ...ATURAN_AWAL, ...JSON.parse(localStorage.getItem(SIMPAN_ATURAN) || '{}') }; } catch { return { ...ATURAN_AWAL }; } };
const angka = (v) => Number(String(v ?? '').replace(/[^\d]/g, '')) || 0;
const hariAntara = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / 864e5);
const bulatBawah = (n, k) => (k > 0 ? Math.floor(n / k) * k : Math.floor(n));
const tglPanjang = (s) => (s ? new Date(s + 'T12:00:00').toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : '–');

/** Inti perhitungan. Semua angka dalam rupiah. */
export function hitungRefund(d, at) {
  const P = angka(d.bayar), H = angka(d.hpp), D = Math.max(1, Number(d.durasi) || 1);
  const pakaiAsli = d.mulai && d.kendala ? hariAntara(d.mulai, d.kendala) : 0;
  const U = Math.min(D, Math.max(d.penyebab === 'belumKirim' ? 0 : at.minHari, pakaiAsli));
  const S = D - U;
  const prorata = Math.round((P * S) / D);
  const balik = angka(d.supplier);                 // dana yang dikembalikan supplier ke kamu
  const hppSisa = Math.round((H * S) / D);          // modal untuk masa sisa (kalau beli akun pengganti)
  let tunai = 0, alasan = '';
  switch (d.penyebab) {
    case 'kami': tunai = bulatBawah(prorata, at.bulat); alasan = 'prorata sisa hari, tanpa potongan biaya karena kendala dari kami'; break;
    case 'belumKirim': tunai = bulatBawah(Math.max(0, P - at.biaya), at.bulat); alasan = `dana penuh dikurangi biaya admin ${rp(at.biaya)}`; break;
    case 'berubah': {
      const persen = Math.max(0, 100 - at.potongBerubahPikiran) / 100;
      tunai = bulatBawah(Math.max(0, prorata * persen - at.biaya), at.bulat);
      alasan = persen ? `prorata sisa hari × ${Math.round(persen * 100)}% dikurangi biaya admin` : 'akun sudah dikirim & dipakai, jadi tidak ada refund tunai';
      break;
    }
    default: tunai = 0; alasan = 'garansi hangus karena pelanggaran aturan pemakaian';
  }
  const untungAwal = P - H;
  const batasAman = Math.max(0, untungAwal + balik);                 // refund maksimal supaya pesanan ini tidak rugi
  const margin = P > 0 ? Math.max(0, Math.min(1, H / P)) : 1;        // porsi modal dari harga jual
  // saldo/kupon: lebih besar dari tunai supaya menarik, tapi tidak pernah melebihi yang dibayar.
  // Berubah pikiran: tanpa bonus, dikurangi biaya admin.
  const dasarKupon = d.penyebab === 'berubah' ? Math.max(0, prorata - at.biaya) : Math.max(prorata, tunai) * (1 + at.bonusKupon / 100);
  const kupon = Math.min(bulatBawah(P, at.bulat), bulatBawah(dasarKupon, at.bulat));
  const opsi = [
    { k: 'ganti', judul: 'Ganti akun / perbaiki sampai sisa masa aktif', nilai: `${S} hari sisa masa aktif`, biaya: d.gantiGratis ? 0 : hppSisa,
      ket: d.gantiGratis ? 'supplier memberi akun pengganti gratis' : 'perkiraan modal akun pengganti untuk sisa hari', boleh: d.penyebab === 'kami' && S > 0 },
    { k: 'kupon', judul: d.penyebab === 'berubah' ? 'Saldo / kupon belanja' : `Saldo / kupon belanja (+${at.bonusKupon}% bonus)`, nilai: rp(kupon), biaya: Math.round(kupon * margin),
      ket: 'biaya nyatamu hanya porsi modal saat kupon dipakai belanja, dan pembeli tetap belanja di toko', boleh: d.penyebab !== 'langgar' && kupon > 0 },
    { k: 'tunai', judul: 'Refund tunai', nilai: rp(tunai), biaya: Math.max(0, tunai - balik), ket: alasan, boleh: tunai > 0 },
  ];
  const tersedia = opsi.filter((o) => o.boleh).sort((a, b) => a.biaya - b.biaya);
  return { P, H, D, U, S, prorata, tunai, balik, hppSisa, untungAwal, batasAman, kupon, opsi, saran: tersedia[0]?.k ?? null,
    untungSetelah: untungAwal - tunai + balik, aman: tunai <= batasAman, alasan };
}

// ---------------------------------------------------------------- template chat
function templat(d, h) {
  const nama = d.nama || 'kak';
  const kode = d.kode ? ` (${d.kode})` : '';
  const prod = d.produk || 'langganannya';
  const rinci = [
    `• Total dibayar: ${rp(h.P)}`,
    `• Masa aktif: ${h.D} hari, terpakai ${h.U} hari, sisa ${h.S} hari`,
    `• Nilai sisa (prorata): ${rp(h.prorata)}`,
    d.penyebab === 'kami' ? '• Potongan: tidak ada (kendala dari kami)' : `• Biaya admin: ${rp(baca().biaya)}`,
  ].join('\n');
  return [
    { k: 'cek', judul: '1. Tanya kendala & tawarkan perbaikan dulu', teks:
`Halo ${nama} 🙏 Mohon maaf atas kendalanya di pesanan ${prod}${kode}.

Boleh kirim screenshot kendalanya + kapan mulai terjadi? Kami cek dulu dan prioritaskan *perbaikan / ganti akun* supaya kakak tetap bisa pakai sampai masa aktif selesai. Biasanya beres dalam 1×24 jam.` },
    { k: 'ganti', judul: '2. Ganti akun (opsi paling hemat)', teks:
`Halo ${nama}, kendalanya sudah kami cek 🙏

Kami gantikan dengan akun baru untuk sisa masa aktif *${h.S} hari* (sampai ${tglPanjang(d.berakhir)}). Detail akun pengganti kami kirim di chat ini, dan garansinya tetap berlaku seperti biasa.

Kalau ada kendala lagi, langsung kabari kami ya.` },
    { k: 'kupon', judul: '3. Tawarkan saldo / kupon (lebih besar dari tunai)', teks:
`Halo ${nama} 🙏 Untuk pesanan ${prod}${kode}, kami punya dua pilihan:

1️⃣ *Saldo belanja ${rp(h.kupon)}*${d.penyebab === 'berubah' ? '' : ` (sudah termasuk bonus ${baca().bonusKupon}%)`}, bisa dipakai untuk aplikasi apa saja di IXVII.CO, langsung aktif hari ini.
2️⃣ Refund tunai ${rp(h.tunai)} (prorata sisa ${h.S} hari${d.penyebab === 'kami' ? '' : ', dipotong biaya admin'}).

Rincian:
${rinci}

Kakak mau pilih yang mana?` },
    { k: 'tunai', judul: '4. Rincian refund tunai', teks:
`Halo ${nama}, berikut rincian refund pesanan ${prod}${kode}:

${rinci}
*Refund: ${rp(h.tunai)}*

Mohon kirim nomor rekening / e-wallet + nama pemiliknya ya. Dana kami transfer maksimal 1×24 jam setelah data diterima. Kami tidak pernah meminta PIN, OTP, atau password.

Setelah refund, akses akun ${prod} akan kami nonaktifkan.` },
    { k: 'tolak', judul: '5. Penolakan halus (garansi hangus / berubah pikiran)', teks: d.penyebab === 'langgar'
      ? `Halo ${nama} 🙏 Kami sudah cek pesanan ${prod}${kode}. Mohon maaf, kendalanya terjadi karena aturan pemakaian tidak diikuti (misalnya ganti password/email atau login di perangkat berlebih), jadi garansi dan refund tidak berlaku sesuai ketentuan garansi kami.

Sebagai gantinya, kakak bisa pakai *diskon khusus* untuk pembelian berikutnya. Mau kami bantu pilihkan paket yang pas?`
      : `Halo ${nama} 🙏 Untuk pesanan ${prod}${kode}, akunnya sudah dikirim dan aktif, jadi sesuai ketentuan kami tidak bisa refund tunai karena alasan berubah pikiran.

Tapi kami bisa bantu dengan *saldo belanja ${rp(h.kupon)}* untuk aplikasi lain di IXVII.CO. Mau diambil?` },
    { k: 'selesai', judul: '6. Konfirmasi refund sudah ditransfer', teks:
`Halo ${nama}, refund pesanan ${prod}${kode} sebesar *${rp(h.tunai)}* sudah kami transfer ✅ Mohon dicek ya.

Terima kasih sudah sabar, dan mohon maaf atas ketidaknyamanannya 🙏 Semoga kita bisa melayani kakak lagi di lain waktu.` },
  ];
}

async function salin(teks) {
  try { await navigator.clipboard.writeText(teks); toast('Template disalin'); } catch { prompt('Salin teks ini:', teks); }
}

// ---------------------------------------------------------------- halaman
export async function halamanRefund(supabase, halaman) {
  let at = baca();
  const d = { kode: '', nama: '', wa: '', produk: '', bayar: '', hpp: '', durasi: 30, mulai: '', berakhir: '', kendala: hariIni(), penyebab: 'kami', supplier: '', gantiGratis: false };

  const hasil = el('div');
  const form = el('div');

  function inp(k, attrs = {}) {
    const tag = attrs.tag || 'input';
    const e = el(tag, { ...(tag === 'input' && !attrs.type ? { type: 'text' } : {}), ...attrs, tag: null, value: d[k] ?? '' });
    e.addEventListener('input', () => { d[k] = attrs.type === 'checkbox' ? e.checked : e.value; hitung(); });
    if (attrs.type === 'checkbox') { e.checked = !!d[k]; e.addEventListener('change', () => { d[k] = e.checked; hitung(); }); }
    return e;
  }

  // ---- ambil dari kode pesanan
  const kode = el('input', { type: 'text', placeholder: 'Kode pesanan, mis. IX-AB12CD', autocapitalize: 'characters' });
  const ambil = el('button', { type: 'button', class: 'kecil' }, 'Ambil data pesanan');
  async function muatPesanan(k) {
    if (!k) return toast('Isi kode pesanan dulu', true);
    ambil.disabled = true;
    try {
      const o = await q(supabase.from('orders')
        .select('code,customer_name,customer_wa,total,status,starts_on,ends_on,created_at,delivered_at,order_items(app_name,plan_label,variant_label,price,hpp,qty)')
        .eq('code', k.trim().toUpperCase()).maybeSingle());
      if (!o) { toast('Pesanan tidak ditemukan', true); return; }
      const items = o.order_items || [];
      Object.assign(d, {
        kode: o.code, nama: o.customer_name, wa: o.customer_wa, bayar: o.total,
        hpp: items.reduce((t, i) => t + (Number(i.hpp) || 0) * (Number(i.qty) || 1), 0),
        produk: items.map((i) => `${i.app_name} ${i.variant_label}`).join(' + '),
        mulai: o.starts_on || (o.delivered_at || o.created_at || '').slice(0, 10),
        berakhir: o.ends_on || '',
        durasi: o.starts_on && o.ends_on ? Math.max(1, hariAntara(o.starts_on, o.ends_on)) : d.durasi,
        penyebab: ['menunggu_bayar', 'dibayar'].includes(o.status) && !o.delivered_at ? 'belumKirim' : d.penyebab,
      });
      if (items.some((i) => i.hpp == null)) toast('Sebagian item belum punya HPP, isi modal manual supaya hitungan rugi akurat', true);
      else toast(`Data ${o.code} terisi`);
      gambarForm(); hitung();
    } catch (err) { toast('Gagal: ' + err.message, true); }
    finally { ambil.disabled = false; }
  }
  ambil.addEventListener('click', () => muatPesanan(kode.value));

  function gambarForm() {
    const sebab = el('div', { class: 'pilih-sebab' }, Object.entries(PENYEBAB).map(([k, v]) => {
      const r = el('input', { type: 'radio', name: 'sebab', value: k, checked: d.penyebab === k });
      r.addEventListener('change', () => { d.penyebab = k; hitung(); });
      return el('label', { class: 'row', style: 'gap:8px;align-items:flex-start' }, r, el('span', {}, v.label));
    }));
    const durasi = inp('durasi', { type: 'number', min: 1, inputmode: 'numeric' });
    const cepat = el('div', { class: 'row', style: 'gap:4px;margin-top:4px' }, [[30, '1 bln'], [90, '3 bln'], [180, '6 bln'], [365, '1 thn']].map(([n, l]) =>
      el('button', { type: 'button', class: 'sec kecil', onclick: () => { d.durasi = n; durasi.value = n; hitung(); } }, l)));
    form.replaceChildren(
      el('div', { class: 'grid2' },
        isian('Nama pembeli', inp('nama')), isian('No. WhatsApp', inp('wa', { type: 'tel', inputmode: 'tel' })),
        isian('Produk', inp('produk', { placeholder: 'mis. Canva Pro 1 Tahun' })),
        isian('Harga yang dibayar (Rp)', inp('bayar', { inputmode: 'numeric' })),
        isian('Modal / HPP (Rp)', inp('hpp', { inputmode: 'numeric' }), 'Modal yang sudah keluar untuk pesanan ini'),
        isian('Dana kembali dari supplier (Rp)', inp('supplier', { inputmode: 'numeric', placeholder: '0' }), 'Isi kalau supplier mengembalikan dana ke kamu'),
        isian('Mulai aktif', inp('mulai', { type: 'date' })),
        el('div', {}, isian('Durasi paket (hari)', durasi), cepat),
        isian('Tanggal kendala / minta refund', inp('kendala', { type: 'date' }))),
      el('label', { class: 'row', style: 'gap:8px;margin:8px 0' }, inp('gantiGratis', { type: 'checkbox' }), el('span', {}, 'Supplier memberi akun pengganti gratis')),
      el('h3', { class: 'judul-kecil' }, 'Penyebab refund'), sebab);
  }

  // ---- aturan potongan
  const aturan = el('details', { class: 'item-form' });
  function gambarAturan() {
    const f = (k, label, bantu) => {
      const e = el('input', { type: 'number', min: 0, value: at[k], inputmode: 'numeric' });
      e.addEventListener('input', () => { at = { ...at, [k]: Number(e.value) || 0 }; localStorage.setItem(SIMPAN_ATURAN, JSON.stringify(at)); hitung(); });
      return isian(label, e, bantu);
    };
    aturan.replaceChildren(el('summary', {}, el('b', {}, 'Aturan potongan'), el('span', { class: 'muted' }, ' (tersimpan di perangkat ini)')),
      el('div', { class: 'grid2', style: 'margin-top:8px' },
        f('biaya', 'Biaya admin refund (Rp)', 'Tidak dipakai kalau kendala dari kami'),
        f('minHari', 'Minimal hari terpakai', 'Hari pertama dihitung terpakai walau baru dikirim'),
        f('bulat', 'Bulatkan ke bawah (Rp)', 'mis. 1000 → Rp27.640 jadi Rp27.000'),
        f('bonusKupon', 'Bonus saldo/kupon (%)', 'Supaya pembeli memilih saldo, bukan tunai'),
        f('potongBerubahPikiran', 'Potongan berubah pikiran (%)', '100 = tidak ada refund tunai setelah akun dikirim')),
      el('button', { type: 'button', class: 'sec kecil', onclick: () => { at = { ...ATURAN_AWAL }; localStorage.removeItem(SIMPAN_ATURAN); gambarAturan(); hitung(); } }, 'Kembalikan ke awal'));
  }

  // ---- hasil
  function hitung() {
    if (!angka(d.bayar)) { hasil.replaceChildren(el('p', { class: 'muted' }, 'Isi harga yang dibayar (atau ambil dari kode pesanan) untuk melihat hitungannya.')); return; }
    const h = hitungRefund(d, at);
    const kartu = (n, l, kelas = '') => el('div', { class: 'stat ' + kelas }, el('b', {}, n), el('span', {}, l));
    const tpl = templat(d, h);
    const urutTpl = { kami: ['cek', 'ganti', 'kupon', 'tunai', 'selesai'], belumKirim: ['tunai', 'selesai', 'kupon'], berubah: ['tolak', 'kupon', 'tunai', 'selesai'], langgar: ['tolak'] }[d.penyebab];
    const waNo = rapikanWa(d.wa);
    hasil.replaceChildren(
      el('div', { class: 'stats' },
        kartu(rp(h.tunai), 'refund tunai yang wajar', h.aman ? 'hijau' : 'merah'),
        kartu(`${h.U} / ${h.D} hari`, `terpakai · sisa ${h.S} hari`),
        kartu(rp(h.batasAman), 'refund maksimal tanpa rugi', 'kuning'),
        kartu(rp(h.untungSetelah), 'untung pesanan ini setelah refund', h.untungSetelah < 0 ? 'merah' : 'hijau')),
      el('p', { class: 'muted' }, `Hitungan: ${h.alasan}. Nilai sisa prorata ${rp(h.prorata)} = ${rp(h.P)} × ${h.S}/${h.D} hari.`),
      !h.aman ? el('div', { class: 'msg warn' }, `Refund tunai ${rp(h.tunai)} melebihi untungmu (${rp(h.batasAman)}), jadi pesanan ini akan rugi ${rp(h.tunai - h.batasAman)}. Tawarkan ganti akun atau saldo/kupon dulu, atau minta dana kembali ke supplier.`) : null,
      el('h3', { class: 'judul-kecil' }, 'Pilihan untuk pembeli (urut dari yang paling hemat buatmu)'),
      el('div', { class: 'opsi-refund' }, h.opsi.filter((o) => o.boleh).sort((a, b) => a.biaya - b.biaya).map((o) => el('div', { class: 'item-form' + (o.k === h.saran ? ' saran' : '') },
        el('div', { class: 'row', style: 'justify-content:space-between' }, el('b', {}, o.judul), o.k === h.saran ? el('span', { class: 'tag hijau' }, 'Paling hemat') : null),
        el('div', {}, 'Untuk pembeli: ', el('b', {}, o.nilai)),
        el('div', {}, 'Biaya nyata buatmu: ', el('b', { style: o.biaya > h.batasAman ? 'color:var(--red)' : '' }, rp(o.biaya))),
        el('div', { class: 'muted' }, o.ket)))),
      el('h3', { class: 'judul-kecil' }, 'Template chat'),
      el('div', { class: 'template-refund' }, urutTpl.map((k) => tpl.find((t) => t.k === k)).map((t) => el('details', { class: 'item-form', open: t.k === urutTpl[0] },
        el('summary', {}, el('b', {}, t.judul)),
        el('pre', { class: 'inv-template' }, t.teks),
        el('div', { class: 'row' },
          el('button', { type: 'button', class: 'kecil', onclick: () => salin(t.teks) }, 'Salin'),
          waNo ? el('a', { class: 'btn kecil wa', href: tautanWa(waNo, t.teks), target: '_blank', rel: 'noopener' }, 'Kirim ke WA pembeli') : null)))));
  }

  halaman.replaceChildren(
    el('section', { class: 'card' }, el('h2', {}, 'Kalkulator refund'),
      el('p', { class: 'sub' }, 'Refund dihitung prorata dari sisa hari, dibandingkan dengan untungmu, lalu disarankan opsi yang paling hemat (ganti akun → saldo/kupon → tunai) beserta template chat-nya.'),
      el('div', { class: 'row' }, kode, ambil), el('div', { style: 'margin-top:12px' }, form), el('div', { style: 'margin-top:12px' }, aturan)),
    el('section', { class: 'card' }, el('h2', {}, 'Hasil'), hasil));
  gambarForm(); gambarAturan(); hitung();
  const minta = sessionStorage.getItem(KUNCI_REFUND);
  if (minta) { sessionStorage.removeItem(KUNCI_REFUND); kode.value = minta; muatPesanan(minta); }
}
