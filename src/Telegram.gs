// ===== BLOK: TELEGRAM =====
const TG_API_BASE_ = 'https://api.telegram.org/bot';
let SEDANG_UJI_ = false;

function normChatIdTg_(id) {
  const s = String(id === null || id === undefined ? '' : id).trim();
  return /^-?\d{5,20}$/.test(s) ? s : '';
}

function bacaPengaturanTelegram_() {
  const props = PropertiesService.getScriptProperties();
  const token = String(props.getProperty('TG_BOT_TOKEN') || '').trim();
  return {
    aktif: props.getProperty('TG_AKTIF') === 'Ya',
    tokenTersimpan: !!token,
    chatId: String(props.getProperty('TG_CHAT_ID') || ''),
    notifBayar: props.getProperty('TG_NOTIF_BAYAR') !== 'Tidak',
    notifPengeluaran: props.getProperty('TG_NOTIF_PENGELUARAN') !== 'Tidak',
    notifKasKurang: props.getProperty('TG_NOTIF_KAS_KURANG') !== 'Tidak'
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

function escHtmlTg_(v) {
  return String(v === null || v === undefined ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function kirimTelegram_(chatIds, pesanHtml) {
  if (SEDANG_UJI_) return { ok: true, dilewati: true, pesan: 'Mode uji' };
  const botToken = String(PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN') || '').trim();
  if (!botToken) return { ok: false, pesan: 'Token Bot Telegram belum diatur.' };
  const daftar = String(chatIds || '').split(',').map(normChatIdTg_).filter(Boolean);
  if (!daftar.length) return { ok: false, pesan: 'Chat ID Telegram tidak valid.' };
  const url = TG_API_BASE_ + encodeURIComponent(botToken) + '/sendMessage';
  let terkirim = 0, galatAkhir = '';
  for (let i = 0; i < daftar.length; i++) {
    try {
      const resp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          chat_id: daftar[i],
          text: String(pesanHtml || '').slice(0, 3800),
          parse_mode: 'HTML',
          disable_web_page_preview: true
        }),
        muteHttpExceptions: true
      });
      const kode = resp.getResponseCode();
      let json = null;
      try { json = JSON.parse(resp.getContentText()); } catch (e) { /* abaikan */ }
      if (kode >= 200 && kode < 300 && json && json.ok) {
        terkirim++;
      } else {
        galatAkhir = (json && json.description) ? String(json.description) : ('Telegram membalas kode ' + kode);
      }
    } catch (e) {
      console.error('Gagal kirim Telegram:', e);
      galatAkhir = 'Gagal menghubungi server Telegram.';
    }
  }
  if (terkirim > 0) return { ok: true, pesan: 'Terkirim ke ' + terkirim + ' tujuan Telegram.' };
  return { ok: false, pesan: galatAkhir || 'Gagal mengirim pesan Telegram.' };
}

function notifTgBayarSiswa_(siswa, iuran, wajib, totalPeriode) {
  try {
    if (SEDANG_UJI_) return;
    const cfg = bacaPengaturanTelegram_();
    if (!cfg.aktif || !cfg.tokenTersimpan || !cfg.notifBayar || !cfg.chatId) return;
    const kurang = Math.max(0, Number(wajib || 0) - Number(totalPeriode || 0));
    const jenis = /-TAMBAHAN$/i.test(String(iuran.Periode)) ? 'Iuran Tambahan' : 'Kas Mingguan';
    const baris = [
      '<b>' + escHtmlTg_(CONFIG_APP.judul) + ' — Bukti Pembayaran</b>',
      'Jenis: ' + escHtmlTg_(jenis),
      'Siswa: <b>' + escHtmlTg_(siswa.NamaSiswa) + '</b> (' + escHtmlTg_(siswa.Kelas) + ')',
      'No Kuitansi: <code>' + escHtmlTg_(iuran.NoKuitansi) + '</code>',
      'Periode: ' + escHtmlTg_(labelPeriodeServer_(iuran.Periode)),
      'Tanggal: ' + escHtmlTg_(iuran.Tanggal),
      'Nominal: <b>' + escHtmlTg_(formatRupiahServer_(iuran.Nominal)) + '</b>',
      'Status: <b>' + escHtmlTg_(iuran.StatusBayar) + '</b>' + (kurang > 0 ? ' (Kurang ' + escHtmlTg_(formatRupiahServer_(kurang)) + ')' : '')
    ];
    kirimTelegram_(cfg.chatId, baris.join('\n'));
  } catch (e) { /* tidak memblokir transaksi */ }
}

function notifTgPengeluaran_(trx, namaKat, namaPencatat, saldoAkhir) {
  try {
    if (SEDANG_UJI_) return;
    const cfg = bacaPengaturanTelegram_();
    if (!cfg.aktif || !cfg.tokenTersimpan || !cfg.notifPengeluaran || !cfg.chatId) return;
    const baris = [
      '<b>' + escHtmlTg_(CONFIG_APP.judul) + ' — Info Pengeluaran</b>',
      'Kode: <code>' + escHtmlTg_(trx.KodeTransaksi) + '</code>',
      'Tanggal: ' + escHtmlTg_(trx.Tanggal),
      'Kategori: ' + escHtmlTg_(namaKat),
      'Nominal: <b>' + escHtmlTg_(formatRupiahServer_(trx.Nominal)) + '</b>',
      'Keterangan: ' + escHtmlTg_(trx.Keterangan),
      'Dicatat oleh: ' + escHtmlTg_(namaPencatat),
      'Saldo Kas Terbaru: <b>' + escHtmlTg_(formatRupiahServer_(saldoAkhir)) + '</b>'
    ];
    kirimTelegram_(cfg.chatId, baris.join('\n'));
  } catch (e) { /* abaikan */ }
}

function notifTgKasKurang_(saldoSaatIni, pengaturan) {
  try {
    if (SEDANG_UJI_) return;
    const cfg = bacaPengaturanTelegram_();
    if (!cfg.aktif || !cfg.tokenTersimpan || !cfg.notifKasKurang || !cfg.chatId) return;
    const p = pengaturan || bacaPengaturan_();
    if (Number(saldoSaatIni) >= Number(p.batasSaldoMin)) return;
    const cache = CacheService.getScriptCache();
    if (cache.get('TG_COOLDOWN_KURANG')) return;
    cache.put('TG_COOLDOWN_KURANG', '1', 21600);
    const selisih = Math.max(0, Number(p.batasSaldoMin) - Number(saldoSaatIni));
    const baris = [
      '<b>' + escHtmlTg_(CONFIG_APP.judul) + ' — Peringatan Saldo Kas Kurang</b>',
      'Saldo kas saat ini berada di bawah batas minimum:',
      'Saldo Saat Ini: <b>' + escHtmlTg_(formatRupiahServer_(saldoSaatIni)) + '</b>',
      'Batas Minimum: ' + escHtmlTg_(formatRupiahServer_(p.batasSaldoMin)),
      'Kekurangan: ' + escHtmlTg_(formatRupiahServer_(selisih)),
      'Saran Iuran Tambahan: ' + escHtmlTg_(formatRupiahServer_(p.nominalIuranTambahan)) + '/siswa',
      'Silakan koordinasikan pengumpulan Iuran Tambahan melalui menu Iuran Siswa.'
    ];
    kirimTelegram_(cfg.chatId, baris.join('\n'));
  } catch (e) { /* abaikan */ }
}

function simpanPengaturanTelegram(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const aktif = (input && input.aktif === 'Ya') ? 'Ya' : 'Tidak';
    const chatRaw = teksOpsional_(input && input.chatId, 'Chat ID Telegram', 300);
    if (chatRaw) {
      const daftar = chatRaw.split(',').map(s => s.trim()).filter(Boolean);
      const tidakSah = daftar.find(x => !normChatIdTg_(x));
      if (tidakSah) throw new Error('Chat ID "' + tidakSah + '" tidak valid (harus angka, contoh 123456789 atau -1001234567890 untuk grup).');
    }
    const tokenBaru = teksOpsional_(input && input.botToken, 'Token Bot Telegram', 200);
    if (tokenBaru && !/^\d{5,15}:[A-Za-z0-9_-]{20,80}$/.test(tokenBaru)) {
      throw new Error('Format Token Bot Telegram tidak valid (contoh format dari @BotFather: 123456789:ABCdef...).');
    }
    const notifBayar = (input && input.notifBayar === 'Tidak') ? 'Tidak' : 'Ya';
    const notifPengeluaran = (input && input.notifPengeluaran === 'Tidak') ? 'Tidak' : 'Ya';
    const notifKasKurang = (input && input.notifKasKurang === 'Tidak') ? 'Tidak' : 'Ya';

    const props = PropertiesService.getScriptProperties();
    props.setProperty('TG_AKTIF', aktif);
    props.setProperty('TG_CHAT_ID', chatRaw);
    props.setProperty('TG_NOTIF_BAYAR', notifBayar);
    props.setProperty('TG_NOTIF_PENGELUARAN', notifPengeluaran);
    props.setProperty('TG_NOTIF_KAS_KURANG', notifKasKurang);
    if (tokenBaru) props.setProperty('TG_BOT_TOKEN', tokenBaru);

    catatAudit_(sesi, 'UBAH', 'Pengaturan', 'TG_CONFIG',
      'Pengaturan Telegram: aktif=' + aktif + ', bayar=' + notifBayar + ', pengeluaran=' + notifPengeluaran + ', kasKurang=' + notifKasKurang +
      (tokenBaru ? ' (token diperbarui)' : ''));
    return bacaPengaturanTelegram_();
  });
}

function ujiNotifTelegram(token, targetChatId) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    batasiLaju_('tg_tes_' + sesi.id, 5, 300);
    const cid = normChatIdTg_(targetChatId || bacaPengaturanTelegram_().chatId.split(',')[0]);
    if (!cid) throw new Error('Chat ID Telegram tujuan tes tidak valid (isi angka Chat ID terlebih dahulu).');
    if (!bacaPengaturanTelegram_().tokenTersimpan) throw new Error('Simpan Token Bot Telegram terlebih dahulu sebelum mengirim tes.');
    const pesan = '<b>' + escHtmlTg_(CONFIG_APP.judul) + ' — Pesan Tes</b>\nNotifikasi Telegram otomatis berhasil terhubung.\nWaktu: ' + escHtmlTg_(teksTanggal_(new Date()));
    const hasil = kirimTelegram_(cid, pesan);
    if (!hasil.ok) throw new Error('Gagal kirim tes Telegram: ' + hasil.pesan);
    return { pesan: 'Pesan tes Telegram berhasil dikirim ke Chat ID ' + cid + '.' };
  });
}

function ambilChatIdTelegram(token) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    batasiLaju_('tg_cid_' + sesi.id, 10, 300);
    const botToken = String(PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN') || '').trim();
    if (!botToken) throw new Error('Simpan Token Bot Telegram terlebih dahulu, lalu kirim pesan ke bot/grup Anda.');
    const url = TG_API_BASE_ + encodeURIComponent(botToken) + '/getUpdates?limit=20';
    const resp = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true });
    let json = null;
    try { json = JSON.parse(resp.getContentText()); } catch (e) { /* abaikan */ }
    if (!json || !json.ok) throw new Error('Gagal membaca update bot: ' + ((json && json.description) || 'cek kembali Token Bot Telegram.'));
    const peta = {};
    (json.result || []).forEach(u => {
      const msg = u.message || u.edited_message || u.channel_post || (u.my_chat_member && u.my_chat_member.chat ? { chat: u.my_chat_member.chat } : null);
      if (!msg || !msg.chat || msg.chat.id === undefined) return;
      const c = msg.chat;
      const id = String(c.id);
      const nama = c.title || [c.first_name || '', c.last_name || ''].join(' ').trim() || c.username || id;
      peta[id] = { id: id, nama: nama, jenis: c.type || '' };
    });
    const daftar = Object.values(peta);
    if (!daftar.length) throw new Error('Belum ada pesan masuk ke bot. Kirim "/start" ke bot atau tambahkan bot ke grup lalu kirim 1 pesan, kemudian coba lagi.');
    return daftar;
  });
}
// ===== AKHIR BLOK: TELEGRAM =====
