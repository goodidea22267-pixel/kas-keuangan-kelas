// ===== BLOK: VALIDASI =====
function teksWajib_(v, label, maks) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) throw new Error(label + ' wajib diisi.');
  if (s.length > maks) throw new Error(label + ' maksimal ' + maks + ' karakter.');
  return s;
}

function teksOpsional_(v, label, maks) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (s.length > maks) throw new Error(label + ' maksimal ' + maks + ' karakter.');
  return s;
}

function angka_(v, label, min, maks, bulat) {
  const n = Number(v);
  if (v === '' || v === null || v === undefined || !isFinite(n)) throw new Error(label + ' harus angka.');
  if (bulat && !Number.isInteger(n)) throw new Error(label + ' harus bilangan bulat.');
  if (n < min || n > maks) throw new Error(label + ' di luar rentang yang diizinkan.');
  return n;
}

function pilihanSah_(v, label, daftar) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (daftar.indexOf(s) === -1) throw new Error(label + ' tidak valid.');
  return s;
}

function tanggalSah_(v, label, bolehMasaDepan) {
  const s = String(v === null || v === undefined ? '' : v).trim().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) throw new Error(label + ' harus berformat YYYY-MM-DD.');
  const p = s.split('-').map(Number);
  const d = new Date(p[0], p[1] - 1, p[2]);
  if (d.getFullYear() !== p[0] || d.getMonth() !== p[1] - 1 || d.getDate() !== p[2]) {
    throw new Error(label + ' tidak valid.');
  }
  if (!bolehMasaDepan && s > hariIni_()) throw new Error(label + ' tidak boleh di masa depan.');
  return s;
}

function periodeSah_(v, label) {
  const s = String(v === null || v === undefined ? '' : v).trim().toUpperCase();
  if (/^\d{4}-(0[1-9]|1[0-2])(?:-M[1-5]|-TAMBAHAN)?$/.test(s)) return s;
  throw new Error(label + ' harus berformat YYYY-MM-M1..M5 (mingguan) atau YYYY-MM-TAMBAHAN.');
}

function hpOpsional_(v, label) {
  const s = String(v === null || v === undefined ? '' : v).trim();
  if (!s) return '';
  if (!/^[0-9+\-\s]{8,20}$/.test(s)) throw new Error(label + ' hanya boleh angka, +, - atau spasi (8–20 karakter).');
  return s;
}
// ===== AKHIR BLOK: VALIDASI =====

// ===== BLOK: AWAL_DAN_VERSI =====
function muatAwal(token) {
  return respon_(() => {
    const sesi = cekSesi_(token, null);
    const versi = versiTabel_([
      SHEETS.TRANSAKSI.nama, SHEETS.IURAN.nama, SHEETS.SISWA.nama,
      SHEETS.KATEGORI.nama, SHEETS.AUDIT_LOG.nama, SHEETS.BACKUP.nama
    ]);
    const pengaturan = bacaPengaturan_();
    const semuaSiswa = bacaTabel_(SHEETS.SISWA, true);
    const siswaSaya = sesi.role === 'Siswa'
      ? semuaSiswa.find(s => String(s.ID_Pengguna) === sesi.id) || null : null;
    const kategori = bacaTabel_(SHEETS.KATEGORI, true).map(k => ({
      ID: k.ID, NamaKategori: k.NamaKategori, Jenis: k.Jenis, Status: k.Status || 'Aktif'
    }));
    const daftarSiswaMaster = sesi.role === 'Siswa'
      ? (siswaSaya ? [{ ID: siswaSaya.ID, NIS: siswaSaya.NIS, NamaSiswa: siswaSaya.NamaSiswa, Kelas: siswaSaya.Kelas, Status: siswaSaya.Status }] : [])
      : semuaSiswa.map(s => ({ ID: s.ID, NIS: s.NIS, NamaSiswa: s.NamaSiswa, Kelas: s.Kelas, Status: s.Status || 'Aktif' }));
    const akunSiswa = sesi.role === 'Admin'
      ? bacaTabel_(SHEETS.PENGGUNA, true).filter(u => u.Role === 'Siswa' && String(u.Status || 'Aktif') === 'Aktif').map(penggunaKeKlien_)
      : [];

    const tgInfo = (sesi.role === 'Admin' || sesi.role === 'Guru')
      ? bacaPengaturanTelegram_()
      : { aktif: bacaPengaturanTelegram_().aktif };

    return {
      versi: versi,
      user: {
        id: sesi.id, username: sesi.username, nama: sesi.nama, role: sesi.role,
        siswaId: siswaSaya ? String(siswaSaya.ID) : '',
        siswaNama: siswaSaya ? String(siswaSaya.NamaSiswa) : '',
        siswaKelas: siswaSaya ? String(siswaSaya.Kelas) : ''
      },
      hariIni: hariIni_(),
      pengaturan: pengaturan,
      telegram: tgInfo,
      master: { kategori: kategori, siswa: daftarSiswaMaster, akunSiswa: akunSiswa, namaKategoriIuran: NAMA_KATEGORI_IURAN },
      ringkasan: hitungRingkasanDashboard_(sesi),
      data: { transaksi: halamanTransaksi_(sesi, { jumlah: 25 }) }
    };
  });
}

function cekVersi(token, namaTabel) {
  return respon_(() => {
    if (typeof token !== 'string' || !/^[0-9a-f]{64}$/.test(token) || !CacheService.getScriptCache().get('SESS_' + token)) return null;
    return versiTabel_(namaTabel);
  });
}

const UNIK = {
  SISWA: { kolom: ['NIS'], roles: ['Admin'] },
  KATEGORI: { kolom: ['NamaKategori'], roles: ['Admin'] },
  PENGGUNA: { kolom: ['Username'], roles: ['Admin'] }
};

function cekUnik(token, tabel, kolom, nilai, idKecuali) {
  return respon_(() => {
    const aturan = Object.prototype.hasOwnProperty.call(UNIK, tabel) ? UNIK[tabel] : null;
    const sesi = cekSesi_(token, aturan ? aturan.roles : ['Admin']);
    batasiLaju_('unik_' + sesi.id, 60, 60);
    if (!aturan || aturan.kolom.indexOf(String(kolom)) < 0) throw new Error('Tidak diizinkan.');
    const v = String(nilai === null || nilai === undefined ? '' : nilai).trim().toLowerCase();
    if (!v || v.length > 200) return false;
    return bacaTabel_(SHEETS[tabel], true).some(r => String(r[kolom]).trim().toLowerCase() === v && String(r.ID) !== String(idKecuali || ''));
  });
}
// ===== AKHIR BLOK: AWAL_DAN_VERSI =====

// ===== BLOK: SISWA =====
function daftarSiswa(token, opsi) {
  return respon_(() => halamanSiswa_(cekSesi_(token, null), opsi));
}

function halamanSiswa_(sesi, opsi) {
  opsi = opsi || {};
  const petaAkun = petaNama_(SHEETS.PENGGUNA, 'Username');
  const saring = b => {
    if (sesi.role === 'Siswa' && String(b.ID_Pengguna) !== sesi.id) return false;
    if (opsi.status && String(b.Status || 'Aktif') !== String(opsi.status)) return false;
    return true;
  };
  const pk = halaman_(SHEETS.SISWA, {
    q: opsi.q, mulai: opsi.mulai, jumlah: opsi.jumlah || 25,
    kolom: ['ID', 'NIS', 'NamaSiswa', 'Kelas', 'NoHP', 'ID_Pengguna', 'Status'],
    saring: saring,
    teksCari: (b, h) => petaAkun[b[h.indexOf('ID_Pengguna')]] || ''
  });
  const iAkun = pk.kolom.indexOf('ID_Pengguna');
  pk.kolom.push('UsernameAkun');
  pk.baris = pk.baris.map(r => r.concat([petaAkun[r[iAkun]] || '']));
  return pk;
}

function simpanSiswa(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const id = input && input.ID ? String(input.ID) : '';
    const d = {
      NIS: teksWajib_(input && input.NIS, 'NIS', 30),
      NamaSiswa: teksWajib_(input && input.NamaSiswa, 'Nama Siswa', 120),
      Kelas: teksWajib_(input && input.Kelas, 'Kelas', 50),
      NoHP: hpOpsional_(input && input.NoHP, 'No HP'),
      ID_Pengguna: teksOpsional_(input && input.ID_Pengguna, 'Akun Siswa', 30),
      Status: pilihanSah_((input && input.Status) || 'Aktif', 'Status', ['Aktif', 'Nonaktif'])
    };
    return denganKunci_(() => {
      const semua = bacaTabel_(SHEETS.SISWA, false);
      if (semua.some(r => String(r.NIS).toLowerCase() === d.NIS.toLowerCase() && String(r.ID) !== id)) {
        throw new Error('NIS sudah dipakai.');
      }
      if (d.ID_Pengguna) {
        const akun = bacaTabel_(SHEETS.PENGGUNA, false).find(u => String(u.ID) === d.ID_Pengguna);
        if (!akun || akun.Role !== 'Siswa') throw new Error('Akun login yang dipilih bukan akun ber-peran Siswa.');
        if (semua.some(r => String(r.ID_Pengguna) === d.ID_Pengguna && String(r.ID) !== id)) {
          throw new Error('Akun login siswa tersebut sudah tertaut ke siswa lain.');
        }
      }
      const petaAkun = petaNama_(SHEETS.PENGGUNA, 'Username');
      const hasil = id ? ubahBaris_(SHEETS.SISWA, id, d) : tambahBaris_(SHEETS.SISWA, d);
      catatAudit_(sesi, id ? 'UBAH' : 'TAMBAH', SHEETS.SISWA.nama, hasil.ID,
        (id ? 'Ubah' : 'Tambah') + ' siswa ' + d.NamaSiswa + ' (NIS ' + d.NIS + ', ' + d.Kelas + ')');
      hasil.UsernameAkun = petaAkun[hasil.ID_Pengguna] || '';
      return hasil;
    });
  });
}

function hapusSiswa(token, id) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    return denganKunci_(() => {
      const lama = bacaTabel_(SHEETS.SISWA, false).find(r => String(r.ID) === String(id));
      if (!lama) return true;
      const dipakai = bacaTabel_(SHEETS.IURAN, false).some(x => String(x.ID_Siswa) === String(id));
      if (dipakai) throw new Error('Siswa sudah dipakai di Iuran Siswa. Ubah Status menjadi Nonaktif.');
      hapusBaris_(SHEETS.SISWA, String(id));
      catatAudit_(sesi, 'HAPUS', SHEETS.SISWA.nama, String(id), 'Hapus siswa ' + lama.NamaSiswa + ' (NIS ' + lama.NIS + ')');
      return true;
    });
  });
}
// ===== AKHIR BLOK: SISWA =====

// ===== BLOK: KATEGORI =====
function daftarKategori(token, opsi) {
  return respon_(() => halamanKategori_(cekSesi_(token, null), opsi));
}

function halamanKategori_(sesi, opsi) {
  opsi = opsi || {};
  return halaman_(SHEETS.KATEGORI, {
    q: opsi.q, mulai: opsi.mulai, jumlah: opsi.jumlah || 25,
    kolom: ['ID', 'NamaKategori', 'Jenis', 'Keterangan', 'Status'],
    saring: opsi.jenis ? b => String(b.Jenis) === String(opsi.jenis) : null
  });
}

function simpanKategori(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const id = input && input.ID ? String(input.ID) : '';
    const d = {
      NamaKategori: teksWajib_(input && input.NamaKategori, 'Nama Kategori', 100),
      Jenis: pilihanSah_(input && input.Jenis, 'Jenis', ['Pemasukan', 'Pengeluaran']),
      Keterangan: teksOpsional_(input && input.Keterangan, 'Keterangan', 500),
      Status: pilihanSah_((input && input.Status) || 'Aktif', 'Status', ['Aktif', 'Nonaktif'])
    };
    return denganKunci_(() => {
      const semua = bacaTabel_(SHEETS.KATEGORI, false);
      if (semua.some(r => String(r.NamaKategori).toLowerCase() === d.NamaKategori.toLowerCase() && String(r.ID) !== id)) {
        throw new Error('Nama Kategori sudah dipakai.');
      }
      if (id) {
        const lama = semua.find(r => String(r.ID) === id);
        if (!lama) throw new Error('Data kategori tidak ditemukan.');
        if (String(lama.NamaKategori).toLowerCase() === NAMA_KATEGORI_IURAN.toLowerCase()) {
          if (d.NamaKategori.toLowerCase() !== NAMA_KATEGORI_IURAN.toLowerCase() || d.Jenis !== 'Pemasukan' || d.Status !== 'Aktif') {
            throw new Error('Kategori bawaan "' + NAMA_KATEGORI_IURAN + '" harus tetap Pemasukan & Aktif.');
          }
        } else if (lama.Jenis !== d.Jenis) {
          const dipakai = bacaTabel_(SHEETS.TRANSAKSI, false).some(t => String(t.ID_Kategori) === id);
          if (dipakai) throw new Error('Jenis kategori tidak dapat diubah karena sudah dipakai di Transaksi Kas.');
        }
      }
      const hasil = id ? ubahBaris_(SHEETS.KATEGORI, id, d) : tambahBaris_(SHEETS.KATEGORI, d);
      catatAudit_(sesi, id ? 'UBAH' : 'TAMBAH', SHEETS.KATEGORI.nama, hasil.ID,
        (id ? 'Ubah' : 'Tambah') + ' kategori ' + d.NamaKategori + ' (' + d.Jenis + ')');
      return hasil;
    });
  });
}

function hapusKategori(token, id) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    return denganKunci_(() => {
      const lama = bacaTabel_(SHEETS.KATEGORI, false).find(r => String(r.ID) === String(id));
      if (!lama) return true;
      if (String(lama.NamaKategori).toLowerCase() === NAMA_KATEGORI_IURAN.toLowerCase()) {
        throw new Error('Kategori bawaan Iuran Kas Siswa tidak boleh dihapus.');
      }
      const dipakai = bacaTabel_(SHEETS.TRANSAKSI, false).some(t => String(t.ID_Kategori) === String(id));
      if (dipakai) throw new Error('Kategori sudah dipakai di Transaksi Kas. Ubah Status menjadi Nonaktif.');
      hapusBaris_(SHEETS.KATEGORI, String(id));
      catatAudit_(sesi, 'HAPUS', SHEETS.KATEGORI.nama, String(id), 'Hapus kategori ' + lama.NamaKategori);
      return true;
    });
  });
}
// ===== AKHIR BLOK: KATEGORI =====

// ===== BLOK: AUDIT_DAN_BACKUP =====
function daftarAuditLog(token, opsi) {
  return respon_(() => {
    cekSesi_(token, ['Admin', 'Guru']);
    opsi = opsi || {};
    return halaman_(SHEETS.AUDIT_LOG, {
      q: opsi.q, mulai: opsi.mulai, jumlah: opsi.jumlah || 25,
      kolom: ['ID', 'Waktu', 'NamaPengguna', 'Peran', 'Aksi', 'Sheet', 'ID_Data', 'Rincian'],
      saring: b => {
        if (opsi.aksi && String(b.Aksi) !== String(opsi.aksi)) return false;
        if (opsi.sheet && String(b.Sheet) !== String(opsi.sheet)) return false;
        return true;
      }
    });
  });
}

function daftarBackup(token, opsi) {
  return respon_(() => {
    cekSesi_(token, ['Admin', 'Guru']);
    opsi = opsi || {};
    return halaman_(SHEETS.BACKUP, {
      q: opsi.q, mulai: opsi.mulai, jumlah: opsi.jumlah || 25,
      kolom: ['ID', 'Waktu', 'NamaFile', 'LinkDrive', 'Jenis', 'NamaPengguna']
    });
  });
}

function buatBackupManual(token) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    batasiLaju_('backup_' + sesi.id, 5, 300);
    return jalankanBackup_(sesi, 'Manual');
  });
}

function simpanPengaturan(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const lama = bacaPengaturan_();
    const saldoAwal = angka_(input && input.saldoAwal, 'Saldo Awal', 0, 1e12, true);
    const kewajibanIuran = angka_(input && input.kewajibanIuran, 'Kewajiban Kas Mingguan', 1, 1e9, true);
    const batasSaldoMin = angka_(input && input.batasSaldoMin !== undefined ? input.batasSaldoMin : lama.batasSaldoMin, 'Batas Saldo Minimum', 0, 1e12, true);
    const nominalIuranTambahan = angka_(input && input.nominalIuranTambahan !== undefined ? input.nominalIuranTambahan : lama.nominalIuranTambahan, 'Nominal Iuran Tambahan', 1, 1e9, true);
    const bulanMulaiKas = input && input.bulanMulaiKas !== undefined ? teksOpsional_(input.bulanMulaiKas, 'Bulan Mulai Pantau', 10) : lama.bulanMulaiKas;
    if (bulanMulaiKas && !/^\d{4}-(0[1-9]|1[0-2])$/.test(bulanMulaiKas)) {
      throw new Error('Bulan Mulai Pantau harus berformat YYYY-MM (contoh 2026-10) atau kosongkan.');
    }
    const namaKelas = input && input.namaKelas !== undefined ? teksOpsional_(input.namaKelas, 'Nama Kelas', 60) : lama.namaKelas;
    const waliKelas = input && input.waliKelas !== undefined ? teksOpsional_(input.waliKelas, 'Wali Kelas', 100) : lama.waliKelas;
    return denganKunci_(() => {
      const props = PropertiesService.getScriptProperties();
      props.setProperty('SALDO_AWAL', String(saldoAwal));
      props.setProperty('KEWAJIBAN_IURAN', String(kewajibanIuran));
      props.setProperty('BATAS_SALDO_MIN', String(batasSaldoMin));
      props.setProperty('IURAN_TAMBAHAN', String(nominalIuranTambahan));
      props.setProperty('BULAN_MULAI_KAS', bulanMulaiKas);
      props.setProperty('NAMA_KELAS', namaKelas);
      props.setProperty('WALI_KELAS', waliKelas);
      const saldoBaru = hitungUlangSaldo_();
      hitungUlangStatusIuran_(null, null);
      catatAudit_(sesi, 'UBAH', 'Pengaturan', 'CONFIG',
        'Saldo Awal: ' + lama.saldoAwal + ' -> ' + saldoAwal +
        '; Kas Mingguan: ' + lama.kewajibanIuran + ' -> ' + kewajibanIuran +
        '; Batas Min: ' + lama.batasSaldoMin + ' -> ' + batasSaldoMin +
        '; Iuran Tambahan: ' + lama.nominalIuranTambahan + ' -> ' + nominalIuranTambahan +
        (bulanMulaiKas ? ('; Pantau Mulai: ' + bulanMulaiKas) : ''));
      const baru = bacaPengaturan_();
      if (saldoBaru < baru.batasSaldoMin) notifTgKasKurang_(saldoBaru, baru);
      return baru;
    });
  });
}
// ===== AKHIR BLOK: AUDIT_DAN_BACKUP =====
