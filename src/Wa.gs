// ===== BLOK: WHATSAPP =====
const WA_ENDPOINT_FONNTE_ = 'https://api.fonnte.com/send';
let SEDANG_UJI_ = false;

function normNomorWa_(target) {
  const s = String(target === null || target === undefined ? '' : target).trim();
  if (!s) return '';
  if (/@g\.us$/i.test(s)) return s;
  const digit = s.replace(/[^\d]/g, '');
  if (digit.length < 8 || digit.length > 18) return '';
  if (digit.startsWith('0')) return '62' + digit.slice(1);
  if (digit.startsWith('8')) return '62' + digit;
  return digit;
}

function bacaPengaturanWa_() {
  const props = PropertiesService.getScriptProperties();
  const token = String(props.getProperty('WA_FONNTE_TOKEN') || '').trim();
  return {
    aktif: props.getProperty('WA_AKTIF') === 'Ya',
    tokenTersimpan: !!token,
    targetPemantau: String(props.getProperty('WA_TARGET_PEMANTAU') || ''),
    notifBayar: props.getProperty('WA_NOTIF_BAYAR') !== 'Tidak',
    notifPengeluaran: props.getProperty('WA_NOTIF_PENGELUARAN') !== 'Tidak',
    notifKasKurang: props.getProperty('WA_NOTIF_KAS_KURANG') !== 'Tidak'
  };
}

function formatRupiahServer_(n) {
  const angka = Math.round(Number(n) || 0);
  const tanda = angka < 0 ? '-' : '';
  const teks = String(Math.abs(angka)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return tanda + 'Rp ' + teks;
}

function labelPeriodeServer_(p) {
  const s = String(p || '').trim().toUpperCase();
  const m = s.match(/^(\d{4}-\d{2})-M([1-5])$/);
  if (m) return m[1] + ' (Minggu ' + m[2] + ')';
  const t = s.match(/^(\d{4}-\d{2})-TAMBAHAN$/);
  if (t) return t[1] + ' (Iuran Tambahan)';
  return s || '-';
}

function kirimFonnte_(target, pesan) {
  if (SEDANG_UJI_) return { ok: true, dilewati: true, pesan: 'Mode uji' };
  const token = String(PropertiesService.getScriptProperties().getProperty('WA_FONNTE_TOKEN') || '').trim();
  if (!token) return { ok: false, pesan: 'Token Fonnte belum diatur.' };
  const daftar = String(target || '').split(',').map(normNomorWa_).filter(Boolean);
  if (!daftar.length) return { ok: false, pesan: 'Nomor tujuan WhatsApp tidak valid.' };
  const tujuan = daftar.join(',');
  try {
    const resp = UrlFetchApp.fetch(WA_ENDPOINT_FONNTE_, {
      method: 'post',
      headers: { Authorization: token },
      payload: { target: tujuan, message: String(pesan || '').slice(0, 1500), countryCode: '62' },
      muteHttpExceptions: true
    });
    const kode = resp.getResponseCode();
    let json = null;
    try { json = JSON.parse(resp.getContentText()); } catch (e) { /* abaikan */ }
    if (kode >= 200 && kode < 300 && (!json || json.status !== false)) {
      return { ok: true, pesan: 'Terkirim ke ' + daftar.length + ' tujuan.' };
    }
    return { ok: false, pesan: (json && (json.reason || json.detail)) ? String(json.reason || json.detail) : ('Gateway membalas kode ' + kode) };
  } catch (e) {
    console.error('Gagal kirim WA:', e);
    return { ok: false, pesan: 'Gagal menghubungi gateway WhatsApp.' };
  }
}

function notifWaBayarSiswa_(siswa, iuran, wajib, totalPeriode) {
  try {
    if (SEDANG_UJI_) return;
    const cfg = bacaPengaturanWa_();
    if (!cfg.aktif || !cfg.tokenTersimpan || !cfg.notifBayar) return;
    const noWa = normNomorWa_(siswa && siswa.NoHP);
    if (!noWa) return;
    const kurang = Math.max(0, Number(wajib || 0) - Number(totalPeriode || 0));
    const jenis = /-TAMBAHAN$/i.test(String(iuran.Periode)) ? 'Iuran Tambahan' : 'Kas Mingguan';
    const baris = [
      '*' + CONFIG_APP.judul + ' — Bukti Pembayaran*',
      'Halo ' + siswa.NamaSiswa + ' (' + siswa.Kelas + '),',
      'Pembayaran ' + jenis + ' kamu sudah tercatat:',
      '- No Kuitansi: ' + iuran.NoKuitansi,
      '- Periode: ' + labelPeriodeServer_(iuran.Periode),
      '- Tanggal: ' + iuran.Tanggal,
      '- Nominal: ' + formatRupiahServer_(iuran.Nominal),
      '- Status: *' + iuran.StatusBayar + '*' + (kurang > 0 ? ' (Kurang ' + formatRupiahServer_(kurang) + ')' : ''),
      'Terima kasih sudah tertib membayar kas kelas.'
    ];
    kirimFonnte_(noWa, baris.join('\n'));
  } catch (e) { /* notifikasi tidak memblokir transaksi */ }
}

function notifWaPengeluaran_(trx, namaKat, namaPencatat, saldoAkhir) {
  try {
    if (SEDANG_UJI_) return;
    const cfg = bacaPengaturanWa_();
    if (!cfg.aktif || !cfg.tokenTersimpan || !cfg.notifPengeluaran || !cfg.targetPemantau) return;
    const baris = [
      '*' + CONFIG_APP.judul + ' — Info Pengeluaran*',
      '- Kode: ' + trx.KodeTransaksi,
      '- Tanggal: ' + trx.Tanggal,
      '- Kategori: ' + namaKat,
      '- Nominal: ' + formatRupiahServer_(trx.Nominal),
      '- Keterangan: ' + trx.Keterangan,
      '- Dicatat oleh: ' + namaPencatat,
      '- Saldo Kas Terbaru: *' + formatRupiahServer_(saldoAkhir) + '*'
    ];
    kirimFonnte_(cfg.targetPemantau, baris.join('\n'));
  } catch (e) { /* abaikan */ }
}

function notifWaKasKurang_(saldoSaatIni, pengaturan) {
  try {
    if (SEDANG_UJI_) return;
    const cfg = bacaPengaturanWa_();
    if (!cfg.aktif || !cfg.tokenTersimpan || !cfg.notifKasKurang || !cfg.targetPemantau) return;
    const p = pengaturan || bacaPengaturan_();
    if (Number(saldoSaatIni) >= Number(p.batasSaldoMin)) return;
    const cache = CacheService.getScriptCache();
    if (cache.get('WA_COOLDOWN_KURANG')) return;
    cache.put('WA_COOLDOWN_KURANG', '1', 21600);
    const selisih = Math.max(0, Number(p.batasSaldoMin) - Number(saldoSaatIni));
    const baris = [
      '*' + CONFIG_APP.judul + ' — Peringatan Saldo Kas Kurang*',
      'Saldo kas saat ini berada di bawah batas minimum:',
      '- Saldo Saat Ini: *' + formatRupiahServer_(saldoSaatIni) + '*',
      '- Batas Minimum: ' + formatRupiahServer_(p.batasSaldoMin),
      '- Kekurangan: ' + formatRupiahServer_(selisih),
      '- Saran Iuran Tambahan: ' + formatRupiahServer_(p.nominalIuranTambahan) + '/siswa',
      'Silakan koordinasikan pengumpulan Iuran Tambahan melalui menu Iuran Siswa.'
    ];
    kirimFonnte_(cfg.targetPemantau, baris.join('\n'));
  } catch (e) { /* abaikan */ }
}

function simpanPengaturanWa(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const aktif = (input && input.aktif === 'Ya') ? 'Ya' : 'Tidak';
    const targetRaw = teksOpsional_(input && input.targetPemantau, 'Nomor/Grup WA Pemantau', 300);
    if (targetRaw) {
      const daftar = targetRaw.split(',').map(s => s.trim()).filter(Boolean);
      const tidakSah = daftar.find(x => !normNomorWa_(x));
      if (tidakSah) throw new Error('Nomor/Grup WA "' + tidakSah + '" tidak valid (isi nomor HP 8-18 digit atau ID grup @g.us).');
    }
    const tokenBaru = teksOpsional_(input && input.tokenFonnte, 'Token Fonnte', 200);
    const notifBayar = (input && input.notifBayar === 'Tidak') ? 'Tidak' : 'Ya';
    const notifPengeluaran = (input && input.notifPengeluaran === 'Tidak') ? 'Tidak' : 'Ya';
    const notifKasKurang = (input && input.notifKasKurang === 'Tidak') ? 'Tidak' : 'Ya';

    const props = PropertiesService.getScriptProperties();
    props.setProperty('WA_AKTIF', aktif);
    props.setProperty('WA_TARGET_PEMANTAU', targetRaw);
    props.setProperty('WA_NOTIF_BAYAR', notifBayar);
    props.setProperty('WA_NOTIF_PENGELUARAN', notifPengeluaran);
    props.setProperty('WA_NOTIF_KAS_KURANG', notifKasKurang);
    if (tokenBaru) props.setProperty('WA_FONNTE_TOKEN', tokenBaru);
    if (input && input.hapusToken === 'Ya') props.deleteProperty('WA_FONNTE_TOKEN');

    catatAudit_(sesi, 'UBAH', 'Pengaturan', 'WA_CONFIG',
      'Pengaturan WA: aktif=' + aktif + ', bayar=' + notifBayar + ', pengeluaran=' + notifPengeluaran + ', kasKurang=' + notifKasKurang +
      (tokenBaru ? ' (token diperbarui)' : ''));
    return bacaPengaturanWa_();
  });
}

function ujiNotifWa(token, target) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    batasiLaju_('wa_tes_' + sesi.id, 5, 300);
    const nomor = normNomorWa_(target);
    if (!nomor) throw new Error('Nomor WhatsApp tujuan tes tidak valid (contoh: 081234567890).');
    const cfg = bacaPengaturanWa_();
    if (!cfg.tokenTersimpan) throw new Error('Simpan Token Fonnte terlebih dahulu sebelum mengirim pesan tes.');
    const pesan = '*' + CONFIG_APP.judul + ' — Pesan Tes*\nNotifikasi WhatsApp otomatis berhasil terhubung.\nWaktu: ' + teksTanggal_(new Date());
    const hasil = kirimFonnte_(nomor, pesan);
    if (!hasil.ok) throw new Error('Gagal kirim tes WA: ' + hasil.pesan);
    return { pesan: 'Pesan tes WhatsApp berhasil dikirim ke ' + nomor + '.' };
  });
}
// ===== AKHIR BLOK: WHATSAPP =====
