// ===== BLOK: IURAN_SISWA =====
function nomorUrutDokumen_(kunci, awalan) {
  const props = PropertiesService.getScriptProperties();
  const n = Number(props.getProperty(kunci) || 0) + 1;
  props.setProperty(kunci, String(n));
  return awalan + '-' + String(n).padStart(4, '0');
}

function namaPencatatDariId_(idCat, petaUser) {
  const k = String(idCat || '').trim();
  if (!k) return '-';
  if (petaUser && petaUser[k]) return petaUser[k];
  if (k.indexOf('TG:') === 0) return 'Telegram (' + k.slice(3) + ')';
  return k;
}

function tambahSatuBulan_(ym) {
  const p = String(ym || '').split('-').map(Number);
  if (p.length !== 2 || !p[0] || !p[1]) return hariIni_().slice(0, 7);
  let y = p[0], m = p[1] + 1;
  if (m > 12) { m = 1; y++; }
  return y + '-' + String(m).padStart(2, '0');
}

function uraiDaftarPeriode_(rawPeriode, peng) {
  const p = peng || bacaPengaturan_();
  const blnAktif = String(p.bulanAktif || hariIni_().slice(0, 7));
  const raw = String(rawPeriode === null || rawPeriode === undefined ? '' : rawPeriode).trim().toUpperCase();
  if (!raw || raw === 'AUTO' || raw === 'OTOMATIS') {
    return { auto: true, daftar: [] };
  }
  const hasil = [];
  const sudah = {};
  const tambah = per => {
    const sah = periodeSah_(per, 'Periode');
    if (!sudah[sah]) {
      sudah[sah] = true;
      hasil.push(sah);
    }
  };
  const ekspansiBulan = ym => {
    for (let w = 1; w <= 4; w++) tambah(ym + '-M' + w);
  };
  const bagian = raw.split(/[,;]+/).map(s => s.trim()).filter(Boolean);
  for (let i = 0; i < bagian.length; i++) {
    const token = bagian[i];
    // Rentang bulan: YYYY-MM..YYYY-MM atau YYYY-MM s/d YYYY-MM
    let m = token.match(/^(\d{4}-(0[1-9]|1[0-2]))\s*(?:\.\.|S\/D|SD|TO)\s*(\d{4}-(0[1-9]|1[0-2]))$/);
    if (m) {
      let cur = m[1], akhir = m[3];
      if (cur > akhir) throw new Error('Rentang bulan tidak valid: ' + cur + ' lebih besar dari ' + akhir + '.');
      let hitung = 0;
      while (cur <= akhir && hitung < 12) {
        ekspansiBulan(cur);
        cur = tambahSatuBulan_(cur);
        hitung++;
      }
      continue;
    }
    // Rentang minggu penuh: YYYY-MM-M1..YYYY-MM-M4
    m = token.match(/^(\d{4}-(0[1-9]|1[0-2]))-M([1-4])\s*(?:\.\.|S\/D|SD|TO)\s*(\d{4}-(0[1-9]|1[0-2]))-M([1-4])$/);
    if (m) {
      let curB = m[1], curW = Number(m[3]);
      const akhB = m[4], akhW = Number(m[5]);
      if (curB > akhB || (curB === akhB && curW > akhW)) {
        throw new Error('Rentang minggu tidak valid: awal melebihi akhir.');
      }
      let guard = 0;
      while ((curB < akhB || (curB === akhB && curW <= akhW)) && guard < 48) {
        tambah(curB + '-M' + curW);
        curW++;
        if (curW > 4) { curW = 1; curB = tambahSatuBulan_(curB); }
        guard++;
      }
      continue;
    }
    // Rentang minggu dalam bulan sama: YYYY-MM-M1..M4 atau YYYY-MM-M1-M4
    m = token.match(/^(\d{4}-(0[1-9]|1[0-2]))-M([1-4])\s*(?:\.\.|-|S\/D|SD)\s*M?([1-4])$/);
    if (m) {
      const b = m[1], w1 = Number(m[3]), w2 = Number(m[4]);
      if (w1 > w2) throw new Error('Rentang minggu tidak valid (M' + w1 + '..M' + w2 + ').');
      for (let w = w1; w <= w2; w++) tambah(b + '-M' + w);
      continue;
    }
    // Shorthand minggu bulan aktif: M1..M4 atau M1-M3 atau M2
    m = token.match(/^M([1-4])\s*(?:\.\.|-|S\/D|SD)\s*M?([1-4])$/);
    if (m) {
      const w1 = Number(m[1]), w2 = Number(m[2]);
      if (w1 > w2) throw new Error('Rentang minggu tidak valid (M' + w1 + '..M' + w2 + ').');
      for (let w = w1; w <= w2; w++) tambah(blnAktif + '-M' + w);
      continue;
    }
    m = token.match(/^M([1-5])$/);
    if (m) { tambah(blnAktif + '-M' + m[1]); continue; }
    if (token === 'TAMBAHAN') { tambah(blnAktif + '-TAMBAHAN'); continue; }
    // Satu bulan penuh: YYYY-MM -> M1..M4
    if (/^\d{4}-(0[1-9]|1[0-2])$/.test(token)) {
      ekspansiBulan(token);
      continue;
    }
    // Periode standar tunggal: YYYY-MM-M# atau YYYY-MM-TAMBAHAN
    tambah(token);
  }
  if (!hasil.length) throw new Error('Periode pembayaran tidak valid.');
  if (hasil.length > 48) throw new Error('Maksimal 48 periode (12 bulan) dalam satu kali pencatatan.');
  return { auto: false, daftar: hasil };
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
      return [s.NamaSiswa || '', s.NIS || '', s.Kelas || '', namaPencatatDariId_(b[h.indexOf('DicatatOleh')], petaUser)].join(' ');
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
    return salin.concat([s.NamaSiswa || '-', s.NIS || '-', s.Kelas || '-', namaPencatatDariId_(salin[iCat], petaUser)]);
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

function simpanIuranMultiPeriode_(sesi, input, opsiTambahan) {
  const tgl = tanggalSah_(input && input.Tanggal, 'Tanggal', false);
  const idSiswa = teksWajib_(input && input.ID_Siswa, 'Siswa', 30);
  const nominalTotal = angka_(input && input.Nominal, 'Nominal', 1, 1e9, true);
  const ket = teksOpsional_(input && input.Keterangan, 'Keterangan', 500);
  const peng = bacaPengaturan_();
  const urai = uraiDaftarPeriode_(input && input.Periode, peng);

  // Jika hanya 1 periode eksplisit, pakai jalur standar agar 100% identik
  if (!urai.auto && urai.daftar.length === 1) {
    const satu = simpanIuranInternal_(sesi, {
      Tanggal: tgl, ID_Siswa: idSiswa, Periode: urai.daftar[0], Nominal: nominalTotal, Keterangan: ket
    });
    const tSetelah = hitungTunggakanMultiBulan_(peng, null, null, null);
    const sT = tSetelah.daftar.find(x => String(x.ID) === String(idSiswa)) || null;
    return {
      ID_Siswa: idSiswa,
      NamaSiswa: satu.NamaSiswa,
      NIS: satu.NIS,
      Kelas: satu.Kelas,
      Tanggal: tgl,
      TotalNominal: nominalTotal,
      JumlahPeriode: 1,
      NamaPencatat: sesi.nama,
      Rincian: [{
        ID: satu.ID, NoKuitansi: satu.NoKuitansi, Periode: satu.Periode,
        Nominal: satu.Nominal, StatusBayar: satu.StatusBayar, ID_Transaksi: satu.ID_Transaksi
      }],
      SisaTunggakanSetelah: sT ? sT.Kurang : 0,
      LabelTunggakanSetelah: sT ? sT.LabelMingguBelum : 'Lunas semua'
    };
  }

  return denganKunci_(() => {
    const siswa = bacaTabel_(SHEETS.SISWA, false).find(s => String(s.ID) === idSiswa);
    if (!siswa) throw new Error('Data siswa tidak ditemukan.');
    if (String(siswa.Status || 'Aktif') !== 'Aktif') throw new Error('Siswa berstatus Nonaktif tidak dapat dicatat iurannya.');
    const katIuran = cariKategoriIuran_();
    const semuaIuran = bacaTabel_(SHEETS.IURAN, false);
    const bayarLama = {};
    semuaIuran.forEach(x => {
      if (String(x.ID_Siswa) !== idSiswa) return;
      const p = normPeriode_(x.Periode);
      bayarLama[p] = (bayarLama[p] || 0) + (Number(x.Nominal) || 0);
    });

    const alokasi = [];
    let sisa = nominalTotal;

    if (urai.auto) {
      const bulanDipantau = daftarBulanDipantau_(peng, semuaIuran, null);
      const kandidat = [];
      bulanDipantau.forEach(b => {
        for (let w = 1; w <= 4; w++) kandidat.push(b + '-M' + w);
      });
      // Tambahkan hingga 12 bulan ke depan bila nominal melebihi tunggakan berjalan
      let blnLanjut = bulanDipantau[bulanDipantau.length - 1] || peng.bulanAktif;
      for (let m = 0; m < 12; m++) {
        blnLanjut = tambahSatuBulan_(blnLanjut);
        for (let w = 1; w <= 4; w++) kandidat.push(blnLanjut + '-M' + w);
      }
      for (let i = 0; i < kandidat.length && sisa > 0; i++) {
        const per = kandidat[i];
        const wajib = kewajibanUntukPeriode_(per, peng);
        const kurang = Math.max(0, wajib - (bayarLama[per] || 0));
        if (kurang <= 0) continue;
        const potong = Math.min(sisa, kurang);
        alokasi.push({ periode: per, nominal: potong });
        bayarLama[per] = (bayarLama[per] || 0) + potong;
        sisa -= potong;
        if (alokasi.length >= 48) break;
      }
      if (sisa > 0) {
        if (alokasi.length) alokasi[alokasi.length - 1].nominal += sisa;
        else alokasi.push({ periode: peng.periodeAktif, nominal: sisa });
        sisa = 0;
      }
    } else {
      const daftar = urai.daftar;
      for (let i = 0; i < daftar.length && sisa > 0; i++) {
        const per = daftar[i];
        const wajib = kewajibanUntukPeriode_(per, peng);
        const kurang = Math.max(0, wajib - (bayarLama[per] || 0));
        if (kurang > 0) {
          const potong = Math.min(sisa, kurang);
          alokasi.push({ periode: per, nominal: potong });
          bayarLama[per] = (bayarLama[per] || 0) + potong;
          sisa -= potong;
        }
      }
      if (sisa > 0) {
        if (alokasi.length) {
          alokasi[alokasi.length - 1].nominal += sisa;
        } else {
          // Semua periode yang dipilih sudah lunas sebelumnya -> catat pada periode terakhir yang dipilih
          alokasi.push({ periode: daftar[daftar.length - 1], nominal: sisa });
        }
        sisa = 0;
      }
    }

    const rincian = [];
    for (let i = 0; i < alokasi.length; i++) {
      const item = alokasi[i];
      const periode = item.periode;
      const nom = item.nominal;
      const blnKode = periode.replace(/[^0-9A-Z]/g, '').slice(0, 8);
      const noKuitansi = nomorUrutDokumen_('NO_KWT', 'KWT-' + blnKode);
      const kodeTrx = nomorUrutDokumen_('NO_TRX', 'TRX-' + tgl.replace(/-/g, '').slice(0, 6));
      const iuran = tambahBaris_(SHEETS.IURAN, {
        NoKuitansi: noKuitansi,
        Tanggal: tgl,
        ID_Siswa: idSiswa,
        Periode: periode,
        Nominal: nom,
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
        Nominal: nom,
        SaldoSetelah: 0,
        Keterangan: ketTrx,
        BuktiNota: '',
        ReferensiID: iuran.ID,
        DicatatOleh: sesi.id
      });
      ubahBaris_(SHEETS.IURAN, iuran.ID, { ID_Transaksi: trx.ID });
      const statusBaru = hitungUlangStatusIuran_(idSiswa, periode);
      rincian.push({
        ID: iuran.ID,
        NoKuitansi: noKuitansi,
        Periode: periode,
        Nominal: nom,
        StatusBayar: statusBaru,
        ID_Transaksi: trx.ID
      });
    }

    hitungUlangSaldo_();
    const labelRingkas = rincian.map(r => r.Periode).join(', ');
    catatAudit_(sesi, 'TAMBAH', SHEETS.IURAN.nama, rincian[0].ID,
      'Catat iuran multi-periode ' + siswa.NamaSiswa + ' (' + rincian.length + ' periode: ' + labelRingkas + ') total Rp ' + nominalTotal);

    const tSetelah = hitungTunggakanMultiBulan_(peng, null, null, null);
    const sT = tSetelah.daftar.find(x => String(x.ID) === String(idSiswa)) || null;
    const hasil = {
      ID_Siswa: idSiswa,
      NamaSiswa: siswa.NamaSiswa,
      NIS: siswa.NIS,
      Kelas: siswa.Kelas,
      Tanggal: tgl,
      TotalNominal: nominalTotal,
      JumlahPeriode: rincian.length,
      NamaPencatat: sesi.nama,
      Rincian: rincian,
      SisaTunggakanSetelah: sT ? sT.Kurang : 0,
      LabelTunggakanSetelah: sT ? sT.LabelMingguBelum : 'Lunas semua'
    };
    if (!(opsiTambahan && opsiTambahan.tanpaNotif) && typeof notifTgBayarMulti_ === 'function') {
      notifTgBayarMulti_(siswa, hasil);
    }
    return hasil;
  });
}

function simpanIuranMulti(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin', 'Bendahara']);
    return simpanIuranMultiPeriode_(sesi, input);
  });
}

function hapusIuranInternal_(sesi, id) {
  return denganKunci_(() => {
    const lama = bacaTabel_(SHEETS.IURAN, false).find(r => String(r.ID) === String(id));
    if (!lama) return null;
    const semuaTrx = bacaTabel_(SHEETS.TRANSAKSI, false);
    const trxTerkait = semuaTrx.find(t => String(t.ID) === String(lama.ID_Transaksi) || String(t.ReferensiID) === String(lama.ID));
    if (trxTerkait) hapusBaris_(SHEETS.TRANSAKSI, String(trxTerkait.ID));
    hapusBaris_(SHEETS.IURAN, String(id));
    hitungUlangStatusIuran_(lama.ID_Siswa, lama.Periode);
    hitungUlangSaldo_();
    catatAudit_(sesi, 'HAPUS', SHEETS.IURAN.nama, String(id),
      'Hapus iuran ' + lama.NoKuitansi + ' Rp ' + lama.Nominal + (trxTerkait ? ' beserta transaksi ' + trxTerkait.KodeTransaksi : ''));
    return { iuran: lama, transaksi: trxTerkait || null };
  });
}

function hapusIuran(token, id) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    hapusIuranInternal_(sesi, id);
    return true;
  });
}

function hapusBanyakIuran(token, ids) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    if (!Array.isArray(ids) || !ids.length) throw new Error('Pilih minimal 1 data iuran untuk dihapus.');
    const unik = Array.from(new Set(ids.map(x => String(x || '').trim()).filter(Boolean)));
    if (unik.length > 50) throw new Error('Maksimal 50 data dalam satu kali penghapusan.');
    return denganKunci_(() => {
      const semuaIuran = bacaTabel_(SHEETS.IURAN, false);
      const semuaTrx = bacaTabel_(SHEETS.TRANSAKSI, false);
      const pasangan = {};
      let terhapus = 0;
      const kodeTerhapus = [];
      unik.forEach(id => {
        const lama = semuaIuran.find(r => String(r.ID) === id);
        if (!lama) return;
        const trxTerkait = semuaTrx.find(t => String(t.ID) === String(lama.ID_Transaksi) || String(t.ReferensiID) === String(lama.ID));
        if (trxTerkait) hapusBaris_(SHEETS.TRANSAKSI, String(trxTerkait.ID));
        hapusBaris_(SHEETS.IURAN, id);
        pasangan[String(lama.ID_Siswa) + '|' + normPeriode_(lama.Periode)] = { idSiswa: lama.ID_Siswa, periode: normPeriode_(lama.Periode) };
        kodeTerhapus.push(lama.NoKuitansi || id);
        terhapus++;
      });
      Object.keys(pasangan).forEach(k => hitungUlangStatusIuran_(pasangan[k].idSiswa, pasangan[k].periode));
      const saldoBaru = hitungUlangSaldo_();
      if (terhapus > 0) {
        catatAudit_(sesi, 'HAPUS', SHEETS.IURAN.nama, unik[0],
          'Hapus massal ' + terhapus + ' pembayaran iuran (' + kodeTerhapus.slice(0, 10).join(', ') + (kodeTerhapus.length > 10 ? ', ...' : '') + ') beserta transaksi kas terkait');
      }
      return { terhapus: terhapus, saldoTerbaru: saldoBaru };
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
      NamaPencatat: namaPencatatDariId_(iuran.DicatatOleh, petaUser),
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
    teksCari: (b, h) => [petaKat[b[h.indexOf('ID_Kategori')]] || '', namaPencatatDariId_(b[h.indexOf('DicatatOleh')], petaUser)].join(' ')
  });
  const iKat = pk.kolom.indexOf('ID_Kategori'), iCat = pk.kolom.indexOf('DicatatOleh'), iTgl = pk.kolom.indexOf('Tanggal');
  pk.kolom.push('NamaKategori', 'NamaPencatat');
  pk.baris = pk.baris.map(r => {
    const salin = r.slice();
    if (iTgl >= 0) salin[iTgl] = normTanggal_(salin[iTgl]);
    return salin.concat([petaKat[salin[iKat]] || '-', namaPencatatDariId_(salin[iCat], petaUser)]);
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

function hapusTransaksiInternal_(sesi, id, bolehIkutIuran) {
  return denganKunci_(() => {
    const lama = bacaTabel_(SHEETS.TRANSAKSI, false).find(r => String(r.ID) === String(id));
    if (!lama) return null;
    const refId = String(lama.ReferensiID || '').trim();
    if (refId) {
      if (!bolehIkutIuran) {
        throw new Error('Transaksi ini berasal dari Iuran Siswa. Hapus melalui menu Iuran Siswa agar data tetap sinkron.');
      }
      const resIur = hapusIuranInternal_(sesi, refId);
      if (resIur) return { transaksi: lama, iuran: resIur.iuran };
    }
    hapusBaris_(SHEETS.TRANSAKSI, String(id));
    hitungUlangSaldo_();
    if (lama.BuktiNota) buangGambar_(lama.BuktiNota);
    catatAudit_(sesi, 'HAPUS', SHEETS.TRANSAKSI.nama, String(id),
      'Hapus ' + lama.Jenis + ' ' + lama.KodeTransaksi + ' Rp ' + lama.Nominal);
    return { transaksi: lama, iuran: null };
  });
}

function hapusTransaksi(token, id) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    hapusTransaksiInternal_(sesi, id, false);
    return true;
  });
}

function hapusBanyakTransaksi(token, ids) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    if (!Array.isArray(ids) || !ids.length) throw new Error('Pilih minimal 1 transaksi untuk dihapus.');
    const unik = Array.from(new Set(ids.map(x => String(x || '').trim()).filter(Boolean)));
    if (unik.length > 50) throw new Error('Maksimal 50 data dalam satu kali penghapusan.');
    return denganKunci_(() => {
      const semuaTrx = bacaTabel_(SHEETS.TRANSAKSI, false);
      const semuaIuran = bacaTabel_(SHEETS.IURAN, false);
      const pasanganIuran = {};
      const notaBuang = [];
      let terhapus = 0;
      const kodeTerhapus = [];
      unik.forEach(id => {
        const lama = semuaTrx.find(r => String(r.ID) === id);
        if (!lama) return;
        const refId = String(lama.ReferensiID || '').trim();
        if (refId) {
          const iur = semuaIuran.find(x => String(x.ID) === refId);
          if (iur) {
            hapusBaris_(SHEETS.IURAN, refId);
            pasanganIuran[String(iur.ID_Siswa) + '|' + normPeriode_(iur.Periode)] = { idSiswa: iur.ID_Siswa, periode: normPeriode_(iur.Periode) };
          }
        }
        hapusBaris_(SHEETS.TRANSAKSI, id);
        if (lama.BuktiNota) notaBuang.push(lama.BuktiNota);
        kodeTerhapus.push(lama.KodeTransaksi || id);
        terhapus++;
      });
      Object.keys(pasanganIuran).forEach(k => hitungUlangStatusIuran_(pasanganIuran[k].idSiswa, pasanganIuran[k].periode));
      const saldoBaru = hitungUlangSaldo_();
      notaBuang.forEach(fid => { try { buangGambar_(fid); } catch (e) { /* abaikan */ } });
      if (terhapus > 0) {
        catatAudit_(sesi, 'HAPUS', SHEETS.TRANSAKSI.nama, unik[0],
          'Hapus massal ' + terhapus + ' transaksi kas (' + kodeTerhapus.slice(0, 10).join(', ') + (kodeTerhapus.length > 10 ? ', ...' : '') + ')');
      }
      return { terhapus: terhapus, saldoTerbaru: saldoBaru };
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

function cekTunggakanLengkap_(sesi, opsi) {
  opsi = opsi || {};
  const peng = bacaPengaturan_();
  const mode = pilihanSah_(opsi.mode || 'seluruh', 'Mode Cek Tunggakan', ['seluruh', 'bulanan', 'mingguan']);
  let siswa = bacaTabel_(SHEETS.SISWA, true).filter(s => String(s.Status || 'Aktif') === 'Aktif');
  if (sesi && sesi.role === 'Siswa') {
    siswa = siswa.filter(s => String(s.ID_Pengguna) === sesi.id);
  }
  const semuaIuran = bacaTabel_(SHEETS.IURAN, true);
  const q = String(opsi.q || '').trim().toLowerCase();
  const statusFilter = String(opsi.status || 'belum').trim().toLowerCase();

  let daftarSemua = [];
  let labelPeriode = '';
  let bulanList = [];
  let wajibPerUnit = peng.kewajibanIuran;
  let ringkasanBulanan = [];

  if (mode === 'mingguan') {
    let perMinggu = String(opsi.periode || '').trim().toUpperCase();
    if (!perMinggu) {
      const bln = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(opsi.bulan || '').trim())
        ? String(opsi.bulan).trim() : peng.bulanAktif;
      const mg = /^M[1-5]$/i.test(String(opsi.minggu || '').trim())
        ? String(opsi.minggu).trim().toUpperCase() : peng.periodeAktif.slice(-2);
      perMinggu = bln + '-' + mg;
    }
    perMinggu = periodeSah_(perMinggu, 'Periode Mingguan');
    wajibPerUnit = kewajibanUntukPeriode_(perMinggu, peng);
    const bln = perMinggu.slice(0, 7);
    bulanList = [bln];
    const mTag = perMinggu.match(/-M([1-5])$/);
    labelPeriode = namaBulanSingkat_(bln) + (mTag ? (' · Minggu ' + mTag[1]) : ' · Iuran Tambahan');
    const peta = {};
    semuaIuran.forEach(x => {
      if (normPeriode_(x.Periode) !== perMinggu) return;
      const id = String(x.ID_Siswa);
      peta[id] = (peta[id] || 0) + (Number(x.Nominal) || 0);
    });
    daftarSemua = siswa.map(s => {
      const dibayar = peta[String(s.ID)] || 0;
      const kurang = Math.max(0, wajibPerUnit - dibayar);
      const lunas = kurang === 0;
      const status = lunas ? 'Lunas' : (dibayar > 0 ? 'Cicil' : 'Belum Bayar');
      return {
        ID: s.ID, NIS: s.NIS, NamaSiswa: s.NamaSiswa, Kelas: s.Kelas,
        PeriodeBelum: lunas ? [] : [perMinggu],
        LabelPeriodeBelum: lunas ? 'Lunas' : labelPeriode,
        JumlahTunggakan: lunas ? 0 : 1,
        Dibayar: dibayar, Target: wajibPerUnit, TotalNominal: kurang, Kurang: kurang,
        RincianBulan: lunas ? [] : [{ bulan: bln, labelBulan: namaBulanSingkat_(bln), mingguBelum: mTag ? [Number(mTag[1])] : [], labelMinggu: mTag ? ('Minggu ' + mTag[1]) : 'Tambahan', dibayar: dibayar, kurang: kurang }],
        Status: status
      };
    });
    ringkasanBulanan = [{
      bulan: bln, labelBulan: labelPeriode,
      jmlBelum: daftarSemua.filter(x => x.TotalNominal > 0).length,
      totalTunggakan: daftarSemua.reduce((a, x) => a + x.TotalNominal, 0)
    }];
  } else {
    const filterBln = mode === 'bulanan'
      ? (/^\d{4}-(0[1-9]|1[0-2])$/.test(String(opsi.bulan || '').trim()) ? String(opsi.bulan).trim() : peng.bulanAktif)
      : null;
    const tb = hitungTunggakanMultiBulan_(peng, siswa, semuaIuran, filterBln);
    bulanList = tb.bulanList;
    labelPeriode = tb.labelRentang + ' (Minggu 1–4)';
    wajibPerUnit = tb.kewajibanPerMinggu;

    const petaBelum = {};
    tb.daftar.forEach(x => { petaBelum[String(x.ID)] = x; });
    const rekapBlnMap = {};
    bulanList.forEach(b => {
      rekapBlnMap[b] = { bulan: b, labelBulan: namaBulanSingkat_(b), jmlBelum: 0, totalTunggakan: 0 };
    });

    daftarSemua = siswa.map(s => {
      const t = petaBelum[String(s.ID)] || null;
      if (!t) {
        return {
          ID: s.ID, NIS: s.NIS, NamaSiswa: s.NamaSiswa, Kelas: s.Kelas,
          PeriodeBelum: [], LabelPeriodeBelum: 'Lunas penuh',
          JumlahTunggakan: 0, Dibayar: tb.targetTotalPerSiswa, Target: tb.targetTotalPerSiswa,
          TotalNominal: 0, Kurang: 0, RincianBulan: [], Status: 'Lunas'
        };
      }
      const perBelum = [];
      (t.RincianBulan || []).forEach(rb => {
        if (rekapBlnMap[rb.bulan]) {
          rekapBlnMap[rb.bulan].jmlBelum++;
          rekapBlnMap[rb.bulan].totalTunggakan += rb.kurang;
        }
        (rb.mingguBelum || []).forEach(mg => perBelum.push(rb.bulan + '-M' + mg));
      });
      return {
        ID: s.ID, NIS: s.NIS, NamaSiswa: s.NamaSiswa, Kelas: s.Kelas,
        PeriodeBelum: perBelum,
        LabelPeriodeBelum: t.LabelMingguBelum,
        JumlahTunggakan: perBelum.length,
        Dibayar: t.Dibayar, Target: t.Target,
        TotalNominal: t.Kurang, Kurang: t.Kurang,
        RincianBulan: t.RincianBulan || [],
        Status: t.Status
      };
    });
    ringkasanBulanan = bulanList.map(b => rekapBlnMap[b]);
  }

  daftarSemua.sort((a, b) => (b.TotalNominal - a.TotalNominal) || String(a.NamaSiswa).localeCompare(String(b.NamaSiswa)));

  const semuaLunas = daftarSemua.filter(x => x.TotalNominal === 0);
  const semuaBelum = daftarSemua.filter(x => x.TotalNominal > 0);
  const cocokCari = x => !q || String(x.NamaSiswa).toLowerCase().indexOf(q) !== -1 ||
    String(x.NIS).toLowerCase().indexOf(q) !== -1 || String(x.Kelas).toLowerCase().indexOf(q) !== -1;

  let daftarHasil = statusFilter === 'lunas' ? semuaLunas : (statusFilter === 'semua' ? daftarSemua : semuaBelum);
  daftarHasil = daftarHasil.filter(cocokCari);

  return {
    mode: mode,
    labelPeriode: labelPeriode,
    bulanList: bulanList,
    kewajibanPerMinggu: wajibPerUnit,
    totalSiswa: daftarSemua.length,
    jmlLunas: semuaLunas.length,
    jmlBelumLunas: semuaBelum.length,
    totalMingguBelum: semuaBelum.reduce((a, x) => a + x.JumlahTunggakan, 0),
    totalTunggakanSemua: semuaBelum.reduce((a, x) => a + x.TotalNominal, 0),
    ringkasanBulanan: ringkasanBulanan,
    daftar: daftarHasil,
    daftarLunas: semuaLunas.filter(cocokCari),
    daftarBelumLunas: semuaBelum.filter(cocokCari)
  };
}

function cekTunggakanLengkap(token, opsi) {
  return respon_(() => cekTunggakanLengkap_(cekSesi_(token, null), opsi));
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
          Keterangan: t.Keterangan, NamaPencatat: namaPencatatDariId_(t.DicatatOleh, petaUser),
          Dibuat: String(t.Dibuat || '')
        });
      }
    });

    cocok.sort((a, b) => {
      const ka = a.Tanggal + '|' + a.Dibuat + '|' + a.ID;
      const kb = b.Tanggal + '|' + b.Dibuat + '|' + b.ID;
      return ka < kb ? -1 : (ka > kb ? 1 : 0);
    });

    const bulanTarget = mode === 'bulanan' ? kunciPeriode : (mode === 'harian' ? kunciPeriode.slice(0, 7) : pengaturan.bulanAktif);
    const mingguTarget = mode === 'harian' ? periodeMingguDariTanggal_(kunciPeriode) : pengaturan.periodeAktif;
    const sesiLap = { id: 'LAP', role: 'Guru' };
    const tMinggu = cekTunggakanLengkap_(sesiLap, { mode: 'mingguan', periode: mingguTarget, status: 'semua' });
    const tBulan = cekTunggakanLengkap_(sesiLap, { mode: 'bulanan', bulan: bulanTarget, status: 'semua' });
    const tSemua = cekTunggakanLengkap_(sesiLap, { mode: 'seluruh', status: 'semua' });
    const acuanSiswa = mode === 'bulanan' ? tBulan : (mode === 'harian' ? tMinggu : tSemua);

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
      tunggakanMingguan: {
        periode: mingguTarget,
        labelPeriode: tMinggu.labelPeriode,
        jmlLunas: tMinggu.jmlLunas,
        jmlBelumLunas: tMinggu.jmlBelumLunas,
        totalTunggakan: tMinggu.totalTunggakanSemua
      },
      tunggakanBulanan: {
        bulan: bulanTarget,
        labelPeriode: tBulan.labelPeriode,
        jmlLunas: tBulan.jmlLunas,
        jmlBelumLunas: tBulan.jmlBelumLunas,
        totalTunggakan: tBulan.totalTunggakanSemua
      },
      tunggakanKeseluruhan: {
        labelPeriode: tSemua.labelPeriode,
        jumlahBulan: tSemua.bulanList.length,
        jmlLunas: tSemua.jmlLunas,
        jmlBelumLunas: tSemua.jmlBelumLunas,
        totalTunggakan: tSemua.totalTunggakanSemua
      },
      ringkasanBulanan: tSemua.ringkasanBulanan,
      daftarLunas: acuanSiswa.daftarLunas,
      daftarBelumLunas: acuanSiswa.daftarBelumLunas,
      labelAcuanSiswa: acuanSiswa.labelPeriode,
      dicetakPada: teksTanggal_(new Date())
    };
  });
}
// ===== AKHIR BLOK: DASHBOARD_DAN_LAPORAN =====
