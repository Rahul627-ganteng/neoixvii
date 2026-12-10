// Menu Pelanggan: semua pesanan dikelompokkan per orang (otomatis dari nomor WhatsApp, atau nama kalau tanpa nomor).
// Cari pembeli lama, lihat riwayat & langganannya, gabungkan yang ternyata orang yang sama,
// lalu ajak jadi member (dapat kode ajak untuk mengajak teman).
import { el, q, rp, toast, waktu, hariIni, tautanWa, rapikanWa, isian } from './alat.js';
import { STATUS } from './pesanan.js';

export const KUNCI_BUKA = 'ixvii-buka-pelanggan';
const SARING = [
  ['semua', 'Semua', () => true],
  ['ulang', 'Langganan berulang', (p) => p.pesanan >= 2],
  ['aktif', 'Langganan aktif', (p) => p.langganan_aktif > 0],
  ['bukan', 'Belum member', (p) => !p.member_id && p.pesanan > 0],
  ['member', 'Member', (p) => !!p.member_id],
  ['belum', 'Belum pernah bayar', (p) => p.pesanan === 0],
];
const URUT = [
  ['belanja', 'Belanja terbesar', (a, b) => b.belanja - a.belanja || b.pesanan - a.pesanan],
  ['pesanan', 'Paling sering beli', (a, b) => b.pesanan - a.pesanan || b.belanja - a.belanja],
  ['terakhir', 'Terakhir beli', (a, b) => String(b.terakhir ?? '').localeCompare(String(a.terakhir ?? ''))],
  ['akhir', 'Langganan paling cepat berakhir', (a, b) => String(a.berakhir_terdekat ?? '9').localeCompare(String(b.berakhir_terdekat ?? '9'))],
  ['nama', 'Nama A–Z', (a, b) => a.nama.localeCompare(b.nama, 'id')],
];
let saring = 'semua';
let urut = 'belanja';
let cari = '';

const tgl = (d) => (d ? new Date(String(d).length <= 10 ? d + 'T00:00:00' : d).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '–');
const normNama = (n) => String(n ?? '').toLowerCase().normalize('NFKD').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
const teksPotongan = (jenis, nilai, maks) => (jenis === 'persen'
  ? `diskon ${Number(nilai)}%${maks ? ` (maks ${rp(maks)})` : ''}` : `potongan ${rp(nilai)}`);

async function salin(teks, pesan = 'Disalin') {
  try { await navigator.clipboard.writeText(teks); toast(pesan); } catch { prompt('Salin teks ini:', teks); }
}

export async function halamanPelanggan(supabase, halaman) {
  let semua;
  try {
    semua = await q(supabase.from('v_pelanggan').select('*').limit(5000));
  } catch {
    halaman.replaceChildren(el('div', { class: 'msg warn' }, 'Menu Pelanggan butuh migration 20261210000000_pelanggan_laporan_ulasan.sql. Jalankan dulu di SQL Editor Supabase.'));
    return;
  }
  const [ajak, prog] = await Promise.all([
    q(supabase.from('ajak_program').select('*').eq('id', 1).maybeSingle()).catch(() => null),
    q(supabase.from('member_program').select('*').eq('id', 1).maybeSingle()).catch(() => null),
  ]);
  const hari = hariIni();
  const diskonMemberJalan = prog?.aktif && (!prog.mulai || prog.mulai <= hari) && (!prog.sampai || prog.sampai >= hari);
  const terbuka = new Set();
  const dipilih = new Set();
  const minta = sessionStorage.getItem(KUNCI_BUKA);
  if (minta) { sessionStorage.removeItem(KUNCI_BUKA); terbuka.add(Number(minta)); saring = 'semua'; cari = ''; }

  const muatUlang = async (id) => {
    const r = await q(supabase.from('v_pelanggan').select('*').eq('id', id).maybeSingle());
    const i = semua.findIndex((p) => p.id === id);
    if (r) { if (i >= 0) semua[i] = r; else semua.push(r); } else if (i >= 0) semua.splice(i, 1);
  };

  // ---------------------------------------------------------------- ringkasan
  const ringkas = el('div', { class: 'stats' });
  const stat = (n, l, kelas = '') => el('div', { class: 'stat ' + kelas }, el('b', {}, n), el('span', {}, l));
  function gambarRingkas() {
    const bayar = semua.filter((p) => p.pesanan > 0);
    const ulang = bayar.filter((p) => p.pesanan >= 2);
    const total = bayar.reduce((s, p) => s + Number(p.belanja), 0);
    ringkas.replaceChildren(
      stat(bayar.length, 'pelanggan yang sudah bayar'),
      stat(`${ulang.length}`, `langganan berulang (${bayar.length ? Math.round((ulang.length / bayar.length) * 100) : 0}%)`, 'hijau'),
      stat(semua.filter((p) => p.member_id).length, 'sudah jadi member'),
      stat(bayar.filter((p) => !p.member_id && p.wa).length, 'bisa diajak jadi member', 'kuning'),
      stat(rp(bayar.length ? Math.round(total / bayar.length) : 0), 'rata-rata belanja per orang'));
  }

  // ---------------------------------------------------------------- saran gabung (nama sama, nomor beda / tanpa nomor)
  const saran = el('div');
  function gambarSaran() {
    const grup = new Map();
    for (const p of semua) {
      const k = normNama(p.nama);
      if (k.length < 3) continue;
      if (!grup.has(k)) grup.set(k, []);
      grup.get(k).push(p);
    }
    const ganda = [...grup.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
    if (!ganda.length) { saran.replaceChildren(); return; }
    saran.replaceChildren(el('section', { class: 'card' },
      el('h2', {}, `Kemungkinan orang yang sama (${ganda.length})`),
      el('p', { class: 'sub' }, 'Namanya sama tapi tercatat terpisah (beda nomor, atau salah satunya tanpa nomor). Gabungkan kalau memang orang yang sama: semua pesanannya jadi satu riwayat.'),
      el('div', { class: 'saran-gabung' }, ganda.slice(0, 30).map((g) => {
        const utama = g.slice().sort((a, b) => b.pesanan_semua - a.pesanan_semua || (b.wa ? 1 : 0) - (a.wa ? 1 : 0))[0];
        const tombol = el('button', { type: 'button', class: 'kecil' }, 'Gabungkan');
        tombol.addEventListener('click', () => gabung(utama.id, g.filter((p) => p.id !== utama.id).map((p) => p.id), tombol));
        return el('div', { class: 'item-form' },
          el('b', {}, utama.nama),
          el('ul', { class: 'isi-pesanan' }, g.map((p) => el('li', {}, `${p.wa ? '+' + p.wa : 'tanpa nomor'} · ${p.pesanan_semua} pesanan`, el('span', { class: 'num' }, rp(p.belanja))))),
          el('div', { class: 'row' }, tombol, el('button', { type: 'button', class: 'sec kecil', onclick: () => { cari = utama.nama; kotakCari.value = cari; saring = 'semua'; gambarDaftar(); kotakCari.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 'Lihat dulu')));
      }))));
  }

  async function gabung(utama, lain, tombol) {
    const u = semua.find((p) => p.id === utama);
    if (!confirm(`Gabungkan ${lain.length} pelanggan lain ke "${u?.nama}"? Semua pesanannya pindah ke satu riwayat. Nomor lain disimpan di catatan.`)) return;
    if (tombol) tombol.disabled = true;
    try {
      const h = await q(supabase.rpc('gabung_pelanggan', { p_utama: utama, p_lain: lain }));
      for (const id of lain) { const i = semua.findIndex((p) => p.id === id); if (i >= 0) semua.splice(i, 1); dipilih.delete(id); terbuka.delete(id); }
      dipilih.delete(utama);
      await muatUlang(utama);
      terbuka.add(utama);
      toast(`Digabung · ${h.pesanan_dipindah} pesanan pindah ke ${u?.nama}`);
      gambarSemua();
    } catch (err) { toast('Gagal: ' + err.message, true); if (tombol) tombol.disabled = false; }
  }

  // ---------------------------------------------------------------- daftar
  const kotakCari = el('input', { type: 'search', placeholder: 'Cari nama, nomor WhatsApp, atau aplikasi…', value: cari, 'aria-label': 'Cari pelanggan' });
  const tab = el('div', { class: 'row tab', role: 'group', 'aria-label': 'Saring pelanggan' });
  const pilihUrut = el('select', { 'aria-label': 'Urutkan pelanggan' }, URUT.map(([k, l]) => el('option', { value: k, selected: k === urut }, l)));
  const info = el('p', { class: 'muted info-hasil' });
  const barGabung = el('div', { class: 'bar-gabung', hidden: true });
  const daftar = el('div');
  let jeda;
  kotakCari.addEventListener('input', () => { clearTimeout(jeda); jeda = setTimeout(() => { cari = kotakCari.value.trim(); gambarDaftar(); }, 200); });
  pilihUrut.addEventListener('change', () => { urut = pilihUrut.value; gambarDaftar(); });

  function gambarBarGabung() {
    barGabung.hidden = dipilih.size < 2;
    if (dipilih.size < 2) return;
    const ps = semua.filter((p) => dipilih.has(p.id));
    const pilihUtama = el('select', { 'aria-label': 'Pelanggan utama' }, ps.sort((a, b) => b.pesanan_semua - a.pesanan_semua)
      .map((p) => el('option', { value: p.id }, `${p.nama}${p.wa ? ' · +' + p.wa : ''}`)));
    barGabung.replaceChildren(el('b', {}, `${dipilih.size} dipilih`), el('span', { class: 'muted' }, 'gabung ke'), pilihUtama,
      el('button', { type: 'button', class: 'kecil', onclick: (e) => gabung(Number(pilihUtama.value), [...dipilih].filter((id) => id !== Number(pilihUtama.value)), e.currentTarget) }, 'Gabungkan'),
      el('button', { type: 'button', class: 'sec kecil', onclick: () => { dipilih.clear(); gambarDaftar(); } }, 'Batal'));
  }

  function gambarDaftar() {
    const kata = cari.toLowerCase().replace(/^\+/, '');
    const angkaWa = rapikanWa(kata) || kata.replace(/\D/g, '');
    const cocokCari = (p) => !kata || p.nama.toLowerCase().includes(kata) || (angkaWa.length >= 4 && (p.wa || '').includes(angkaWa))
      || (p.aplikasi || []).some((a) => a.toLowerCase().includes(kata));
    const lolos = semua.filter(cocokCari);
    tab.replaceChildren(...SARING.map(([k, l, f]) => el('button', {
      type: 'button', class: 'kecil ' + (k === saring ? '' : 'sec'), 'aria-pressed': String(k === saring),
      onclick: () => { saring = k; gambarDaftar(); },
    }, `${l} (${lolos.filter(f).length})`)));
    const f = SARING.find(([k]) => k === saring)[2];
    const hasil = lolos.filter(f).sort(URUT.find(([k]) => k === urut)[2]);
    info.textContent = `${hasil.length} pelanggan · total belanja ${rp(hasil.reduce((s, p) => s + Number(p.belanja), 0))}${hasil.length > 200 ? ' · menampilkan 200 teratas, pakai pencarian untuk yang lain' : ''}`;
    daftar.replaceChildren(...(hasil.length ? hasil.slice(0, 200).map(kartu) : [el('p', { class: 'muted' }, semua.length ? 'Tidak ada pelanggan yang cocok.' : 'Belum ada pesanan.')]));
    gambarBarGabung();
    const buka = daftar.querySelector('article.pelanggan.terbuka');
    if (buka && minta) { buka.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
  }

  function kartu(p) {
    const cek = el('input', { type: 'checkbox', 'aria-label': `Pilih ${p.nama} untuk digabung`, checked: dipilih.has(p.id) });
    cek.addEventListener('change', () => { if (cek.checked) dipilih.add(p.id); else dipilih.delete(p.id); gambarBarGabung(); });
    const detail = el('div');
    const art = el('article', { class: 'pelanggan item-form' + (terbuka.has(p.id) ? ' terbuka' : '') });
    const tombolDetail = el('button', { type: 'button', class: 'sec kecil', 'aria-expanded': String(terbuka.has(p.id)) }, terbuka.has(p.id) ? 'Tutup' : 'Riwayat & aksi');
    tombolDetail.addEventListener('click', () => {
      if (terbuka.has(p.id)) { terbuka.delete(p.id); detail.replaceChildren(); art.classList.remove('terbuka'); tombolDetail.textContent = 'Riwayat & aksi'; tombolDetail.setAttribute('aria-expanded', 'false'); }
      else { terbuka.add(p.id); art.classList.add('terbuka'); tombolDetail.textContent = 'Tutup'; tombolDetail.setAttribute('aria-expanded', 'true'); isiDetail(p, detail); }
    });
    const sisa = p.berakhir_terdekat ? Math.round((Date.parse(p.berakhir_terdekat + 'T00:00:00Z') - Date.parse(hari + 'T00:00:00Z')) / 864e5) : null;
    art.append(
      el('div', { class: 'row', style: 'justify-content:space-between;align-items:flex-start' },
        el('label', { class: 'row', style: 'gap:8px;align-items:flex-start;flex:1 1 260px' }, cek,
          el('div', {},
            el('b', { class: 'nama-pelanggan' }, p.nama), ' ',
            p.pesanan >= 2 ? el('span', { class: 'tag hijau' }, `${p.pesanan}× langganan`) : p.pesanan === 1 ? el('span', { class: 'tag' }, '1× beli') : el('span', { class: 'tag kuning' }, 'belum bayar'),
            p.member_id ? el('span', { class: 'tag biru' }, p.member_aktif ? 'Member' : 'Member nonaktif') : null,
            p.langganan_aktif ? el('span', { class: 'tag ' + (sisa != null && sisa <= 3 ? 'merah' : 'hijau') }, `${p.langganan_aktif} aktif${sisa != null ? ` · ${sisa < 0 ? 'lewat' : 'sisa ' + sisa + ' hari'}` : ''}`) : null,
            el('div', { class: 'muted' }, p.wa ? '+' + p.wa : 'tanpa nomor WhatsApp', p.terakhir ? ` · terakhir ${tgl(p.terakhir)}` : ''))),
        el('div', { style: 'text-align:right' }, el('b', {}, rp(p.belanja)), el('div', { class: 'muted' }, `${p.pesanan_semua} pesanan`))),
      (p.aplikasi || []).length ? el('div', { class: 'chip-app' }, p.aplikasi.slice(0, 10).map((a) => el('span', { class: 'tag' }, a)), p.aplikasi.length > 10 ? el('span', { class: 'muted' }, `+${p.aplikasi.length - 10}`) : null) : null,
      el('div', { class: 'row', style: 'margin-top:8px' }, tombolDetail,
        p.wa ? el('a', { class: 'btn kecil wa', href: tautanWa(p.wa, `Halo ${p.nama}, ini admin IXVII.CO 🙏`), target: '_blank', rel: 'noopener' }, 'Chat WhatsApp') : null),
      detail);
    if (terbuka.has(p.id)) isiDetail(p, detail);
    return art;
  }

  // ---------------------------------------------------------------- detail: data, member, langganan, riwayat
  async function isiDetail(p, wadah) {
    wadah.replaceChildren(el('p', { class: 'muted' }, 'Memuat riwayat…'));
    let orders;
    try {
      orders = await q(supabase.from('orders')
        .select('id,code,status,total,created_at,starts_on,ends_on,ends_earliest,customer_name,customer_wa,order_items(app_name,plan_label,variant_label,price)')
        .eq('pelanggan_id', p.id).order('created_at', { ascending: false }).limit(300));
    } catch (err) { wadah.replaceChildren(el('div', { class: 'msg err' }, err.message)); return; }

    // langganan per aplikasi: periode aktif terakhir
    const perApp = new Map();
    for (const o of orders) {
      if (!['aktif', 'selesai'].includes(o.status) || !o.ends_on) continue;
      for (const i of o.order_items || []) {
        const lama = perApp.get(i.app_name);
        if (!lama || o.ends_on > lama.ends_on) perApp.set(i.app_name, { ends_on: o.ends_on, ends_earliest: o.ends_earliest, status: o.status, paket: `${i.plan_label} · ${i.variant_label}` });
      }
    }
    const langganan = [...perApp].sort((a, b) => b[1].ends_on.localeCompare(a[1].ends_on));

    // data pelanggan
    const fNama = el('input', { type: 'text', value: p.nama, maxlength: 80 });
    const fWa = el('input', { type: 'tel', inputmode: 'tel', value: p.wa ? '+' + p.wa : '', placeholder: '08… (opsional)' });
    const fEmail = el('input', { type: 'email', value: p.email || '', maxlength: 120, placeholder: 'opsional' });
    const fCatatan = el('textarea', { rows: 2, maxlength: 1000, placeholder: 'mis. suka paket tahunan, akun Canva pakai email kantor…' }, p.catatan || '');
    fCatatan.value = p.catatan || '';
    const simpan = el('button', { type: 'button', class: 'kecil' }, 'Simpan data');
    simpan.addEventListener('click', async () => {
      const nama = fNama.value.trim();
      const wa = fWa.value.trim() ? rapikanWa(fWa.value) : null;
      if (!nama) return toast('Nama tidak boleh kosong', true);
      if (fWa.value.trim() && (!wa || wa.length < 9)) return toast('Nomor WhatsApp tidak valid', true);
      simpan.disabled = true;
      try {
        await q(supabase.from('pelanggan').update({ nama, wa, email: fEmail.value.trim() || null, catatan: fCatatan.value.trim() || null, updated_at: new Date().toISOString() }).eq('id', p.id));
        await muatUlang(p.id); toast('Data pelanggan tersimpan'); gambarSemua();
      } catch (err) {
        toast(/duplicate|unique/i.test(err.message) ? 'Nomor itu sudah dipakai pelanggan lain. Gabungkan saja keduanya.' : 'Gagal: ' + err.message, true);
        simpan.disabled = false;
      }
    });

    // member & ajak
    const bagianMember = el('div', { class: 'item-form' });
    const linkAkun = p.member_token ? `${location.origin}/member/?k=${p.member_token}` : null;
    const pesanMember = () => {
      const baris = [`Halo ${p.nama}! Makasih sudah ${p.pesanan >= 2 ? `langganan ${p.pesanan}× ` : 'belanja '}di IXVII.CO 🙏`,
        `Sekarang kamu sudah jadi *member IXVII.CO*.${diskonMemberJalan ? ` Belanja pakai nomor ini otomatis dapat diskon member ${Number(prog.diskon_pct)}%.` : ''} Riwayat pembelian & status garansimu ada di link akun ini:`,
        linkAkun, ''];
      if (p.kode_ajak && ajak?.aktif !== false) {
        baris.push(`Kode ajak kamu: *${p.kode_ajak}*`,
          ajak ? `Bagikan ke teman: mereka dapat ${teksPotongan(ajak.teman_jenis, ajak.teman_nilai, ajak.teman_maks)} di belanja pertamanya, kamu dapat kupon ${teksPotongan(ajak.hadiah_jenis, ajak.hadiah_nilai, ajak.hadiah_maks)} tiap teman yang belanja pakai kodemu 🎁`
            : 'Bagikan ke teman, nanti ada hadiah tiap teman yang belanja pakai kodemu 🎁', '');
      }
      baris.push('Link akun ini khusus kamu, jangan dibagikan ya.');
      return baris.join('\n');
    };
    if (p.member_id) {
      bagianMember.append(el('div', { class: 'row', style: 'justify-content:space-between' },
        el('div', {}, el('b', {}, 'Member'), p.member_aktif ? null : el('span', { class: 'tag merah' }, 'nonaktif'),
          p.kode_ajak ? el('div', { class: 'muted' }, 'kode ajak ', el('b', { class: 'kode-kupon' }, p.kode_ajak)) : null),
        el('div', { class: 'row' },
          p.wa && linkAkun ? el('a', { class: 'btn kecil wa', href: tautanWa(p.wa, pesanMember()), target: '_blank', rel: 'noopener' }, 'Kirim link akun + kode ajak') : null,
          linkAkun ? el('button', { type: 'button', class: 'sec kecil', onclick: () => salin(linkAkun, 'Link akun disalin') }, 'Salin link akun') : null)));
    } else if (p.wa) {
      const jadikan = el('button', { type: 'button', class: 'kecil' }, 'Jadikan member');
      jadikan.addEventListener('click', async () => {
        jadikan.disabled = true;
        try {
          const m = await q(supabase.from('members').insert({ name: p.nama.slice(0, 60).padEnd(2, '.'), wa: p.wa, sumber: 'admin' }).select('id').single());
          const n = await q(supabase.rpc('tautkan_pesanan_member', { p_member: m.id })).catch(() => 0);
          await muatUlang(p.id);
          toast(`${p.nama} jadi member${n ? ` · ${n} pesanan masuk riwayatnya` : ''}. Kirim link akunnya sekarang.`);
          gambarSemua();
        } catch (err) { toast(/duplicate|unique/i.test(err.message) ? 'Nomor ini sudah terdaftar sebagai member' : 'Gagal: ' + err.message, true); jadikan.disabled = false; }
      });
      bagianMember.append(el('div', { class: 'row', style: 'justify-content:space-between' },
        el('div', {}, el('b', {}, 'Belum member'),
          el('div', { class: 'muted' }, p.pesanan >= 2 ? `Sudah ${p.pesanan}× beli: cocok diajak jadi member. Setelah jadi member, dia dapat kode ajak untuk mengajak teman.` : 'Jadikan member supaya riwayatnya rapi & dapat kode ajak untuk mengajak teman.')),
        jadikan));
    } else {
      bagianMember.append(el('p', { class: 'muted', style: 'margin:0' }, 'Isi nomor WhatsApp dulu supaya bisa dijadikan member.'));
    }

    // riwayat pesanan + pindah / pisahkan
    const pilihan = semua.filter((x) => x.id !== p.id).sort((a, b) => a.nama.localeCompare(b.nama, 'id'));
    const idList = `pl-tujuan-${p.id}`;
    const riwayat = orders.map((o) => {
      const st = STATUS[o.status] ?? { label: o.status, kelas: '' };
      const slot = el('div');
      const pindah = el('button', { type: 'button', class: 'tautan' }, 'Pindahkan');
      pindah.addEventListener('click', () => {
        const tujuan = el('input', { type: 'text', list: idList, placeholder: 'Ketik nama pelanggan tujuan…' });
        const ok = el('button', { type: 'button', class: 'kecil' }, 'Pindah');
        const pisah = el('button', { type: 'button', class: 'sec kecil' }, 'Jadikan pelanggan sendiri');
        const jalan = async (target, tombol) => {
          tombol.disabled = true;
          try {
            const baru = await q(supabase.rpc('pindah_pesanan_pelanggan', { p_order: o.id, p_pelanggan: target }));
            await Promise.all([muatUlang(p.id), muatUlang(baru)]);
            toast(`${o.code} dipindah`); gambarSemua();
          } catch (err) { toast('Gagal: ' + err.message, true); tombol.disabled = false; }
        };
        ok.addEventListener('click', () => {
          const t = pilihan.find((x) => `${x.nama}${x.wa ? ' · +' + x.wa : ''}` === tujuan.value);
          if (!t) return toast('Pilih pelanggan dari daftar saran', true);
          jalan(t.id, ok);
        });
        pisah.addEventListener('click', () => jalan(null, pisah));
        slot.replaceChildren(el('div', { class: 'row', style: 'margin-top:6px' }, tujuan, ok, pisah));
      });
      return el('li', { class: 'riwayat-pesanan' },
        el('div', { class: 'row', style: 'justify-content:space-between' },
          el('span', {}, el('b', { class: 'kode' }, o.code), ' ', el('span', { class: 'tag ' + st.kelas }, st.label), ' ', el('span', { class: 'muted' }, waktu(o.created_at))),
          el('b', {}, rp(o.total))),
        el('div', { class: 'muted' }, (o.order_items || []).map((i) => `${i.app_name} · ${i.variant_label}`).join(', ') || '–',
          o.ends_on ? ` · s/d ${tgl(o.ends_on)}` : ''),
        o.customer_name !== p.nama || (o.customer_wa && rapikanWa(o.customer_wa) !== p.wa) ? el('div', { class: 'muted' }, `tercatat sebagai "${o.customer_name}"${o.customer_wa ? ' · ' + o.customer_wa : ''}`) : null,
        orders.length > 1 ? pindah : null, slot);
    });

    const hapus = p.pesanan_semua === 0 ? el('button', { type: 'button', class: 'sec kecil', onclick: async (e) => {
      if (!confirm(`Hapus pelanggan "${p.nama}"? Tidak ada pesanan di dalamnya.`)) return;
      e.currentTarget.disabled = true;
      try { await q(supabase.from('pelanggan').delete().eq('id', p.id)); semua.splice(semua.indexOf(p), 1); toast('Pelanggan dihapus'); gambarSemua(); }
      catch (err) { toast('Gagal: ' + err.message, true); }
    } }, 'Hapus pelanggan kosong') : null;

    wadah.replaceChildren(el('div', { class: 'detail-pelanggan' },
      el('datalist', { id: idList }, pilihan.map((x) => el('option', { value: `${x.nama}${x.wa ? ' · +' + x.wa : ''}` }))),
      el('div', { class: 'grid2' }, isian('Nama', fNama), isian('No. WhatsApp', fWa), isian('Email', fEmail), isian('Catatan', fCatatan)),
      el('div', { class: 'row', style: 'margin:6px 0 12px' }, simpan, hapus),
      bagianMember,
      el('h3', { class: 'judul-kecil' }, 'Langganan'),
      langganan.length ? el('ul', { class: 'isi-pesanan' }, langganan.map(([app, l]) => {
        const s = Math.round((Date.parse((l.ends_earliest || l.ends_on) + 'T00:00:00Z') - Date.parse(hari + 'T00:00:00Z')) / 864e5);
        return el('li', {}, el('span', {}, el('b', {}, app), ` · ${l.paket}`),
          el('span', { class: 'tag ' + (s < 0 ? '' : s <= 3 ? 'merah' : 'hijau') }, s < 0 ? `berakhir ${tgl(l.ends_on)}` : `aktif s/d ${tgl(l.ends_on)}`));
      })) : el('p', { class: 'muted' }, 'Belum ada masa langganan tercatat (status Aktif / Selesai).'),
      el('h3', { class: 'judul-kecil' }, `Riwayat pesanan (${orders.length})`),
      el('ul', { class: 'daftar-riwayat' }, riwayat)));
  }

  function gambarSemua() { gambarRingkas(); gambarSaran(); gambarDaftar(); }

  const susun = el('button', { type: 'button', class: 'sec kecil', title: 'Sambungkan pesanan yang belum punya pelanggan (biasanya sudah otomatis)' }, 'Susun ulang dari pesanan');
  susun.addEventListener('click', async () => {
    susun.disabled = true;
    try { const n = await q(supabase.rpc('susun_pelanggan')); toast(n ? `${n} pesanan disambungkan` : 'Semua pesanan sudah tersambung'); halamanPelanggan(supabase, halaman); }
    catch (err) { toast('Gagal: ' + err.message, true); susun.disabled = false; }
  });

  halaman.replaceChildren(ringkas, saran, el('section', { class: 'card' },
    el('div', { class: 'row', style: 'justify-content:space-between' }, el('h2', {}, 'Pelanggan'), susun),
    el('p', { class: 'sub' }, 'Setiap pesanan otomatis masuk ke pelanggannya (dari nomor WhatsApp, atau nama kalau tanpa nomor). Centang beberapa pelanggan untuk digabung jadi satu orang.'),
    tab, el('div', { class: 'row', style: 'margin-top:10px' }, kotakCari, pilihUrut), barGabung, info, daftar));
  gambarSemua();
}
