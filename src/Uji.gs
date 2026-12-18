// ===== BLOK: UJI SISTEM =====
function ujiSistem() { cekPemilik_(); ujiSistem_(); }

function ujiSistem_() {
  const t = alatUji_(), mulai = Date.now();
  SEDANG_UJI_ = true;
  try {
    ujiTampilan_(t);
    ujiAkun_(t);
    ujiKategori_(t);
    ujiSiswa_(t);
    ujiIuranDanTransaksi_(t);
    ujiAuditDanLaporan_(t);
    ujiTelegram_(t);
    ujiUnik_(t);
  } catch (e) {
    t.catat(false, 'Uji berhenti di tengah jalan', e && e.message);
  } finally {
    SEDANG_UJI_ = false;
    t.bersihkan();
  }
  const gagal = t.hasil.filter(h => !h.ok).length;
  Logger.log('UJI SISTEM — ' + (t.hasil.length - gagal) + '/' + t.hasil.length + ' LULUS' + (gagal ? ', ' + gagal + ' GAGAL' : '')
    + ' (' + Math.round((Date.now() - mulai) / 1000) + ' detik)');
  t.hasil.forEach(h => Logger.log('UJI ' + (h.ok ? '✅ ' : '❌ ') + h.nama + (h.ok ? '' : ' — ' + h.ket)));
  return { lulus: t.hasil.length - gagal, total: t.hasil.length, detik: Math.round((Date.now() - mulai) / 1000), hasil: t.hasil, bagian: t.daftarBagian };
}

function jalankanUjiLink_(kode) {
  const hash = typeof UJI_KODE_HASH_ === 'string' ? UJI_KODE_HASH_ : '';
  if (!hash || typeof kode !== 'string' || kode.length < 32 || kode.length > 64 || hashUji_(kode) !== hash) return null;
  const keluaran = o => ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
  const cache = CacheService.getScriptCache();
  if (cache.get('ujiBerjalan')) return keluaran({ uji: true, sibuk: true });
  cache.put('ujiBerjalan', '1', 400);
  try {
    const r = ujiSistem_();
    return keluaran({ uji: true, lulus: r.lulus, total: r.total, detik: r.detik,
      hasil: r.hasil.map(h => ({ ok: h.ok, nama: h.nama, ket: h.ok ? '' : h.ket })), bagian: r.bagian });
  } finally {
    cache.remove('ujiBerjalan');
  }
}

function hashUji_(teks) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, teks, Utilities.Charset.UTF_8)
    .map(b => ('0' + (b & 255).toString(16)).slice(-2)).join('');
}

function alatUji_() {
  const t = { hasil: [], baris: [], token: [], akunId: [], admin: '', guru: '', bendahara: '', siswa: '', siswaAkunId: '', daftarBagian: [] };
  t.bagian = (nama, ket) => { t.daftarBagian.push({ nama: nama, ket: ket }); };
  t.catat = (ok, nama, ket) => { t.hasil.push({ ok: !!ok, nama: nama, ket: String(ket || '').slice(0, 160) }); return !!ok; };
  t.berhasil = (nama, res) => { const ok = !!(res && res.ok); t.catat(ok, nama, 'ditolak: ' + (res && res.pesan)); return ok ? res.data : null; };
  t.ditolak = (nama, res, pola) => t.catat(!!res && !res.ok && (!pola || pola.test(String(res.pesan))), nama,
    res && res.ok ? 'malah berhasil (seharusnya ditolak)' : 'pesannya: ' + (res && res.pesan));
  t.cek = (nama, fn) => { try { const v = fn(); return t.catat(v === true, nama, 'hasil: ' + JSON.stringify(v)); } catch (e) { return t.catat(false, nama, e.message); } };
  t.ingat = (cfg, data) => { if (data && data.ID) t.baris.push({ cfg: cfg, id: String(data.ID) }); return data; };
  t.akun = (role, status) => {
    const pw = buatPasswordAcak_(), nama = 'uji' + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    const u = tambahBaris_(SHEETS.PENGGUNA, { Username: nama, Password: hashPassword_(pw), NamaLengkap: 'UJI ' + role, Role: role, Status: status || 'Aktif' });
    t.akunId.push(String(u.ID));
    return { id: String(u.ID), username: nama, password: pw };
  };
  t.masuk = akun => { const r = login(akun.username, akun.password); if (r && r.ok) t.token.push(r.data.token); return r; };
  t.bersihkan = () => {
    t.token.forEach(k => { try { keluar(k); } catch (e) { /* abaikan */ } });
    t.baris.slice().reverse().forEach(b => {
      try { hapusBaris_(b.cfg, b.id); } catch (e) { t.catat(false, 'Membersihkan data uji ' + b.id, e.message); }
    });
    // Bersihkan jejak AuditLog milik akun uji agar data asli tetap bersih
    try {
      const shLog = ss_().getSheetByName(SHEETS.AUDIT_LOG.nama);
      if (shLog && shLog.getLastRow() > 1 && t.akunId.length) {
        const vals = shLog.getRange(2, 1, shLog.getLastRow() - 1, shLog.getLastColumn()).getValues();
        const head = shLog.getRange(1, 1, 1, shLog.getLastColumn()).getValues()[0].map(String);
        const iUser = head.indexOf('ID_Pengguna');
        if (iUser >= 0) {
          for (let i = vals.length - 1; i >= 0; i--) {
            if (t.akunId.indexOf(String(vals[i][iUser])) !== -1) shLog.deleteRow(i + 2);
          }
          hapusCache_(SHEETS.AUDIT_LOG);
        }
      }
    } catch (e) { /* abaikan */ }
    t.akunId.forEach(id => { try { hapusBaris_(SHEETS.PENGGUNA, id); } catch (e) { t.catat(false, 'Membersihkan akun uji ' + id, e.message); } });
    try { hitungUlangSaldo_(); } catch (e) { /* abaikan */ }
  };
  return t;
}

function ujiTampilan_(t) {
  t.bagian('Tampilan', 'halaman terbuka tanpa error, gaya (CSS) & skrip terpasang, tidak ada salah ketik JavaScript, tombol terhubung ke fungsi server yang ada');
  let html = '';
  if (!t.cek('Tampilan: halaman bisa dirakit tanpa error', () => {
    html = HtmlService.createTemplateFromFile('Index').evaluate().getContent(); return html.length > 200;
  })) return;
  const skrip = [], cuplik = s => String(s).replace(/\s+/g, ' ').trim().slice(0, 70);
  const tanpaBlok = html.replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi, (m, attr, isi) => {
      if (!/\bsrc\s*=/i.test(attr) && !/\btype\s*=\s*["']?(?!text\/javascript)/i.test(attr)) skrip.push(isi);
      return ' ';
    })
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ');
  const teks = tanpaBlok.replace(/<(textarea|pre|code)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]*>/g, ' ');
  const js = skrip.join('\n;\n');
  const periksa = (nama, salah) => t.catat(!salah, nama, salah || '');

  const css = /[^\s{}]{1,40}\s*\{[^{}]*?[\w-]+\s*:[^{};]+;[^{}]*\}/.exec(teks);
  periksa('Tampilan: CSS tidak tampil sebagai teks (semua di dalam <style>)', css && 'teks mirip CSS di halaman: ' + cuplik(css[0]));
  const jsMentah = /\b(function\s+[\w$]+\s*\(|const\s+[\w$]+\s*=|let\s+[\w$]+\s*=|document\.\w+\(|=>\s*\{)/.exec(teks);
  periksa('Tampilan: JavaScript tidak tampil sebagai teks (semua di dalam <script>)', jsMentah && 'teks mirip kode di halaman: ' + cuplik(teks.slice(jsMentah.index, jsMentah.index + 70)));
  periksa('Tampilan: tidak ada tag template (<? ?>) yang tersisa', html.indexOf('<?') !== -1 && 'sisa tag: ' + cuplik(html.slice(html.indexOf('<?'), html.indexOf('<?') + 60)));

  const salahKetik = [];
  skrip.forEach((isi, i) => { try { new Function(isi); } catch (e) { salahKetik.push('skrip ke-' + (i + 1) + ': ' + e.message); } });
  periksa('Tampilan: kode JavaScript tanpa salah ketik (' + skrip.length + ' skrip)', salahKetik.join('; '));

  const fungsi = new Set(), ambil = (re) => { let m; while ((m = re.exec(js))) fungsi.add(m[1]); };
  ambil(/\b(?:panggil|panggilForm|panggilDiam|buatDaftar)\(\s*['"]([\w$]+)['"]/g);
  ambil(/google\.script\.run\s*\.\s*(?!with)([\w$]+)\s*\(/g);
  const tidakAda = [...fungsi].filter(n => /_$/.test(n) || typeof globalThis[n] !== 'function');
  periksa('Tampilan: semua fungsi server yang dipanggil halaman ada (' + fungsi.size + ' fungsi)',
    tidakAda.length && 'tidak ada / berakhiran _ (tidak bisa dipanggil dari browser): ' + tidakAda.join(', '));

  const id = new Set(); let m; const reId = /(?:\$|getElementById)\(\s*['"]([\w-]+)['"]\s*\)/g;
  while ((m = reId.exec(js))) id.add(m[1]);
  const jsLain = js.replace(reId, ' ');
  const adaId = x => new RegExp('\\bid\\s*[=:]\\s*["\'`]' + x + '["\'`]').test(html) || new RegExp('["\'`]' + x + '["\'`]').test(jsLain);
  const idHilang = [...id].filter(x => !adaId(x));
  periksa('Tampilan: elemen yang dicari JavaScript ada di halaman (' + id.size + ' elemen)', idHilang.length && 'id tidak ditemukan: ' + idHilang.slice(0, 10).join(', '));

  const bawaan = /^(alert|confirm|prompt|print|history|location|window|document|event|this|return|if|void|setTimeout)$/;
  const onHilang = [], reOn = /\son[a-z]+\s*=\s*["']\s*([A-Za-z_$][\w$]*)\s*\(/gi;
  while ((m = reOn.exec(tanpaBlok))) {
    const n = m[1];
    if (!bawaan.test(n) && !new RegExp('(function\\s+' + n + '\\b|\\b' + n + '\\s*=)').test(js)) onHilang.push(n);
  }
  periksa('Tampilan: tombol (onclick dll.) memanggil fungsi yang ada', onHilang.length && 'fungsi tidak ditemukan: ' + [...new Set(onHilang)].join(', '));
}

function ujiAkun_(t) {
  t.bagian('Login & akun', 'login 4 peran (Admin, Guru, Bendahara, Siswa), password teracak, sesi palsu & sesudah keluar ditolak, akun nonaktif ditolak');
  const admin = t.akun('Admin');
  t.ditolak('Login dengan password salah → ditolak', login(admin.username, admin.password + 'x'), /salah/);
  t.ditolak('Login dengan username tidak ada → ditolak pesan sama', login('tidakada' + admin.username, 'Salah12345'), /^Username atau password salah/);
  const r = t.masuk(admin);
  t.berhasil('Login Admin benar → masuk', r);
  t.admin = r && r.ok ? r.data.token : '';
  t.cek('Password tersimpan teracak (hash), bukan teks biasa', () => {
    const u = bacaTabel_(SHEETS.PENGGUNA, false).find(x => String(x.ID) === admin.id);
    return !!u && String(u.Password).indexOf(admin.password) === -1;
  });
  t.ditolak('Kode sesi palsu → ditolak', muatAwal('0'.repeat(64)), /Sesi berakhir/);
  t.berhasil('Membuka aplikasi setelah login (muatAwal)', muatAwal(t.admin));

  const guru = t.akun('Guru'), rg = t.masuk(guru);
  t.berhasil('Login sebagai Guru', rg);
  t.guru = rg && rg.ok ? rg.data.token : '';

  const bend = t.akun('Bendahara'), rb = t.masuk(bend);
  t.berhasil('Login sebagai Bendahara', rb);
  t.bendahara = rb && rb.ok ? rb.data.token : '';

  const sis = t.akun('Siswa'), rs = t.masuk(sis);
  t.berhasil('Login sebagai Siswa', rs);
  t.siswa = rs && rs.ok ? rs.data.token : '';
  t.siswaAkunId = sis.id;

  const non = t.akun('Admin', 'Nonaktif');
  t.ditolak('Akun nonaktif → tidak bisa masuk', login(non.username, non.password), /dinonaktifkan/);
  const r2 = t.masuk(admin);
  if (r2 && r2.ok) {
    keluar(r2.data.token);
    t.ditolak('Sesudah Keluar → sesi tidak berlaku lagi', muatAwal(r2.data.token), /Sesi berakhir/);
  }
  if (t.guru) t.ditolak('Login & akun: non-Admin buat akun bersama → ditolak', buatAkunBersamaGuruSiswa(t.guru, {}), /akses/);
}

function ujiKategori_(t) {
  t.bagian('Kategori kas', 'tambah, ubah, cari, hapus; nama kosong/kembar ditolak; non-Admin ditolak; kategori bawaan terlindungi');
  if (!t.admin) return t.catat(false, 'Kategori kas: uji dilewati', 'login Admin gagal');
  const nama = 'UJI-Kat-' + Utilities.getUuid().slice(0, 6);
  t.ditolak('Kategori kas: nama kosong → ditolak', simpanKategori(t.admin, { NamaKategori: '', Jenis: 'Pengeluaran' }), /wajib diisi/);
  t.ditolak('Kategori kas: jenis salah → ditolak', simpanKategori(t.admin, { NamaKategori: nama, Jenis: 'Lainnya' }), /tidak valid/);
  const k = t.ingat(SHEETS.KATEGORI, t.berhasil('Kategori kas: tambah data', simpanKategori(t.admin, { NamaKategori: nama, Jenis: 'Pengeluaran', Keterangan: 'UJI' })));
  if (!k) return;
  t.ditolak('Kategori kas: nama kembar → ditolak', simpanKategori(t.admin, { NamaKategori: nama.toLowerCase(), Jenis: 'Pengeluaran' }), /sudah dipakai/);
  t.berhasil('Kategori kas: ubah data', simpanKategori(t.admin, { ID: k.ID, NamaKategori: nama + ' Ubah', Jenis: 'Pengeluaran', Status: 'Aktif' }));
  if (t.bendahara) t.ditolak('Kategori kas: Bendahara menambah → ditolak', simpanKategori(t.bendahara, { NamaKategori: nama + 'B', Jenis: 'Pengeluaran' }), /akses/);
  if (t.guru) t.ditolak('Kategori kas: Guru menghapus → ditolak', hapusKategori(t.guru, k.ID), /akses/);
  t.berhasil('Kategori kas: hapus data', hapusKategori(t.admin, k.ID));
  t.berhasil('Kategori kas: hapus dua kali tetap aman', hapusKategori(t.admin, k.ID));
}

function ujiSiswa_(t) {
  t.bagian('Data siswa', 'tambah, ubah, cari, hapus; NIS kosong/kembar ditolak; teks "=" aman; hak akses per peran dijaga');
  if (!t.admin) return t.catat(false, 'Data siswa: uji dilewati', 'login Admin gagal');
  const nis = 'UJI' + Utilities.getUuid().replace(/-/g, '').slice(0, 7);
  t.ditolak('Data siswa: NIS kosong → ditolak', simpanSiswa(t.admin, { NIS: '', NamaSiswa: 'UJI Anak', Kelas: 'X-1' }), /wajib diisi/);
  const s = t.ingat(SHEETS.SISWA, t.berhasil('Data siswa: tambah data', simpanSiswa(t.admin, {
    NIS: nis, NamaSiswa: 'UJI Siswa Satu', Kelas: 'X IPA 1', NoHP: '081234567890', ID_Pengguna: t.siswaAkunId, Status: 'Aktif'
  })));
  if (!s) return;
  t.cek('Data siswa: ID otomatis (SIS-...)', () => /^SIS-\d+$/.test(String(s.ID)));
  t.ditolak('Data siswa: NIS kembar → ditolak', simpanSiswa(t.admin, { NIS: nis.toLowerCase(), NamaSiswa: 'UJI Lain', Kelas: 'X-1' }), /sudah dipakai/);
  t.berhasil('Data siswa: ubah data & teks "="', simpanSiswa(t.admin, {
    ID: s.ID, NIS: nis, NamaSiswa: '=1+1 UJI Siswa', Kelas: 'X IPA 1', NoHP: '081234567890', ID_Pengguna: t.siswaAkunId, Status: 'Aktif'
  }));
  t.cek('Data siswa: teks "=" tersimpan sebagai teks bukan rumus', () =>
    bacaTabel_(SHEETS.SISWA, false).some(x => String(x.ID) === String(s.ID) && String(x.NamaSiswa) === '=1+1 UJI Siswa'));
  t.cek('Data siswa: pencarian menemukan data', () => {
    const r = daftarSiswa(t.admin, { q: nis });
    return !!(r.ok && r.data.total === 1);
  });
  if (t.siswa) {
    t.ditolak('Data siswa: Siswa menambah → ditolak', simpanSiswa(t.siswa, { NIS: nis + 'X', NamaSiswa: 'UJI', Kelas: 'X' }), /akses/);
    t.ditolak('Data siswa: Siswa menghapus → ditolak', hapusSiswa(t.siswa, s.ID), /akses/);
  }
  t.berhasil('Data siswa: hapus data', hapusSiswa(t.admin, s.ID));
  t.berhasil('Data siswa: hapus dua kali tetap aman', hapusSiswa(t.admin, s.ID));
}

function ujiIuranDanTransaksi_(t) {
  t.bagian('Iuran & transaksi kas', 'kas mingguan & iuran tambahan saat kas kurang, sinkronisasi ke transaksi kas tanpa ganda, status otomatis Lunas/Cicil, saldo otomatis, validasi & hak akses');
  if (!t.admin || !t.bendahara) return t.catat(false, 'Iuran & transaksi kas: uji dilewati', 'login uji gagal');
  const hari = hariIni_();
  const pengaturan = bacaPengaturan_();
  const periode = pengaturan.periodeAktif;
  const periodeTambahan = pengaturan.bulanAktif + '-TAMBAHAN';
  const wajib = pengaturan.kewajibanIuran;
  const wajibTamb = pengaturan.nominalIuranTambahan;
  const nis = 'UJI' + Utilities.getUuid().replace(/-/g, '').slice(0, 7);
  const s = t.ingat(SHEETS.SISWA, t.berhasil('Iuran & transaksi kas: siapkan siswa uji', simpanSiswa(t.admin, {
    NIS: nis, NamaSiswa: 'UJI Pembayar', Kelas: 'X IPA 2', ID_Pengguna: t.siswaAkunId, Status: 'Aktif'
  })));
  const katKeluar = t.ingat(SHEETS.KATEGORI, t.berhasil('Iuran & transaksi kas: siapkan kategori pengeluaran uji', simpanKategori(t.admin, {
    NamaKategori: 'UJI-Belanja-' + Utilities.getUuid().slice(0, 5), Jenis: 'Pengeluaran'
  })));
  if (!s || !katKeluar) return;

  const saldoAwalUji = hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' }).saldoSaatIni;
  const cicilNom = Math.max(1000, Math.floor(wajib / 2));
  const sisaNom = Math.max(1000, wajib - cicilNom);

  t.ditolak('Iuran & transaksi kas: nominal 0 ditolak', simpanIuran(t.bendahara, { Tanggal: hari, ID_Siswa: s.ID, Periode: periode, Nominal: 0 }), /rentang|minimal|harus/);
  t.ditolak('Iuran & transaksi kas: tanggal masa depan ditolak', simpanIuran(t.bendahara, { Tanggal: '2099-12-31', ID_Siswa: s.ID, Periode: periode, Nominal: 5000 }), /masa depan/);
  if (t.guru) t.ditolak('Iuran & transaksi kas: Guru mencatat iuran → ditolak', simpanIuran(t.guru, { Tanggal: hari, ID_Siswa: s.ID, Periode: periode, Nominal: 5000 }), /akses/);

  const i1 = t.ingat(SHEETS.IURAN, t.berhasil('Iuran & transaksi kas: Bendahara catat cicilan kas mingguan', simpanIuran(t.bendahara, {
    Tanggal: hari, ID_Siswa: s.ID, Periode: periode, Nominal: cicilNom, Keterangan: 'UJI cicil 1'
  })));
  if (i1 && i1.ID_Transaksi) t.ingat(SHEETS.TRANSAKSI, { ID: i1.ID_Transaksi });
  t.cek('Iuran & transaksi kas: otomatis tercatat di TransaksiKas & saldo naik', () => {
    const r = hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' });
    return !!i1 && !!i1.ID_Transaksi && r.saldoSaatIni === saldoAwalUji + cicilNom && (cicilNom < wajib ? i1.StatusBayar === 'Cicil' : i1.StatusBayar === 'Lunas');
  });

  const i2 = t.ingat(SHEETS.IURAN, t.berhasil('Iuran & transaksi kas: Bendahara catat pelunasan kas mingguan', simpanIuran(t.bendahara, {
    Tanggal: hari, ID_Siswa: s.ID, Periode: periode, Nominal: sisaNom, Keterangan: 'UJI lunas'
  })));
  if (i2 && i2.ID_Transaksi) t.ingat(SHEETS.TRANSAKSI, { ID: i2.ID_Transaksi });
  t.cek('Iuran & transaksi kas: status kas mingguan otomatis menjadi Lunas', () => !!i2 && i2.StatusBayar === 'Lunas');

  const iTamb = t.ingat(SHEETS.IURAN, t.berhasil('Iuran & transaksi kas: Bendahara catat iuran tambahan (kas kurang)', simpanIuran(t.bendahara, {
    Tanggal: hari, ID_Siswa: s.ID, Periode: periodeTambahan, Nominal: wajibTamb, Keterangan: 'UJI iuran tambahan'
  })));
  if (iTamb && iTamb.ID_Transaksi) t.ingat(SHEETS.TRANSAKSI, { ID: iTamb.ID_Transaksi });
  t.cek('Iuran & transaksi kas: iuran tambahan otomatis Lunas & masuk saldo', () =>
    !!iTamb && iTamb.StatusBayar === 'Lunas' && hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' }).saldoSaatIni === saldoAwalUji + cicilNom + sisaNom + wajibTamb);

  t.ditolak('Iuran & transaksi kas: hapus siswa yang sudah bayar → ditolak', hapusSiswa(t.admin, s.ID), /sudah dipakai/);
  if (i1 && i1.ID_Transaksi) {
    t.ditolak('Iuran & transaksi kas: hapus transaksi asal iuran dari menu Transaksi → ditolak', hapusTransaksi(t.admin, i1.ID_Transaksi), /Iuran Siswa/);
  }
  const katIuran = cariKategoriIuran_();
  t.ditolak('Iuran & transaksi kas: input manual kategori Iuran Kas Siswa → ditolak (anti ganda)', simpanTransaksi(t.bendahara, {
    Tanggal: hari, Jenis: 'Pemasukan', ID_Kategori: katIuran.ID, Nominal: 5000, Keterangan: 'UJI ganda'
  }), /Iuran Siswa/);

  if (t.siswa && i1) {
    t.berhasil('Iuran & transaksi kas: Siswa dapat membuka kuitansinya sendiri', detailKuitansi(t.siswa, i1.ID));
  }

  const trxKeluar = t.ingat(SHEETS.TRANSAKSI, t.berhasil('Iuran & transaksi kas: Bendahara catat pengeluaran', simpanTransaksi(t.bendahara, {
    Tanggal: hari, Jenis: 'Pengeluaran', ID_Kategori: katKeluar.ID, Nominal: 2500, Keterangan: 'UJI beli spidol'
  })));
  t.cek('Iuran & transaksi kas: saldo otomatis berkurang sesuai pengeluaran', () =>
    hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' }).saldoSaatIni === saldoAwalUji + cicilNom + sisaNom + wajibTamb - 2500);

  t.ditolak('Iuran & transaksi kas: hapus kategori yang sudah dipakai → ditolak', hapusKategori(t.admin, katKeluar.ID), /sudah dipakai/);
  if (t.bendahara && trxKeluar) t.ditolak('Iuran & transaksi kas: Bendahara menghapus transaksi → ditolak', hapusTransaksi(t.bendahara, trxKeluar.ID), /akses/);

  if (trxKeluar) t.berhasil('Iuran & transaksi kas: Admin hapus pengeluaran', hapusTransaksi(t.admin, trxKeluar.ID));
  if (iTamb) t.berhasil('Iuran & transaksi kas: Admin hapus iuran tambahan', hapusIuran(t.admin, iTamb.ID));
  if (i2) t.berhasil('Iuran & transaksi kas: Admin hapus iuran pelunasan', hapusIuran(t.admin, i2.ID));
  if (i1) t.berhasil('Iuran & transaksi kas: Admin hapus iuran cicilan', hapusIuran(t.admin, i1.ID));
  t.cek('Iuran & transaksi kas: saldo kembali persis ke posisi awal setelah hapus', () =>
    hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' }).saldoSaatIni === saldoAwalUji);

  // Uji pembayaran multi-periode & cek tunggakan lengkap
  t.cek('Iuran & transaksi kas: uraiDaftarPeriode_ mendukung AUTO, rentang minggu & multi-bulan', () => {
    const p = { bulanAktif: '2026-12' };
    const a = uraiDaftarPeriode_('AUTO', p);
    const m = uraiDaftarPeriode_('M2..M4', p);
    const mb = uraiDaftarPeriode_('2026-11..2026-12', p);
    return a.auto === true && m.daftar.join(',') === '2026-12-M2,2026-12-M3,2026-12-M4' && mb.daftar.length === 8;
  });
  const nomMulti = wajib * 2;
  const rMulti = t.berhasil('Iuran & transaksi kas: bayar 2 minggu sekaligus (simpanIuranMulti)', simpanIuranMulti(t.bendahara, {
    Tanggal: hari, ID_Siswa: s.ID, Periode: pengaturan.bulanAktif + '-M1..M2', Nominal: nomMulti, Keterangan: 'UJI multi 2 minggu'
  }));
  if (rMulti && Array.isArray(rMulti.Rincian)) {
    rMulti.Rincian.forEach(x => {
      t.ingat(SHEETS.IURAN, { ID: x.ID });
      if (x.ID_Transaksi) t.ingat(SHEETS.TRANSAKSI, { ID: x.ID_Transaksi });
    });
  }
  t.cek('Iuran & transaksi kas: simpanIuranMulti mengalokasikan 2 periode Lunas & naikkan saldo otomatis', () =>
    !!rMulti && rMulti.JumlahPeriode === 2 && rMulti.Rincian.every(x => x.StatusBayar === 'Lunas') &&
    hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' }).saldoSaatIni === saldoAwalUji + nomMulti);
  const rTunggak = t.berhasil('Iuran & transaksi kas: cekTunggakanLengkap mode bulanan & mingguan', cekTunggakanLengkap(t.admin, {
    mode: 'bulanan', bulan: pengaturan.bulanAktif, q: nis, status: 'semua'
  }));
  t.cek('Iuran & transaksi kas: cekTunggakanLengkap hitung tepat sisa 2 minggu (M3–M4)', () => {
    const item = rTunggak && rTunggak.daftar && rTunggak.daftar.find(x => String(x.ID) === String(s.ID));
    return !!item && item.JumlahTunggakan === 2 && item.TotalNominal === wajib * 2;
  });
  t.berhasil('Iuran & transaksi kas: cekTunggakanLengkap mode mingguan', cekTunggakanLengkap(t.guru, {
    mode: 'mingguan', bulan: pengaturan.bulanAktif, minggu: 'M3', status: 'belum'
  }));
  if (rMulti && Array.isArray(rMulti.Rincian)) {
    const idsMulti = rMulti.Rincian.map(x => x.ID);
    if (t.bendahara) t.ditolak('Iuran & transaksi kas: Bendahara hapus massal iuran → ditolak', hapusBanyakIuran(t.bendahara, idsMulti), /akses/);
    const resHapusBanyak = t.berhasil('Iuran & transaksi kas: Admin hapus massal 2 iuran sekaligus', hapusBanyakIuran(t.admin, idsMulti));
    t.cek('Iuran & transaksi kas: hapusBanyakIuran hapus 2 data & kembalikan saldo awal', () =>
      !!resHapusBanyak && resHapusBanyak.terhapus === 2 && hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' }).saldoSaatIni === saldoAwalUji);
  }
  const trxMass1 = t.ingat(SHEETS.TRANSAKSI, t.berhasil('Iuran & transaksi kas: siapkan trx massal 1', simpanTransaksi(t.bendahara, {
    Tanggal: hari, Jenis: 'Pengeluaran', ID_Kategori: katKeluar.ID, Nominal: 1200, Keterangan: 'UJI hapus massal 1'
  })));
  const trxMass2 = t.ingat(SHEETS.TRANSAKSI, t.berhasil('Iuran & transaksi kas: siapkan trx massal 2', simpanTransaksi(t.bendahara, {
    Tanggal: hari, Jenis: 'Pengeluaran', ID_Kategori: katKeluar.ID, Nominal: 1300, Keterangan: 'UJI hapus massal 2'
  })));
  if (trxMass1 && trxMass2) {
    if (t.bendahara) t.ditolak('Iuran & transaksi kas: Bendahara hapus massal transaksi → ditolak', hapusBanyakTransaksi(t.bendahara, [trxMass1.ID, trxMass2.ID]), /akses/);
    const resTrxB = t.berhasil('Iuran & transaksi kas: Admin hapus massal 2 transaksi sekaligus', hapusBanyakTransaksi(t.admin, [trxMass1.ID, trxMass2.ID]));
    t.cek('Iuran & transaksi kas: hapusBanyakTransaksi hapus 2 data & kembalikan saldo awal', () =>
      !!resTrxB && resTrxB.terhapus === 2 && hitungRingkasanDashboard_({ id: 'UJI', role: 'Admin' }).saldoSaatIni === saldoAwalUji);
  }
}

function ujiAuditDanLaporan_(t) {
  t.bagian('Audit log & laporan', 'pencatatan audit otomatis, laporan harian/bulanan/tahunan, hak akses laporan & audit per peran');
  if (!t.admin || !t.guru || !t.siswa) return;
  const rLogAdmin = daftarAuditLog(t.admin, { jumlah: 10 });
  t.berhasil('Audit log & laporan: Admin melihat Audit Log', rLogAdmin);
  t.berhasil('Audit log & laporan: Guru melihat Audit Log', daftarAuditLog(t.guru, { jumlah: 10 }));
  t.ditolak('Audit log & laporan: Siswa melihat Audit Log → ditolak', daftarAuditLog(t.siswa, { jumlah: 10 }), /akses/);
  const rLapBln = t.berhasil('Audit log & laporan: laporan bulanan Guru', laporanKas(t.guru, { mode: 'bulanan', periode: hariIni_().slice(0, 7) }));
  t.cek('Audit log & laporan: laporan memuat tunggakan mingguan/bulanan & daftar Lunas/Belum Lunas', () =>
    !!rLapBln && !!rLapBln.tunggakanMingguan && !!rLapBln.tunggakanBulanan && Array.isArray(rLapBln.daftarLunas) && Array.isArray(rLapBln.daftarBelumLunas));
  t.berhasil('Audit log & laporan: laporan harian Admin', laporanKas(t.admin, { mode: 'harian', tanggal: hariIni_() }));
  t.berhasil('Audit log & laporan: laporan tahunan Admin', laporanKas(t.admin, { mode: 'tahunan', tahun: hariIni_().slice(0, 4) }));
  t.ditolak('Audit log & laporan: Siswa membuka laporan lengkap → ditolak', laporanKas(t.siswa, { mode: 'bulanan' }), /akses/);
}

function ujiTelegram_(t) {
  t.bagian('Notifikasi Telegram', 'validasi Chat ID pribadi/grup, token bot tidak pernah bocor, keamanan trigger & webhook, perintah bot tanya saldo/riwayat/cek siswa, hak akses Admin');
  t.cek('Notifikasi Telegram: validasi Chat ID pribadi & grup (-100...)', () =>
    normChatIdTg_('123456789') === '123456789' && normChatIdTg_('-1001234567890') === '-1001234567890' && normChatIdTg_('abc') === '');
  t.cek('Notifikasi Telegram: pengaturan ke browser tidak memuat token bot rahasia', () => {
    const info = bacaPengaturanTelegram_();
    return typeof info.tokenTersimpan === 'boolean' && !Object.prototype.hasOwnProperty.call(info, 'botToken');
  });
  t.cek('Notifikasi Telegram: webhook dengan kode rahasia salah ditolak', () => {
    const out = doPost({ parameter: { tg: 'rahasia_palsu' }, postData: { contents: '{}' } }).getContent();
    return out === 'Forbidden';
  });
  t.cek('Notifikasi Telegram: perintah /saldo, /riwayat, /rekap, /belumlunas, /bantuan menghasilkan info kas', () => {
    const b1 = formatBalasanTelegram_('12345', '/saldo', '');
    const b2 = formatBalasanTelegram_('12345', '/riwayat', '');
    const b3 = formatBalasanTelegram_('12345', '/rekap', '');
    const b4 = formatBalasanTelegram_('12345', '/bantuan', '');
    const b5 = formatBalasanTelegram_('12345', '/belumlunas', '');
    return b1.indexOf('Saldo Kas Saat Ini') !== -1 && b2.indexOf('Riwayat') !== -1 && b3.indexOf('Minggu 1–4') !== -1 && b4.indexOf('/cek') !== -1 && b5.indexOf('Minggu 1–4') !== -1;
  });
  t.cek('Notifikasi Telegram: ringkasRentangMinggu_ & daftarBulanDipantau_ lintas bulan tepat', () => {
    const bln = daftarBulanDipantau_({ bulanMulaiKas: '2026-10', bulanAktif: '2026-12' }, [], null);
    return ringkasRentangMinggu_([3, 4]) === 'Minggu 3–4' && ringkasRentangMinggu_([1, 2, 3, 4]) === 'Minggu 1–4' &&
      ringkasRentangMinggu_([1, 3, 4]) === 'Minggu 1, 3–4' && bln.join(',') === '2026-10,2026-11,2026-12';
  });
  t.cek('Notifikasi Telegram: Reply Keyboard & Inline Menu aman untuk chat pribadi & grup', () => {
    const kbPribadi = buatReplyKeyboardTg_(false, false);
    const kbGrup = buatReplyKeyboardTg_(true, false);
    const kbGrupPaksa = buatReplyKeyboardTg_(true, true);
    const adaWebAppPribadi = JSON.stringify(kbPribadi).indexOf('web_app') !== -1;
    const amanGrup = JSON.stringify(kbGrupPaksa).indexOf('web_app') === -1 && Array.isArray(kbGrup.inline_keyboard);
    return petakanTombolTg_('💰 Saldo Kas') === '/saldo' && petakanTombolTg_('⚠️ Tunggakan M1–M4') === '/belumlunas' && adaWebAppPribadi && amanGrup;
  });
  t.cek('Notifikasi Telegram: perintah /pemasukan, /pengeluaran, /laporan, /tunggakan, /id berfungsi', () => {
    const p1 = formatBalasanTelegram_('12345', '/pemasukan', '');
    const p2 = formatBalasanTelegram_('12345', '/pengeluaran', '');
    const p3 = formatBalasanTelegram_('12345', '/laporan', '');
    const p4 = formatBalasanTelegram_('12345', '/tunggakan', '');
    const p5 = formatBalasanTelegram_('12345', '/id', '', { id: 999888777 });
    return p1.indexOf('Pemasukan') !== -1 && p2.indexOf('Pengeluaran') !== -1 &&
      p3.indexOf('Laporan Keuangan') !== -1 && p4.indexOf('Tunggakan') !== -1 && p5.indexOf('999888777') !== -1;
  });
  t.cek('Notifikasi Telegram: non-Admin & bot ditolak saat mencoba /bayar, /masuk, /keluar, /hapus, /input', () => {
    const rUser = prosesPerintahAdminTg_('/bayar', 'Test | 5000', { id: 10000001, is_bot: false, first_name: 'Siswa' }, '12345', false);
    const rBot = prosesPerintahAdminTg_('/keluar', '5000 | 1 | Test', { id: 10000002, is_bot: true, username: 'GroupAnonymousBot' }, '12345', true);
    const rHapus = prosesPerintahAdminTg_('/hapus', 'terakhir', { id: 10000001, is_bot: false, first_name: 'Siswa' }, '12345', false);
    const rHapusYa = prosesPerintahAdminTg_('/hapus_ya', 'TRX:TRX-001', { id: 10000001, is_bot: false, first_name: 'Siswa' }, '12345', false);
    const rWizSave = prosesPerintahAdminTg_('/w_bsave', 'Tunai', { id: 10000001, is_bot: false, first_name: 'Siswa' }, '12345', false);
    const rTrxSave = prosesPerintahAdminTg_('/w_tsave', '0', { id: 10000001, is_bot: false, first_name: 'Siswa' }, '12345', false);
    return !!rUser && rUser.teks.indexOf('⛔') !== -1 && !!rBot && rBot.teks.indexOf('⛔') !== -1 &&
      !!rHapus && rHapus.teks.indexOf('⛔') !== -1 && !!rHapusYa && rHapusYa.teks.indexOf('⛔') !== -1 &&
      !!rWizSave && rWizSave.teks.indexOf('⛔') !== -1 && !!rTrxSave && rTrxSave.teks.indexOf('⛔') !== -1;
  });
  t.cek('Notifikasi Telegram: wizard input serba-pilih menghasilkan tombol inline kategori & siswa', () => {
    const stepKat = buatStepPilihKategoriTrxTg_('12345', '99999', 'keluar');
    const stepSis = buatStepPilihSiswaTg_('12345', '99999', 0);
    hapusWizardTg_('12345', '99999');
    return !!(stepKat && stepKat.replyMarkup && Array.isArray(stepKat.replyMarkup.inline_keyboard) && stepKat.replyMarkup.inline_keyboard.length > 0 &&
      stepSis && (stepSis.teks.indexOf('Langkah 1/4') !== -1 || stepSis.teks.indexOf('Belum ada data siswa') !== -1));
  });
  if (t.siswa) {
    t.ditolak('Notifikasi Telegram: Siswa kirim info tunggakan → ditolak', kirimInfoTunggakanTelegram(t.siswa), /akses/);
  }
  if (t.bendahara) {
    t.ditolak('Notifikasi Telegram: Bendahara ubah pengaturan Telegram → ditolak', simpanPengaturanTelegram(t.bendahara, { aktif: 'Ya' }), /akses/);
    t.ditolak('Notifikasi Telegram: Bendahara kirim tes Telegram → ditolak', ujiNotifTelegram(t.bendahara, '123456789'), /akses/);
    t.ditolak('Notifikasi Telegram: Bendahara ambil Chat ID → ditolak', ambilChatIdTelegram(t.bendahara), /akses/);
    t.ditolak('Notifikasi Telegram: Bendahara aktifkan webhook bot → ditolak', aktifkanWebhookTelegram(t.bendahara), /akses/);
    t.ditolak('Notifikasi Telegram: Bendahara cek status bot → ditolak', cekStatusBotTelegram(t.bendahara), /akses/);
    t.ditolak('Notifikasi Telegram: Bendahara ambil rahasia webhook → ditolak', ambilRahasiaWebhookTelegram(t.bendahara), /akses/);
  }
  if (t.admin) {
    t.ditolak('Notifikasi Telegram: Chat ID bukan angka → ditolak', simpanPengaturanTelegram(t.admin, { aktif: 'Ya', chatId: 'bukan_angka' }), /tidak valid/);
    t.ditolak('Notifikasi Telegram: format token bot salah → ditolak', simpanPengaturanTelegram(t.admin, { aktif: 'Ya', botToken: 'salah' }), /tidak valid/);
    t.ditolak('Notifikasi Telegram: URL Worker bukan https → ditolak', simpanPengaturanTelegram(t.admin, { aktif: 'Ya', relayUrl: 'http://contoh.com' }), /https/);
    t.ditolak('Notifikasi Telegram: Chat ID tes tidak valid → ditolak', ujiNotifTelegram(t.admin, 'abc'), /tidak valid/);
  }
}

function ujiUnik_(t) {
  if (!t.admin) return;
  t.bagian('Data ganda', 'peringatan "sudah dipakai" saat mengisi form, tidak bentrok saat mengubah data sendiri');
  t.ditolak('Data ganda: sheet/kolom di luar daftar UNIK → ditolak', cekUnik(t.admin, 'PENGGUNA', 'Password', 'x', ''), /Tidak diizinkan|akses/);
  const nis = 'UJIU' + Utilities.getUuid().replace(/-/g, '').slice(0, 6);
  const s = t.ingat(SHEETS.SISWA, t.berhasil('Data ganda: siapkan data siswa uji', simpanSiswa(t.admin, { NIS: nis, NamaSiswa: 'UJI Unik', Kelas: 'X' })));
  if (!s) return;
  t.cek('Data ganda: NIS yang sama terdeteksi sudah dipakai', () => { const r = cekUnik(t.admin, 'SISWA', 'NIS', nis, ''); return !!(r.ok && r.data === true); });
  t.cek('Data ganda: ubah data sendiri tidak bentrok', () => { const r = cekUnik(t.admin, 'SISWA', 'NIS', nis, s.ID); return !!(r.ok && r.data === false); });
  const rTolakPost = JSON.parse(doPost({ postData: { contents: JSON.stringify({ fn: 'setupDatabase', args: [] }) } }).getContent());
  t.ditolak('Data ganda: akses fungsi terlarang lewat API ditolak', rTolakPost, /diizinkan/);
  const rSesiPost = JSON.parse(doPost({ postData: { contents: JSON.stringify({ fn: 'muatAwal', args: ['0'.repeat(64)] }) } }).getContent());
  t.ditolak('Data ganda: sesi palsu lewat API HP ditolak', rSesiPost, /Sesi berakhir/);
}
// ===== AKHIR BLOK: UJI SISTEM =====
