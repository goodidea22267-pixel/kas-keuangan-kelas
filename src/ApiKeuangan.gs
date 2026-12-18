// ===== BLOK: IURAN_SISWA =====
function nomorUrutDokumen_(kunci, awalan) {
  const props = PropertiesService.getScriptProperties();
  const n = Number(props.getProperty(kunci) || 0) + 1;
  props.setProperty(kunci, String(n));
  return awalan + '-' + String(n).padStart(4, '0');
}

function daftarIuran(token, opsi) {
  return respon_(() => halamanIuran_(cekSesi_(token, null), opsi));
}

function halamanIuran_(sesi, opsi) {
  opsi = opsi || {};
  const semuaSiswa = bacaTabel_(SHEETS.SISWA, true);
  const petaSiswa = {};
  semuaSiswa.forEach(s => { petaSiswa[String(s.ID)] = s; });
  const petaUser = petaNama_(SHEETS.PENGGUNA, 'NamaLengkap');
  let siswaMilik = '';
  if (sesi.role === 'Siswa') {
    const own = semuaSiswa.find(s => String(s.ID_Pengguna) === sesi.id);
    siswaMilik = own ? String(own.ID) : '__TIDAK_ADA__';
  }
  const saring = b => {
    if (sesi.role === 'Siswa' && String(b.ID_Siswa) !== siswaMilik) return false;
    const perBaris = normPeriode_(b.Periode);
    if (opsi.periode) {
      const fPer = normPeriode_(opsi.periode);
      if (fPer.length === 7) { if (!perBaris.startsWith(fPer)) return false; }
      else if (perBaris !== fPer) return false;
    }
    if (opsi.minggu) {
      const tag = '-' + String(opsi.minggu).trim().toUpperCase();
      if (!perBaris.endsWith(tag)) return false;
    }
    if (opsi.status && String(b.StatusBayar) !== String(opsi.status)) return false;
    if (opsi.idSiswa && String(b.ID_Siswa) !== String(opsi.idSiswa)) return false;
    return true;
  };
  const pk = halaman_(SHEETS.IURAN, {
    q: opsi.q, mulai: opsi.mulai, jumlah: opsi.jumlah || 25,
    kolom: ['ID', 'NoKuitansi', 'Tanggal', 'ID_Siswa', 'Periode', 'Nominal', 'StatusBayar', 'Keterangan', 'ID_Transaksi', 'DicatatOleh'],
    saring: saring,
    teksCari: (b, h) => {
      const s = petaSiswa[String(b[h.indexOf('ID_Siswa')])] || {};
      return [s.NamaSiswa || '', s.NIS || '', s.Kelas || '', petaUser[b[h.indexOf('DicatatOleh')]] || ''].join(' ');
    }
  });
  const iSis = pk.kolom.indexOf('ID_Siswa'), iCat = pk.kolom.indexOf('DicatatOleh');
  const iTgl = pk.kolom.indexOf('Tanggal'), iPer = pk.kolom.indexOf('Periode');
  pk.kolom.push('NamaSiswa', 'NIS', 'Kelas', 'NamaPencatat');
  pk.baris = pk.baris.map(r => {
    const salin = r.slice();
    if (iTgl >= 0) salin[iTgl] = normTanggal_(salin[iTgl]);
    if (iPer >= 0) salin[iPer] = normPeriode_(salin[iPer]);
    const s = petaSiswa[String(salin[iSis])] || {};
    return salin.concat([s.NamaSiswa || '-', s.NIS || '-', s.Kelas || '-', petaUser[salin[iCat]] || '-']);
  });
  return pk;
}

function simpanIuranInternal_(sesi, input) {
  const tgl = tanggalSah_(input && input.Tanggal, 'Tanggal', false);
  const idSiswa = teksWajib_(input && input.ID_Siswa, 'Siswa', 30);
  const periode = periodeSah_(input && input.Periode, 'Periode');
  const nominal = angka_(input && input.Nominal, 'Nominal', 1, 1e9, true);
  const ket = teksOpsional_(input && input.Keterangan, 'Keterangan', 500);

  return denganKunci_(() => {
    const siswa = bacaTabel_(SHEETS.SISWA, false).find(s => String(s.ID) === idSiswa);
    if (!siswa) throw new Error('Data siswa tidak ditemukan.');
    if (String(siswa.Status || 'Aktif') !== 'Aktif') throw new Error('Siswa berstatus Nonaktif tidak dapat dicatat iurannya.');
    const katIuran = cariKategoriIuran_();
    const blnKode = periode.replace(/[^0-9A-Z]/g, '').slice(0, 8);
    const noKuitansi = nomorUrutDokumen_('NO_KWT', 'KWT-' + blnKode);
    const kodeTrx = nomorUrutDokumen_('NO_TRX', 'TRX-' + tgl.replace(/-/g, '').slice(0, 6));
    const iuran = tambahBaris_(SHEETS.IURAN, {
      NoKuitansi: noKuitansi,
      Tanggal: tgl,
      ID_Siswa: idSiswa,
      Periode: periode,
      Nominal: nominal,
      StatusBayar: 'Cicil',
      Keterangan: ket,
      ID_Transaksi: '',
      DicatatOleh: sesi.id
    });
    const labelJenis = /-TAMBAHAN$/i.test(periode) ? 'Iuran tambahan ' : 'Kas mingguan ';
    const ketTrx = labelJenis + siswa.NamaSiswa + ' (' + periode + ')' + (ket ? ' - ' + ket : '');
    const trx = tambahBaris_(SHEETS.TRANSAKSI, {
      KodeTransaksi: kodeTrx,
      Tanggal: tgl,
      Jenis: 'Pemasukan',
      ID_Kategori: katIuran.ID,
      Nominal: nominal,
      SaldoSetelah: 0,
      Keterangan: ketTrx,
      BuktiNota: '',
      ReferensiID: iuran.ID,
      DicatatOleh: sesi.id
    });
    ubahBaris_(SHEETS.IURAN, iuran.ID, { ID_Transaksi: trx.ID });
    const statusBaru = hitungUlangStatusIuran_(idSiswa, periode);
    hitungUlangSaldo_();
    catatAudit_(sesi, 'TAMBAH', SHEETS.IURAN.nama, iuran.ID,
      'Catat iuran ' + noKuitansi + ' ' + siswa.NamaSiswa + ' periode ' + periode + ' Rp ' + nominal + ' (otomatis masuk ' + kodeTrx + ')');
    const hasilIuran = Object.assign({}, iuran, {
      Tanggal: tgl,
      Periode: periode,
      ID_Transaksi: trx.ID,
      StatusBayar: statusBaru,
      NamaSiswa: siswa.NamaSiswa,
      NIS: siswa.NIS,
      Kelas: siswa.Kelas,
      NamaPencatat: sesi.nama
    });
    const wajib = kewajibanUntukPeriode_(periode, bacaPengaturan_());
    const totalPer = bacaTabel_(SHEETS.IURAN, true)
      .filter(x => String(x.ID_Siswa) === idSiswa && normPeriode_(x.Periode) === periode)
      .reduce((acc, x) => acc + (Number(x.Nominal) || 0), 0);
    notifTgBayarSiswa_(siswa, hasilIuran, wajib, totalPer);
    return hasilIuran;
  });
}

function simpanIuran(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin', 'Bendahara']);
    return simpanIuranInternal_(sesi, input);
  });
}

function hapusIuran(token, id) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    return denganKunci_(() => {
      const lama = bacaTabel_(SHEETS.IURAN, false).find(r => String(r.ID) === String(id));
      if (!lama) return true;
      const semuaTrx = bacaTabel_(SHEETS.TRANSAKSI, false);
      const trxTerkait = semuaTrx.find(t => String(t.ID) === String(lama.ID_Transaksi) || String(t.ReferensiID) === String(lama.ID));
      if (trxTerkait) hapusBaris_(SHEETS.TRANSAKSI, String(trxTerkait.ID));
      hapusBaris_(SHEETS.IURAN, String(id));
      hitungUlangStatusIuran_(lama.ID_Siswa, lama.Periode);
      hitungUlangSaldo_();
      catatAudit_(sesi, 'HAPUS', SHEETS.IURAN.nama, String(id),
        'Hapus iuran ' + lama.NoKuitansi + ' Rp ' + lama.Nominal + (trxTerkait ? ' beserta transaksi ' + trxTerkait.KodeTransaksi : ''));
      return true;
    });
  });
}

function rekapIuranSiswa(token, periode) {
  return respon_(() => {
    const sesi = cekSesi_(token, null);
    const pengaturan = bacaPengaturan_();
    const per = periodeSah_(periode || pengaturan.periodeAktif, 'Periode');
    const wajib = kewajibanUntukPeriode_(per, pengaturan);
    let siswa = bacaTabel_(SHEETS.SISWA, true).filter(s => String(s.Status || 'Aktif') === 'Aktif');
    if (sesi.role === 'Siswa') siswa = siswa.filter(s => String(s.ID_Pengguna) === sesi.id);
    const iuran = bacaTabel_(SHEETS.IURAN, true).filter(x => normPeriode_(x.Periode) === per);
    const bayarPerSiswa = {};
    iuran.forEach(x => {
      const k = String(x.ID_Siswa);
      bayarPerSiswa[k] = (bayarPerSiswa[k] || 0) + (Number(x.Nominal) || 0);
    });
    let jmlLunas = 0, jmlCicil = 0, jmlBelum = 0, totalTerkumpul = 0;
    const baris = siswa.map(s => {
      const dibayar = bayarPerSiswa[String(s.ID)] || 0;
      const kurang = Math.max(0, wajib - dibayar);
      const status = dibayar >= wajib ? 'Lunas' : (dibayar > 0 ? 'Cicil' : 'Belum Bayar');
      if (status === 'Lunas') jmlLunas++;
      else if (status === 'Cicil') jmlCicil++;
      else jmlBelum++;
      totalTerkumpul += dibayar;
      return {
        ID_Siswa: s.ID, NIS: s.NIS, NamaSiswa: s.NamaSiswa, Kelas: s.Kelas,
        NoHP: sesi.role !== 'Siswa' ? (s.NoHP || '') : '',
        Kewajiban: wajib, Dibayar: dibayar, Kurang: kurang, Status: status
      };
    });
    baris.sort((a, b) => String(a.NamaSiswa).localeCompare(String(b.NamaSiswa)));
    return {
      periode: per, kewajiban: wajib, totalSiswa: baris.length,
      jmlLunas: jmlLunas, jmlCicil: jmlCicil, jmlBelum: jmlBelum,
      totalTerkumpul: totalTerkumpul, totalTarget: baris.length * wajib, baris: baris
    };
  });
}

function detailKuitansi(token, idIuran) {
  return respon_(() => {
    const sesi = cekSesi_(token, null);
    const id = teksWajib_(idIuran, 'ID Iuran', 30);
    const iuran = bacaTabel_(SHEETS.IURAN, true).find(x => String(x.ID) === id);
    if (!iuran) throw new Error('Data pembayaran iuran tidak ditemukan.');
    const siswa = bacaTabel_(SHEETS.SISWA, true).find(s => String(s.ID) === String(iuran.ID_Siswa));
    if (sesi.role === 'Siswa' && (!siswa || String(siswa.ID_Pengguna) !== sesi.id)) {
      throw new Error('Anda tidak memiliki akses ke kuitansi ini.');
    }
    const perIuran = normPeriode_(iuran.Periode);
    const wajib = kewajibanUntukPeriode_(perIuran, bacaPengaturan_());
    const totalPeriode = bacaTabel_(SHEETS.IURAN, true)
      .filter(x => String(x.ID_Siswa) === String(iuran.ID_Siswa) && normPeriode_(x.Periode) === perIuran)
      .reduce((acc, x) => acc + (Number(x.Nominal) || 0), 0);
    const petaUser = petaNama_(SHEETS.PENGGUNA, 'NamaLengkap');
    return {
      judulAplikasi: CONFIG_APP.judul,
      ID: iuran.ID,
      NoKuitansi: iuran.NoKuitansi,
      Tanggal: normTanggal_(iuran.Tanggal),
      Periode: perIuran,
      Nominal: Number(iuran.Nominal) || 0,
      Kewajiban: wajib,
      TotalPeriode: totalPeriode,
      Kurang: Math.max(0, wajib - totalPeriode),
      StatusBayar: totalPeriode >= wajib ? 'Lunas' : 'Cicil',
      Keterangan: iuran.Keterangan || '-',
      NamaSiswa: siswa ? siswa.NamaSiswa : '-',
      NIS: siswa ? siswa.NIS : '-',
      Kelas: siswa ? siswa.Kelas : '-',
      NoHP: siswa ? (siswa.NoHP || '') : '',
      NamaPencatat: petaUser[iuran.DicatatOleh] || '-',
      DicetakPada: teksTanggal_(new Date())
    };
  });
}
// ===== AKHIR BLOK: IURAN_SISWA =====

// ===== BLOK: TRANSAKSI_KAS =====
function daftarTransaksi(token, opsi) {
  return respon_(() => halamanTransaksi_(cekSesi_(token, null), opsi));
}

function halamanTransaksi_(sesi, opsi) {
  opsi = opsi || {};
  const petaKat = petaNama_(SHEETS.KATEGORI, 'NamaKategori');
  const petaUser = petaNama_(SHEETS.PENGGUNA, 'NamaLengkap');
  const saring = b => {
    if (opsi.jenis && String(b.Jenis) !== String(opsi.jenis)) return false;
    if (opsi.kategori && String(b.ID_Kategori) !== String(opsi.kategori)) return false;
    const tgl = normTanggal_(b.Tanggal);
    if (opsi.dari && tgl < String(opsi.dari)) return false;
    if (opsi.sampai && tgl > String(opsi.sampai)) return false;
    return true;
  };
  const pk = halaman_(SHEETS.TRANSAKSI, {
    q: opsi.q, mulai: opsi.mulai, jumlah: opsi.jumlah || 25,
    kolom: ['ID', 'KodeTransaksi', 'Tanggal', 'Jenis', 'ID_Kategori', 'Nominal', 'SaldoSetelah', 'Keterangan', 'BuktiNota', 'ReferensiID', 'DicatatOleh'],
    saring: saring,
    teksCari: (b, h) => [petaKat[b[h.indexOf('ID_Kategori')]] || '', petaUser[b[h.indexOf('DicatatOleh')]] || ''].join(' ')
  });
  const iKat = pk.kolom.indexOf('ID_Kategori'), iCat = pk.kolom.indexOf('DicatatOleh'), iTgl = pk.kolom.indexOf('Tanggal');
  pk.kolom.push('NamaKategori', 'NamaPencatat');
  pk.baris = pk.baris.map(r => {
    const salin = r.slice();
    if (iTgl >= 0) salin[iTgl] = normTanggal_(salin[iTgl]);
    return salin.concat([petaKat[salin[iKat]] || '-', petaUser[salin[iCat]] || '-']);
  });
  return pk;
}

function simpanTransaksiInternal_(sesi, input, gambarId) {
  const tgl = tanggalSah_(input && input.Tanggal, 'Tanggal', false);
  const jenis = pilihanSah_(input && input.Jenis, 'Jenis', ['Pemasukan', 'Pengeluaran']);
  const idKat = teksWajib_(input && input.ID_Kategori, 'Kategori', 30);
  const nominal = angka_(input && input.Nominal, 'Nominal', 1, 1e12, true);
  const ket = teksWajib_(input && input.Keterangan, 'Keterangan', 500);

  return denganKunci_(() => {
    const kat = bacaTabel_(SHEETS.KATEGORI, false).find(k => String(k.ID) === idKat);
    if (!kat) throw new Error('Kategori kas tidak ditemukan.');
    if (String(kat.Status || 'Aktif') !== 'Aktif') throw new Error('Kategori kas berstatus Nonaktif.');
    if (String(kat.Jenis) !== jenis) throw new Error('Kategori tidak sesuai dengan jenis transaksi (' + jenis + ').');
    if (String(kat.NamaKategori).toLowerCase() === NAMA_KATEGORI_IURAN.toLowerCase()) {
      throw new Error('Pembayaran iuran siswa wajib dicatat melalui menu Iuran Siswa agar tidak terjadi transaksi ganda.');
    }
    const kodeTrx = nomorUrutDokumen_('NO_TRX', 'TRX-' + tgl.replace(/-/g, '').slice(0, 6));
    const trx = tambahBaris_(SHEETS.TRANSAKSI, {
      KodeTransaksi: kodeTrx,
      Tanggal: tgl,
      Jenis: jenis,
      ID_Kategori: idKat,
      Nominal: nominal,
      SaldoSetelah: 0,
      Keterangan: ket,
      BuktiNota: gambarId || '',
      ReferensiID: '',
      DicatatOleh: sesi.id
    });
    const saldoAkhir = hitungUlangSaldo_();
    const terbaru = bacaTabel_(SHEETS.TRANSAKSI, true).find(x => String(x.ID) === String(trx.ID)) || trx;
    catatAudit_(sesi, 'TAMBAH', SHEETS.TRANSAKSI.nama, trx.ID,
      'Catat ' + jenis + ' ' + kodeTrx + ' (' + kat.NamaKategori + ') Rp ' + nominal + ' - ' + ket.slice(0, 80));
    const hasilTrx = Object.assign({}, terbaru, {
      Tanggal: tgl,
      SaldoSetelah: Number(terbaru.SaldoSetelah || saldoAkhir),
      NamaKategori: kat.NamaKategori,
      NamaPencatat: sesi.nama
    });
    if (jenis === 'Pengeluaran') {
      notifTgPengeluaran_(hasilTrx, kat.NamaKategori, sesi.nama, saldoAkhir);
      const peng = bacaPengaturan_();
      if (saldoAkhir < peng.batasSaldoMin) notifTgKasKurang_(saldoAkhir, peng);
    }
    return hasilTrx;
  });
}

function simpanTransaksi(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin', 'Bendahara']);
    const tgl = tanggalSah_(input && input.Tanggal, 'Tanggal', false);
    const jenis = pilihanSah_(input && input.Jenis, 'Jenis', ['Pemasukan', 'Pengeluaran']);
    const idKat = teksWajib_(input && input.ID_Kategori, 'Kategori', 30);
    angka_(input && input.Nominal, 'Nominal', 1, 1e12, true);
    teksWajib_(input && input.Keterangan, 'Keterangan', 500);
    const kat = bacaTabel_(SHEETS.KATEGORI, true).find(k => String(k.ID) === idKat);
    if (!kat || String(kat.Status || 'Aktif') !== 'Aktif') throw new Error('Kategori kas tidak valid atau nonaktif.');
    if (String(kat.Jenis) !== jenis) throw new Error('Kategori tidak sesuai dengan jenis transaksi (' + jenis + ').');
    if (String(kat.NamaKategori).toLowerCase() === NAMA_KATEGORI_IURAN.toLowerCase()) {
      throw new Error('Pembayaran iuran siswa wajib dicatat melalui menu Iuran Siswa agar tidak terjadi transaksi ganda.');
    }
    const gambarBaru = input && input.BuktiNota && typeof input.BuktiNota === 'object'
      ? simpanGambar_(input.BuktiNota, 'nota_' + tgl, sesi) : '';
    try {
      return simpanTransaksiInternal_(sesi, input, gambarBaru);
    } catch (e) {
      if (gambarBaru) buangGambar_(gambarBaru);
      throw e;
    }
  });
}

function hapusTransaksi(token, id) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    return denganKunci_(() => {
      const lama = bacaTabel_(SHEETS.TRANSAKSI, false).find(r => String(r.ID) === String(id));
      if (!lama) return true;
      if (String(lama.ReferensiID || '').trim()) {
        throw new Error('Transaksi ini berasal dari Iuran Siswa. Hapus melalui menu Iuran Siswa agar data tetap sinkron.');
      }
      hapusBaris_(SHEETS.TRANSAKSI, String(id));
      hitungUlangSaldo_();
      if (lama.BuktiNota) buangGambar_(lama.BuktiNota);
      catatAudit_(sesi, 'HAPUS', SHEETS.TRANSAKSI.nama, String(id),
        'Hapus ' + lama.Jenis + ' ' + lama.KodeTransaksi + ' Rp ' + lama.Nominal);
      return true;
    });
  });
}
// ===== AKHIR BLOK: TRANSAKSI_KAS =====

const NAMA_BULAN_ID_ = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function namaBulanSingkat_(ym) {
  const m = String(ym || '').match(/^(\d{4})-(0[1-9]|1[0-2])$/);
  if (!m) return String(ym || '-');
  return NAMA_BULAN_ID_[Number(m[2]) - 1] + ' ' + m[1];
}

function daftarBulanDipantau_(peng, semuaIuran, bulanFilter) {
  const aktif = String((peng && peng.bulanAktif) || hariIni_().slice(0, 7)).slice(0, 7);
  if (bulanFilter && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(bulanFilter).trim())) {
    return [String(bulanFilter).trim()];
  }
  let mulai = (peng && peng.bulanMulaiKas && /^\d{4}-(0[1-9]|1[0-2])$/.test(peng.bulanMulaiKas) && peng.bulanMulaiKas <= aktif)
    ? peng.bulanMulaiKas : '';
  if (!mulai && Array.isArray(semuaIuran)) {
    semuaIuran.forEach(x => {
      const m = normPeriode_(x.Periode).match(/^(\d{4}-(0[1-9]|1[0-2]))-M[1-4]$/);
      if (m && m[1] <= aktif && (!mulai || m[1] < mulai)) mulai = m[1];
    });
  }
  if (!mulai) mulai = aktif;
  const hasil = [];
  const pA = mulai.split('-').map(Number);
  const pB = aktif.split('-').map(Number);
  let y = pA[0], mo = pA[1];
  while (y < pB[0] || (y === pB[0] && mo <= pB[1])) {
    hasil.push(y + '-' + String(mo).padStart(2, '0'));
    mo++;
    if (mo > 12) { mo = 1; y++; }
    if (hasil.length > 24) break;
  }
  return hasil.length > 12 ? hasil.slice(-12) : (hasil.length ? hasil : [aktif]);
}

function ringkasRentangMinggu_(nums) {
  if (!nums || !nums.length) return '-';
  const urut = nums.slice().sort((a, b) => a - b);
  const hasil = [];
  let awal = urut[0], akhir = urut[0];
  for (let i = 1; i < urut.length; i++) {
    if (urut[i] === akhir + 1) { akhir = urut[i]; }
    else { hasil.push(awal === akhir ? String(awal) : (awal + '–' + akhir)); awal = akhir = urut[i]; }
  }
  hasil.push(awal === akhir ? String(awal) : (awal + '–' + akhir));
  return 'Minggu ' + hasil.join(', ');
}

function hitungTunggakanMultiBulan_(pengaturan, siswaAktif, semuaIuran, bulanFilter) {
  const peng = pengaturan || bacaPengaturan_();
  const wajib = Number(peng.kewajibanIuran) || 5000;
  const siswa = siswaAktif || bacaTabel_(SHEETS.SISWA, true).filter(s => String(s.Status || 'Aktif') === 'Aktif');
  const iuran = semuaIuran || bacaTabel_(SHEETS.IURAN, true);
  const bulanList = daftarBulanDipantau_(peng, iuran, bulanFilter);
  const setBulan = {};
  bulanList.forEach(b => { setBulan[b] = true; });
  const peta = {};
  iuran.forEach(x => {
    const m = normPeriode_(x.Periode).match(/^(\d{4}-\d{2})-M([1-4])$/);
    if (!m || !setBulan[m[1]]) return;
    const id = String(x.ID_Siswa), bln = m[1], mg = Number(m[2]);
    if (!peta[id]) peta[id] = {};
    if (!peta[id][bln]) peta[id][bln] = { 1: 0, 2: 0, 3: 0, 4: 0 };
    peta[id][bln][mg] += Number(x.Nominal) || 0;
  });
  const daftar = [];
  let totalTunggakanSemua = 0;
  const multi = bulanList.length > 1;
  siswa.forEach(s => {
    const id = String(s.ID);
    const bayarSiswa = peta[id] || {};
    let totalDibayar = 0, totalKurang = 0;
    const rincianBulan = [];
    const potonganLabel = [];
    bulanList.forEach(bln => {
      const bm = bayarSiswa[bln] || { 1: 0, 2: 0, 3: 0, 4: 0 };
      const belumM = [];
      let kurangBln = 0, dibayarBln = 0;
      [1, 2, 3, 4].forEach(mg => {
        const b = bm[mg] || 0;
        const k = Math.max(0, wajib - b);
        dibayarBln += b;
        if (k > 0) { belumM.push(mg); kurangBln += k; }
      });
      totalDibayar += dibayarBln;
      totalKurang += kurangBln;
      if (kurangBln > 0) {
        const lblM = ringkasRentangMinggu_(belumM);
        const lblB = namaBulanSingkat_(bln);
        rincianBulan.push({ bulan: bln, labelBulan: lblB, mingguBelum: belumM, labelMinggu: lblM, dibayar: dibayarBln, kurang: kurangBln });
        potonganLabel.push(multi ? (lblB + ' (' + lblM + ')') : lblM);
      }
    });
    if (totalKurang > 0) {
      totalTunggakanSemua += totalKurang;
      daftar.push({
        ID: s.ID, NIS: s.NIS, NamaSiswa: s.NamaSiswa, Kelas: s.Kelas, NoHP: s.NoHP || '',
        Dibayar: totalDibayar, Target: wajib * 4 * bulanList.length, Kurang: totalKurang,
        LabelMingguBelum: potonganLabel.join(', '),
        RincianBulan: rincianBulan,
        Status: totalDibayar > 0 ? 'Cicil' : 'Belum Bayar'
      });
    }
  });
  const labelRentang = multi
    ? (namaBulanSingkat_(bulanList[0]) + ' – ' + namaBulanSingkat_(bulanList[bulanList.length - 1]))
    : namaBulanSingkat_(bulanList[0]);
  return {
    bulanList: bulanList,
    labelRentang: labelRentang,
    multiBulan: multi,
    kewajibanPerMinggu: wajib,
    targetTotalPerSiswa: wajib * 4 * bulanList.length,
    totalSiswa: siswa.length,
    jmlLunasPenuh: siswa.length - daftar.length,
    jmlMenunggak: daftar.length,
    totalTunggakanSemua: totalTunggakanSemua,
    daftar: daftar
  };
}

function hitungTunggakanBulan_(bulan, pengaturan, siswaAktif, semuaIuran) {
  return hitungTunggakanMultiBulan_(pengaturan, siswaAktif, semuaIuran, bulan);
}

// ===== BLOK: DASHBOARD_DAN_LAPORAN =====
function ringkasanDashboard(token) {
  return respon_(() => hitungRingkasanDashboard_(cekSesi_(token, null)));
}

function hitungRingkasanDashboard_(sesi) {
  const pengaturan = bacaPengaturan_();
  const bulanIni = pengaturan.bulanAktif;
  const mingguIni = pengaturan.periodeAktif;
  const periodeTambahan = bulanIni + '-TAMBAHAN';
  const semuaTrx = bacaTabel_(SHEETS.TRANSAKSI, true);
  const petaKat = petaNama_(SHEETS.KATEGORI, 'NamaKategori');
  let totalMasuk = 0, totalKeluar = 0, masukBulan = 0, keluarBulan = 0;
  const perBulan = {}, keluarKatMap = {};
  semuaTrx.forEach(t => {
    const nom = Number(t.Nominal) || 0;
    const tgl = String(t.Tanggal).slice(0, 10);
    const bln = tgl.slice(0, 7);
    if (!perBulan[bln]) perBulan[bln] = { masuk: 0, keluar: 0 };
    if (String(t.Jenis) === 'Pemasukan') {
      totalMasuk += nom;
      perBulan[bln].masuk += nom;
      if (bln === bulanIni) masukBulan += nom;
    } else {
      totalKeluar += nom;
      perBulan[bln].keluar += nom;
      if (bln === bulanIni) {
        keluarBulan += nom;
        const namaK = petaKat[t.ID_Kategori] || 'Lainnya';
        keluarKatMap[namaK] = (keluarKatMap[namaK] || 0) + nom;
      }
    }
  });
  const pengeluaranPerKategori = Object.keys(keluarKatMap)
    .map(nama => ({
      nama: nama,
      total: keluarKatMap[nama],
      persen: keluarBulan > 0 ? Math.round((keluarKatMap[nama] / keluarBulan) * 100) : 0
    }))
    .sort((a, b) => b.total - a.total);
  const saldoSaatIni = pengaturan.saldoAwal + totalMasuk - totalKeluar;
  const kasKurang = saldoSaatIni < pengaturan.batasSaldoMin;
  const selisihKasKurang = Math.max(0, pengaturan.batasSaldoMin - saldoSaatIni);

  const labelBulan = [], dataMasuk = [], dataKeluar = [];
  const skrg = new Date();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(skrg.getFullYear(), skrg.getMonth() - i, 1);
    const bln = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
    labelBulan.push(bln);
    dataMasuk.push(perBulan[bln] ? perBulan[bln].masuk : 0);
    dataKeluar.push(perBulan[bln] ? perBulan[bln].keluar : 0);
  }

  const semuaSiswa = bacaTabel_(SHEETS.SISWA, true).filter(s => String(s.Status || 'Aktif') === 'Aktif');
  const semuaIuran = bacaTabel_(SHEETS.IURAN, true);
  const bayarMinggu = {}, bayarTambahan = {};
  semuaIuran.forEach(x => {
    const p = normPeriode_(x.Periode);
    const k = String(x.ID_Siswa);
    if (p === mingguIni) bayarMinggu[k] = (bayarMinggu[k] || 0) + (Number(x.Nominal) || 0);
    if (p === periodeTambahan) bayarTambahan[k] = (bayarTambahan[k] || 0) + (Number(x.Nominal) || 0);
  });

  const tunggakanBulan = hitungTunggakanMultiBulan_(pengaturan, semuaSiswa, semuaIuran, null);
  let jmlLunas = 0, jmlBelumLunas = 0;
  const belumLunas = [];
  semuaSiswa.forEach(s => {
    const dibayar = bayarMinggu[String(s.ID)] || 0;
    if (dibayar >= pengaturan.kewajibanIuran) jmlLunas++;
    else jmlBelumLunas++;
  });
  if (sesi.role !== 'Siswa') {
    tunggakanBulan.daftar.slice(0, 35).forEach(x => {
      belumLunas.push({
        ID: x.ID, NIS: x.NIS, NamaSiswa: x.NamaSiswa, Kelas: x.Kelas, NoHP: x.NoHP || '',
        Dibayar: x.Dibayar, Target: x.Target, Kurang: x.Kurang,
        LabelMingguBelum: x.LabelMingguBelum, RincianBulan: x.RincianBulan,
        Status: x.Status
      });
    });
  }

  let statusPribadi = null;
  if (sesi.role === 'Siswa') {
    const own = semuaSiswa.find(s => String(s.ID_Pengguna) === sesi.id);
    if (own) {
      const dibayar = bayarMinggu[String(own.ID)] || 0;
      const dibayarTamb = bayarTambahan[String(own.ID)] || 0;
      const tPribadi = tunggakanBulan.daftar.find(x => String(x.ID) === String(own.ID)) || null;
      statusPribadi = {
        tertaut: true, NamaSiswa: own.NamaSiswa, NIS: own.NIS, Kelas: own.Kelas,
        periode: mingguIni, kewajiban: pengaturan.kewajibanIuran, dibayar: dibayar,
        kurang: Math.max(0, pengaturan.kewajibanIuran - dibayar),
        status: dibayar >= pengaturan.kewajibanIuran ? 'Lunas' : (dibayar > 0 ? 'Cicil' : 'Belum Bayar'),
        tunggakanBulanKurang: tPribadi ? tPribadi.Kurang : 0,
        tunggakanMingguLabel: tPribadi ? tPribadi.LabelMingguBelum : 'Lunas semua (Minggu 1–4)',
        periodeTambahan: periodeTambahan,
        kewajibanTambahan: pengaturan.nominalIuranTambahan,
        dibayarTambahan: dibayarTamb,
        kurangTambahan: Math.max(0, pengaturan.nominalIuranTambahan - dibayarTamb),
        statusTambahan: dibayarTamb >= pengaturan.nominalIuranTambahan ? 'Lunas' : (dibayarTamb > 0 ? 'Cicil' : 'Belum Bayar')
      };
    } else {
      statusPribadi = { tertaut: false, periode: mingguIni, kewajiban: pengaturan.kewajibanIuran };
    }
  }

  return {
    bulanIni: bulanIni,
    mingguIni: mingguIni,
    periodeTambahan: periodeTambahan,
    saldoAwal: pengaturan.saldoAwal,
    kewajibanIuran: pengaturan.kewajibanIuran,
    batasSaldoMin: pengaturan.batasSaldoMin,
    nominalIuranTambahan: pengaturan.nominalIuranTambahan,
    kasKurang: kasKurang,
    selisihKasKurang: selisihKasKurang,
    saldoSaatIni: saldoSaatIni,
    totalMasuk: totalMasuk,
    totalKeluar: totalKeluar,
    masukBulan: masukBulan,
    keluarBulan: keluarBulan,
    totalSiswa: semuaSiswa.length,
    jmlLunas: jmlLunas,
    jmlBelumLunas: jmlBelumLunas,
    jmlMenunggakBulan: tunggakanBulan.jmlMenunggak,
    totalTunggakanBulan: tunggakanBulan.totalTunggakanSemua,
    labelRentangTunggakan: tunggakanBulan.labelRentang,
    bulanDipantau: tunggakanBulan.bulanList,
    belumLunas: belumLunas,
    statusPribadi: statusPribadi,
    pengeluaranPerKategori: pengeluaranPerKategori,
    grafik: { label: labelBulan, masuk: dataMasuk, keluar: dataKeluar }
  };
}

function laporanKas(token, opsi) {
  return respon_(() => {
    cekSesi_(token, ['Admin', 'Guru', 'Bendahara']);
    opsi = opsi || {};
    const mode = pilihanSah_(opsi.mode || 'bulanan', 'Mode Laporan', ['harian', 'bulanan', 'tahunan']);
    const hari = hariIni_();
    let kunciPeriode = '', labelPeriode = '', batasAwal = '', batasAkhir = '';
    if (mode === 'harian') {
      kunciPeriode = tanggalSah_(opsi.tanggal || hari, 'Tanggal', true);
      labelPeriode = 'Harian (' + kunciPeriode + ')';
      batasAwal = kunciPeriode; batasAkhir = kunciPeriode;
    } else if (mode === 'bulanan') {
      kunciPeriode = periodeSah_(opsi.periode || hari.slice(0, 7), 'Bulan');
      labelPeriode = 'Bulanan (' + kunciPeriode + ')';
      batasAwal = kunciPeriode + '-01'; batasAkhir = kunciPeriode + '-31';
    } else {
      const thn = String(opsi.tahun || hari.slice(0, 4)).trim();
      if (!/^\d{4}$/.test(thn)) throw new Error('Tahun harus 4 digit (contoh 2026).');
      kunciPeriode = thn;
      labelPeriode = 'Tahunan (' + thn + ')';
      batasAwal = thn + '-01-01'; batasAkhir = thn + '-12-31';
    }

    const pengaturan = bacaPengaturan_();
    const petaKat = petaNama_(SHEETS.KATEGORI, 'NamaKategori');
    const petaUser = petaNama_(SHEETS.PENGGUNA, 'NamaLengkap');
    const semua = bacaTabel_(SHEETS.TRANSAKSI, true);

    let saldoSebelum = pengaturan.saldoAwal;
    let totalMasuk = 0, totalKeluar = 0;
    const perKategori = {};
    const cocok = [];

    semua.forEach(t => {
      const tgl = String(t.Tanggal).slice(0, 10);
      const nom = Number(t.Nominal) || 0;
      if (tgl < batasAwal) {
        saldoSebelum += String(t.Jenis) === 'Pemasukan' ? nom : -nom;
      } else if (tgl >= batasAwal && tgl <= batasAkhir) {
        const namaKat = petaKat[t.ID_Kategori] || '-';
        if (String(t.Jenis) === 'Pemasukan') totalMasuk += nom; else totalKeluar += nom;
        const kKat = t.Jenis + '|' + namaKat;
        if (!perKategori[kKat]) perKategori[kKat] = { Jenis: t.Jenis, Kategori: namaKat, Jumlah: 0, Total: 0 };
        perKategori[kKat].Jumlah++;
        perKategori[kKat].Total += nom;
        cocok.push({
          ID: t.ID, KodeTransaksi: t.KodeTransaksi, Tanggal: tgl, Jenis: t.Jenis,
          NamaKategori: namaKat, Nominal: nom, SaldoSetelah: Number(t.SaldoSetelah) || 0,
          Keterangan: t.Keterangan, NamaPencatat: petaUser[t.DicatatOleh] || '-',
          Dibuat: String(t.Dibuat || '')
        });
      }
    });

    cocok.sort((a, b) => {
      const ka = a.Tanggal + '|' + a.Dibuat + '|' + a.ID;
      const kb = b.Tanggal + '|' + b.Dibuat + '|' + b.ID;
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });

    return {
      judulAplikasi: CONFIG_APP.judul,
      mode: mode,
      periode: kunciPeriode,
      labelPeriode: labelPeriode,
      saldoAwalPeriode: saldoSebelum,
      totalMasuk: totalMasuk,
      totalKeluar: totalKeluar,
      saldoAkhirPeriode: saldoSebelum + totalMasuk - totalKeluar,
      jumlahTransaksi: cocok.length,
      perKategori: Object.values(perKategori).sort((a, b) => b.Total - a.Total),
      transaksi: cocok.slice(0, 500),
      terpotong: cocok.length > 500,
      dicetakPada: teksTanggal_(new Date())
    };
  });
}
// ===== AKHIR BLOK: DASHBOARD_DAN_LAPORAN =====
