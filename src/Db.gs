// ===== BLOK: DB =====
let SS_ = null;
function ss_() {
  if (!SS_) { SS_ = SpreadsheetApp.openById(ID_SPREADSHEET); samakanZona_(SS_); }
  return SS_;
}

function samakanZona_(ss) {
  const cache = CacheService.getScriptCache();
  if (cache.get('ZONA_OK')) return;
  const zona = Session.getScriptTimeZone();
  if (ss.getSpreadsheetTimeZone() !== zona) ss.setSpreadsheetTimeZone(zona);
  cache.put('ZONA_OK', '1', 21600);
}

function sheetDari_(cfg) {
  const sh = ss_().getSheetByName(cfg.nama);
  if (!sh) throw new Error('Sheet ' + cfg.nama + ' belum ada. Pemilik perlu menjalankan setupDatabase.');
  return sh;
}

function teksTanggal_(d) {
  const n = x => (x < 10 ? '0' : '') + x;
  return d.getFullYear() + '-' + n(d.getMonth() + 1) + '-' + n(d.getDate()) + ' ' +
    n(d.getHours()) + ':' + n(d.getMinutes()) + ':' + n(d.getSeconds());
}

function bersihSel_(v) {
  if (v instanceof Date) return teksTanggal_(v);
  return (typeof v === 'string' && /^'[=+\-@\t\r]/.test(v)) ? v.slice(1) : v;
}

function amanSel_(v) {
  return (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) ? "'" + v : v;
}

const CACHE_DETIK_ = 1500, POTONG_ = 50000, MAKS_POTONG_ = 40;

function cacheAmbil_(kunci) {
  const cache = CacheService.getScriptCache();
  const m = cache.get(kunci);
  if (!m) return null;
  const meta = JSON.parse(m);
  const nama = [];
  for (let i = 0; i < meta.n; i++) nama.push(kunci + '_' + meta.s + '_' + i);
  const isi = cache.getAll(nama);
  if (nama.some(k => isi[k] === undefined)) return null;
  return JSON.parse(nama.map(k => isi[k]).join(''));
}

function versiCache_(kunci) { return CacheService.getScriptCache().get('VER_' + kunci) || '0'; }

function cacheSimpan_(kunci, data, versiAwal) {
  const j = JSON.stringify(data);
  const n = Math.ceil(j.length / POTONG_) || 1;
  if (n > MAKS_POTONG_) return false;
  const cap = Utilities.getUuid().slice(0, 8);
  const potong = {};
  for (let i = 0; i < n; i++) potong[kunci + '_' + cap + '_' + i] = j.slice(i * POTONG_, (i + 1) * POTONG_);
  const cache = CacheService.getScriptCache();
  cache.putAll(potong, CACHE_DETIK_ + 120);
  if (versiCache_(kunci) !== versiAwal) return false;
  const metaLama = cache.get(kunci);
  cache.put(kunci, JSON.stringify({ s: cap, n: n }), CACHE_DETIK_);
  buangPotong_(cache, kunci, metaLama);
  return true;
}

function buangPotong_(cache, kunci, metaJson) {
  if (!metaJson) return;
  try {
    const m = JSON.parse(metaJson), nama = [];
    for (let i = 0; i < m.n; i++) nama.push(kunci + '_' + m.s + '_' + i);
    cache.removeAll(nama);
  } catch (e) { /* abaikan */ }
}

function bacaPaket_(cfg, paksaBaca) {
  const kunci = 'TBL_' + cfg.nama;
  if (!paksaBaca) { const c = cacheAmbil_(kunci); if (c && Array.isArray(c.h) && Array.isArray(c.r)) return c; }
  const versi = versiCache_(kunci);
  const data = sheetDari_(cfg).getDataRange().getValues();
  const h = data.shift().map(String);
  const r = data.filter(b => b.some(v => v !== '')).map(b => b.map(bersihSel_));
  const p = { h: h, r: r };
  cacheSimpan_(kunci, p, versi);
  return p;
}

function paketKeObjek_(p, baris) {
  return (baris || p.r).map(b => { const o = {}; p.h.forEach((k, i) => { if (k) o[k] = b[i]; }); return o; });
}

function bacaTabel_(cfg, pakaiCache) { return paketKeObjek_(bacaPaket_(cfg, !pakaiCache)); }
function bacaTerbaru_(cfg, n) { const p = bacaPaket_(cfg, false); return paketKeObjek_(p, p.r.slice(-n).reverse()); }

function halaman_(cfg, opsi) {
  opsi = opsi || {};
  const versi = versiCache_('TBL_' + cfg.nama);
  const p = bacaPaket_(cfg, false);
  const q = String(opsi.q || '').trim().toLowerCase().slice(0, 100);
  const mulai = Math.max(0, Math.floor(Number(opsi.mulai) || 0));
  const jumlah = Math.min(200, Math.max(1, Math.floor(Number(opsi.jumlah) || 50)));
  if (!Array.isArray(opsi.kolom) || !opsi.kolom.length) throw new Error('halaman_: opsi.kolom wajib diisi.');
  const kolom = opsi.kolom.filter(k => k !== 'Password');
  const idx = kolom.map(k => p.h.indexOf(k));
  const cocok = [];
  for (let i = p.r.length - 1; i >= 0; i--) {
    const b = p.r[i];
    if (q && (idx.map(j => j < 0 ? '' : b[j]).join('\u0001') + (opsi.teksCari ? '\u0001' + opsi.teksCari(b, p.h) : '')).toLowerCase().indexOf(q) === -1) continue;
    if (opsi.saring && !opsi.saring(paketKeObjek_(p, [b])[0])) continue;
    cocok.push(b);
  }
  return { kolom: kolom, baris: cocok.slice(mulai, mulai + jumlah).map(b => idx.map(i => i < 0 ? '' : b[i])),
    total: cocok.length, mulai: mulai, lagi: mulai + jumlah < cocok.length, versi: versi };
}

function petaNama_(cfg, kolomNama) {
  const p = bacaPaket_(cfg, false), iId = p.h.indexOf('ID'), iNama = p.h.indexOf(kolomNama), m = {};
  p.r.forEach(r => { m[r[iId]] = r[iNama]; });
  return m;
}

function rekap_(cfg, nama, hitung) {
  const cache = CacheService.getScriptCache();
  const kunci = 'RKP_' + cfg.nama + '_' + nama;
  const versi = versiCache_('TBL_' + cfg.nama);
  const c = cache.get(kunci);
  if (c) { const o = JSON.parse(c); if (o.v === versi) return o.d; }
  const d = hitung(paketKeObjek_(bacaPaket_(cfg, false)));
  cache.put(kunci, JSON.stringify({ v: versi, d: d }), 21600);
  return d;
}

function hapusCache_(cfg) {
  const cache = CacheService.getScriptCache();
  cache.put('VER_TBL_' + cfg.nama, Utilities.getUuid(), 21600);
  const meta = cache.get('TBL_' + cfg.nama);
  cache.remove('TBL_' + cfg.nama);
  buangPotong_(cache, 'TBL_' + cfg.nama, meta);
}

function versiTabel_(namaTabel) {
  const izin = Object.keys(SHEETS).map(k => SHEETS[k].nama).filter(n => n !== SHEETS.PENGGUNA.nama);
  const minta = (Array.isArray(namaTabel) ? namaTabel : []).map(String).filter(n => izin.indexOf(n) !== -1).slice(0, 10);
  const isi = CacheService.getScriptCache().getAll(minta.map(n => 'VER_TBL_' + n));
  const v = {};
  minta.forEach(n => { v[n] = isi['VER_TBL_' + n] || '0'; });
  return v;
}

function hapusCacheSemua_() { Object.keys(SHEETS).forEach(k => hapusCache_(SHEETS[k])); }

function perbaruiCache_(cfg, ubah) {
  const kunci = 'TBL_' + cfg.nama;
  const c = cacheAmbil_(kunci);
  const p = c && Array.isArray(c.h) && Array.isArray(c.r) ? c : null;
  hapusCache_(cfg);
  if (!p || ubah(p) === false) return;
  cacheSimpan_(kunci, p, versiCache_(kunci));
}

function saatSheetDiedit(e) {
  if (!e || !e.range || typeof e.range.getSheet !== 'function') return;
  const nama = e.range.getSheet().getName();
  const k = Object.keys(SHEETS).find(x => SHEETS[x].nama === nama);
  if (k) hapusCache_(SHEETS[k]);
}

function saatSheetBerubah(e) {
  if (!e || !e.changeType || !e.triggerUid) return;
  if (!ScriptApp.getProjectTriggers().some(t => t.getUniqueId() === String(e.triggerUid))) return;
  hapusCacheSemua_();
}

function panaskanCache(e) {
  if (!e || !e.triggerUid) return;
  if (!ScriptApp.getProjectTriggers().some(t => t.getUniqueId() === String(e.triggerUid))) return;
  try { batasiLaju_('panaskan', 3, 300); } catch (err) { return; }
  Object.keys(SHEETS).forEach(k => { try { bacaPaket_(SHEETS[k], true); } catch (err) { /* sheet belum ada */ } });
}

let KUNCI_DALAM_ = 0;
function denganKunci_(fn) {
  if (KUNCI_DALAM_ > 0) return fn();
  const kunci = LockService.getScriptLock();
  if (!kunci.tryLock(10000)) throw new Error('Server sedang sibuk. Coba lagi sebentar lagi.');
  KUNCI_DALAM_++;
  try { return fn(); } finally { KUNCI_DALAM_--; kunci.releaseLock(); }
}

function buatId_(prefix, sheet) {
  const last = sheet.getLastRow();
  const pola = new RegExp('^' + prefix + '-(\\d+)$');
  let maks = 0;
  if (last > 1) {
    const dari = Math.max(2, last - 49);
    sheet.getRange(dari, 1, last - dari + 1, 1).getValues().forEach(r => {
      const m = String(r[0]).match(pola);
      if (m) maks = Math.max(maks, Number(m[1]));
    });
  }
  const props = PropertiesService.getScriptProperties();
  const berikut = Math.max(maks, Number(props.getProperty('ID_' + prefix) || 0)) + 1;
  props.setProperty('ID_' + prefix, String(berikut));
  return prefix + '-' + String(berikut).padStart(3, '0');
}

function barisDariId_(sh, id) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const sel = sh.getRange(2, 1, last - 1, 1).createTextFinder(String(id)).matchEntireCell(true).findNext();
  return sel ? sel.getRow() : 0;
}

function tambahBaris_(cfg, data) {
  return denganKunci_(() => {
    const sh = sheetDari_(cfg);
    const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(String);
    const isi = Object.assign({}, data, { ID: buatId_(cfg.prefix, sh), Dibuat: new Date() });
    sh.appendRow(head.map(h => amanSel_(isi[h] === undefined ? '' : isi[h])));
    const bersih = head.map(h => bersihSel_(isi[h] === undefined ? '' : isi[h]));
    perbaruiCache_(cfg, p => {
      if (p.h.join('|') !== head.join('|')) return false;
      p.r.push(bersih);
    });
    return tanpaRahasia_(paketKeObjek_({ h: head }, [bersih])[0]);
  });
}

function tanpaRahasia_(o) { delete o.Password; return o; }

function ubahBaris_(cfg, id, perubahan) {
  return denganKunci_(() => {
    const sh = sheetDari_(cfg);
    const lastCol = sh.getLastColumn();
    const head = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(String);
    const n = barisDariId_(sh, id);
    if (!n) throw new Error('Data tidak ditemukan. Muat ulang halaman.');
    const lama = sh.getRange(n, 1, 1, lastCol).getValues()[0];
    const baris = lama.map((v, c) => {
      const h = head[c];
      const diubah = h !== 'ID' && h !== 'Dibuat' && Object.prototype.hasOwnProperty.call(perubahan, h);
      return amanSel_(diubah ? perubahan[h] : v);
    });
    sh.getRange(n, 1, 1, lastCol).setValues([baris]);
    const bersih = baris.map(bersihSel_);
    perbaruiCache_(cfg, p => {
      const iId = p.h.indexOf('ID');
      const i = p.r.findIndex(r => String(r[iId]) === String(id));
      if (i < 0 || p.h.join('|') !== head.join('|')) return false;
      p.r[i] = bersih;
    });
    return tanpaRahasia_(paketKeObjek_({ h: head }, [bersih])[0]);
  });
}

function hapusBaris_(cfg, id) {
  return denganKunci_(() => {
    const sh = sheetDari_(cfg);
    const n = barisDariId_(sh, id);
    if (n) sh.deleteRow(n);
    perbaruiCache_(cfg, p => {
      const iId = p.h.indexOf('ID');
      const i = p.r.findIndex(r => String(r[iId]) === String(id));
      if (i < 0) return false;
      p.r.splice(i, 1);
    });
    return true;
  });
}

function hariIni_() { return Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd'); }
// ===== AKHIR BLOK: DB =====

// ===== BLOK: HELPER_KAS =====
function periodeMingguDariTanggal_(tglStr) {
  const s = normTanggal_(tglStr || hariIni_());
  const hari = Math.max(1, Number(s.slice(8, 10)) || 1);
  const minggu = Math.min(5, Math.ceil(hari / 7));
  return s.slice(0, 7) + '-M' + minggu;
}

function bacaPengaturan_() {
  const props = PropertiesService.getScriptProperties();
  const hari = hariIni_();
  return {
    saldoAwal: Number(props.getProperty('SALDO_AWAL') || 0),
    kewajibanIuran: Number(props.getProperty('KEWAJIBAN_IURAN') || 5000),
    batasSaldoMin: Number(props.getProperty('BATAS_SALDO_MIN') || 50000),
    nominalIuranTambahan: Number(props.getProperty('IURAN_TAMBAHAN') || 10000),
    bulanMulaiKas: String(props.getProperty('BULAN_MULAI_KAS') || '').trim(),
    namaKelas: String(props.getProperty('NAMA_KELAS') || '').trim(),
    waliKelas: String(props.getProperty('WALI_KELAS') || '').trim(),
    bulanAktif: hari.slice(0, 7),
    periodeAktif: periodeMingguDariTanggal_(hari)
  };
}

function kewajibanUntukPeriode_(periode, pengaturan) {
  const p = normPeriode_(periode);
  const cfg = pengaturan || bacaPengaturan_();
  return /-TAMBAHAN$/i.test(p) ? cfg.nominalIuranTambahan : cfg.kewajibanIuran;
}

function catatAudit_(sesi, aksi, namaSheet, idData, rincian) {
  try {
    tambahBaris_(SHEETS.AUDIT_LOG, {
      Waktu: teksTanggal_(new Date()),
      ID_Pengguna: sesi ? String(sesi.id || '-') : 'SISTEM',
      NamaPengguna: sesi ? String(sesi.nama || '-') : 'Sistem',
      Peran: sesi ? String(sesi.role || '-') : 'Sistem',
      Aksi: String(aksi || 'UBAH'),
      Sheet: String(namaSheet || ''),
      ID_Data: String(idData || ''),
      Rincian: String(rincian || '').slice(0, 1800)
    });
  } catch (e) { /* audit tidak memblokir operasi utama */ }
}

function normPeriode_(v) {
  const s = String(bersihSel_(v) || '').trim().toUpperCase();
  if (/^\d{4}-(0[1-9]|1[0-2])-M[1-5]$/.test(s)) return s;
  if (/^\d{4}-(0[1-9]|1[0-2])-TAMBAHAN$/.test(s)) return s;
  return /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : s;
}

function normTanggal_(v) {
  const s = String(bersihSel_(v) || '').trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : s;
}

function hitungUlangSaldo_() {
  return denganKunci_(() => {
    const sh = sheetDari_(SHEETS.TRANSAKSI);
    const lastRow = sh.getLastRow();
    const cfgPengaturan = bacaPengaturan_();
    let saldo = cfgPengaturan.saldoAwal;
    if (lastRow < 2) { hapusCache_(SHEETS.TRANSAKSI); return saldo; }
    const lastCol = sh.getLastColumn();
    const data = sh.getRange(1, 1, lastRow, lastCol).getValues();
    const head = data[0].map(String);
    const iId = head.indexOf('ID'), iDibuat = head.indexOf('Dibuat'), iTgl = head.indexOf('Tanggal');
    const iJenis = head.indexOf('Jenis'), iNom = head.indexOf('Nominal'), iSaldo = head.indexOf('SaldoSetelah');
    if (iSaldo < 0) return saldo;
    const indeks = [];
    for (let i = 1; i < data.length; i++) {
      const r = data[i];
      if (!r.some(v => v !== '')) continue;
      const tgl = normTanggal_(r[iTgl]);
      const dbt = String(bersihSel_(r[iDibuat]));
      indeks.push({ rowIdx: i, kunci: tgl + '|' + dbt + '|' + String(r[iId]) });
    }
    indeks.sort((a, b) => a.kunci < b.kunci ? -1 : (a.kunci > b.kunci ? 1 : 0));
    const nilaiSaldo = data.slice(1).map(r => [r[iSaldo]]);
    let berubah = false;
    indeks.forEach(item => {
      const r = data[item.rowIdx];
      const nom = Number(r[iNom]) || 0;
      saldo += String(r[iJenis]) === 'Pemasukan' ? nom : -nom;
      if (Number(r[iSaldo]) !== saldo) {
        nilaiSaldo[item.rowIdx - 1] = [saldo];
        berubah = true;
      }
    });
    if (berubah) sh.getRange(2, iSaldo + 1, nilaiSaldo.length, 1).setValues(nilaiSaldo);
    hapusCache_(SHEETS.TRANSAKSI);
    return saldo;
  });
}

function hitungUlangStatusIuran_(idSiswa, periode) {
  return denganKunci_(() => {
    const sh = sheetDari_(SHEETS.IURAN);
    const lastRow = sh.getLastRow();
    const pengaturan = bacaPengaturan_();
    const perTarget = periode ? normPeriode_(periode) : '';
    if (lastRow < 2) { hapusCache_(SHEETS.IURAN); return 'Belum Bayar'; }
    const lastCol = sh.getLastColumn();
    const data = sh.getRange(1, 1, lastRow, lastCol).getValues();
    const head = data[0].map(String);
    const iSis = head.indexOf('ID_Siswa'), iPer = head.indexOf('Periode'), iNom = head.indexOf('Nominal'), iSt = head.indexOf('StatusBayar');
    if (iSt < 0) return 'Belum Bayar';
    const kelompok = {};
    for (let i = 1; i < data.length; i++) {
      const r = data[i];
      if (!r.some(v => v !== '')) continue;
      const s = String(r[iSis]), p = normPeriode_(r[iPer]);
      if (idSiswa && s !== String(idSiswa)) continue;
      if (perTarget && p !== perTarget) continue;
      const k = s + '|' + p;
      if (!kelompok[k]) kelompok[k] = { periode: p, total: 0, baris: [] };
      kelompok[k].total += Number(r[iNom]) || 0;
      kelompok[k].baris.push(i);
    }
    const kolomStatus = data.slice(1).map(r => [r[iSt]]);
    let berubah = false;
    let statusHasil = 'Belum Bayar';
    Object.keys(kelompok).forEach(k => {
      const wajib = kewajibanUntukPeriode_(kelompok[k].periode, pengaturan);
      const st = kelompok[k].total >= wajib ? 'Lunas' : 'Cicil';
      statusHasil = st;
      kelompok[k].baris.forEach(idx => {
        if (String(data[idx][iSt]) !== st) {
          kolomStatus[idx - 1] = [st];
          berubah = true;
        }
      });
    });
    if (berubah) sh.getRange(2, iSt + 1, kolomStatus.length, 1).setValues(kolomStatus);
    hapusCache_(SHEETS.IURAN);
    return statusHasil;
  });
}

function cariKategoriIuran_() {
  const semua = bacaTabel_(SHEETS.KATEGORI, true);
  let kat = semua.find(k => String(k.NamaKategori).toLowerCase() === NAMA_KATEGORI_IURAN.toLowerCase());
  if (!kat) {
    kat = tambahBaris_(SHEETS.KATEGORI, { NamaKategori: NAMA_KATEGORI_IURAN, Jenis: 'Pemasukan',
      Keterangan: 'Kategori otomatis untuk pencatatan pembayaran iuran kas siswa', Status: 'Aktif' });
  }
  return kat;
}
// ===== AKHIR BLOK: HELPER_KAS =====
