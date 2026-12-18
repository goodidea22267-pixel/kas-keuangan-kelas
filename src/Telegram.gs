// ===== BLOK: TELEGRAM =====
const TG_API_BASE_ = 'https://api.telegram.org/bot';
let SEDANG_UJI_ = false;

function normChatIdTg_(id) {
  const s = String(id === null || id === undefined ? '' : id).trim();
  return /^-?\d{5,20}$/.test(s) ? s : '';
}

function normUserIdTg_(id) {
  const s = String(id === null || id === undefined ? '' : id).trim();
  return /^\d{5,20}$/.test(s) ? s : '';
}

function bacaPengaturanTelegram_() {
  const props = PropertiesService.getScriptProperties();
  const token = String(props.getProperty('TG_BOT_TOKEN') || '').trim();
  const relayUrl = String(props.getProperty('TG_RELAY_URL') || '').trim();
  const secret = String(props.getProperty('TG_WEBHOOK_SECRET') || '').trim();
  return {
    aktif: props.getProperty('TG_AKTIF') === 'Ya',
    tokenTersimpan: !!token,
    webhookSecretTersimpan: !!secret,
    webhookAktif: props.getProperty('TG_WEBHOOK_AKTIF') === 'Ya',
    modeBot: relayUrl ? 'webhook' : 'polling',
    relayUrl: relayUrl,
    chatId: String(props.getProperty('TG_CHAT_ID') || ''),
    adminIds: String(props.getProperty('TG_ADMIN_IDS') || ''),
    menuButtonMode: String(props.getProperty('TG_MENU_MODE') || 'webapp'),
    notifBayar: props.getProperty('TG_NOTIF_BAYAR') !== 'Tidak',
    notifPengeluaran: props.getProperty('TG_NOTIF_PENGELUARAN') !== 'Tidak',
    notifKasKurang: props.getProperty('TG_NOTIF_KAS_KURANG') !== 'Tidak'
  };
}

function daftarAdminTg_() {
  return String(PropertiesService.getScriptProperties().getProperty('TG_ADMIN_IDS') || '')
    .split(',').map(normUserIdTg_).filter(Boolean);
}

function cekAdminTelegram_(from) {
  if (!from || from.is_bot || from.id === undefined || from.id === null) {
    return { ok: false, pesan: '⛔ Akses ditolak. Input transaksi hanya dapat dilakukan oleh akun Admin Telegram yang terdaftar (bukan bot/anonim).' };
  }
  const uid = normUserIdTg_(from.id);
  const daftar = daftarAdminTg_();
  if (!daftar.length) {
    return {
      ok: false,
      pesan: '⛔ <b>Admin Telegram belum diatur.</b>\nKirim <code>/id</code> untuk melihat User ID Telegram Anda, lalu masukkan ke <b>Pengaturan Kas Kelas → Bot Telegram → User ID Admin Telegram</b>.'
    };
  }
  if (!uid || daftar.indexOf(uid) === -1) {
    return {
      ok: false,
      pesan: '⛔ <b>Akses ditolak.</b> Hanya Admin yang terdaftar yang boleh mencatat pembayaran, pemasukan, atau pengeluaran lewat Telegram.\nUser ID Anda: <code>' + escHtmlTg_(uid || String(from.id)) + '</code>'
    };
  }
  const nama = [from.first_name || '', from.last_name || ''].join(' ').trim() || (from.username ? '@' + from.username : 'Admin ' + uid);
  return { ok: true, id: uid, nama: nama.slice(0, 40) };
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

function kirimTelegram_(chatIds, pesanHtml, opsiTambahan) {
  if (SEDANG_UJI_) return { ok: true, dilewati: true, pesan: 'Mode uji' };
  const botToken = String(PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN') || '').trim();
  if (!botToken) return { ok: false, pesan: 'Token Bot Telegram belum diatur.' };
  const daftar = String(chatIds || '').split(',').map(normChatIdTg_).filter(Boolean);
  if (!daftar.length) return { ok: false, pesan: 'Chat ID Telegram tidak valid.' };
  const url = TG_API_BASE_ + botToken + '/sendMessage';
  let terkirim = 0, galatAkhir = '';
  for (let i = 0; i < daftar.length; i++) {
    try {
      const muatan = {
        chat_id: daftar[i],
        text: String(pesanHtml || '').slice(0, 3800),
        parse_mode: 'HTML',
        disable_web_page_preview: true
      };
      if (opsiTambahan && opsiTambahan.replyTo) muatan.reply_to_message_id = opsiTambahan.replyTo;
      if (opsiTambahan && opsiTambahan.threadId) muatan.message_thread_id = opsiTambahan.threadId;
      if (opsiTambahan && opsiTambahan.replyMarkup) muatan.reply_markup = opsiTambahan.replyMarkup;
      const resp = UrlFetchApp.fetch(url, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(muatan),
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

function notifTgBayarMulti_(siswa, hasil) {
  try {
    if (SEDANG_UJI_) return;
    const cfg = bacaPengaturanTelegram_();
    if (!cfg.aktif || !cfg.tokenTersimpan || !cfg.notifBayar || !cfg.chatId) return;
    const rincian = (hasil.Rincian || []).slice(0, 12).map(r =>
      '• ' + escHtmlTg_(labelPeriodeServer_(r.Periode)) + ': <b>' + escHtmlTg_(formatRupiahServer_(r.Nominal)) + '</b> (' + escHtmlTg_(r.StatusBayar) + ')'
    );
    if ((hasil.Rincian || []).length > 12) {
      rincian.push('... +' + (hasil.Rincian.length - 12) + ' periode lainnya');
    }
    const baris = [
      '<b>' + escHtmlTg_(CONFIG_APP.judul) + ' — Bukti Pembayaran (' + (hasil.JumlahPeriode || 1) + ' Periode)</b>',
      'Siswa: <b>' + escHtmlTg_(siswa.NamaSiswa) + '</b> (' + escHtmlTg_(siswa.Kelas) + ')',
      'Tanggal: ' + escHtmlTg_(hasil.Tanggal),
      'Total Bayar: <b>' + escHtmlTg_(formatRupiahServer_(hasil.TotalNominal)) + '</b>',
      'Dicatat oleh: ' + escHtmlTg_(hasil.NamaPencatat || '-'),
      '',
      '<b>Alokasi Periode:</b>'
    ].concat(rincian);
    baris.push('', hasil.SisaTunggakanSetelah > 0
      ? ('Sisa tunggakan: <b>' + escHtmlTg_(formatRupiahServer_(hasil.SisaTunggakanSetelah)) + '</b> (' + escHtmlTg_(hasil.LabelTunggakanSetelah) + ')')
      : 'Status tunggakan: <b>Lunas penuh</b>');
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

function sinkronMenuButtonTelegram_(botToken) {
  if (SEDANG_UJI_ || !botToken) return;
  const props = PropertiesService.getScriptProperties();
  const daftarPerintah = [
    { command: 'menu', description: 'Tampilkan tombol menu cepat & Aplikasi Kas' },
    { command: 'input', description: '[Admin] Menu input pembayaran/pemasukan/pengeluaran' },
    { command: 'bayar', description: '[Admin] Catat bayar siswa (/bayar Nama | Nominal | Periode)' },
    { command: 'masuk', description: '[Admin] Catat pemasukan (/masuk Nominal | Kategori | Ket)' },
    { command: 'keluar', description: '[Admin] Catat pengeluaran (/keluar Nominal | Kategori | Ket)' },
    { command: 'hapus', description: '[Admin] Hapus transaksi/iuran salah (/hapus atau /hapus Kode)' },
    { command: 'saldo', description: 'Cek saldo kas kelas saat ini' },
    { command: 'tunggakan', description: 'Cek tunggakan siswa (semua / bulan / minggu / nama)' },
    { command: 'belumlunas', description: 'Info siswa belum lunas & total tunggakan' },
    { command: 'cek', description: 'Cek status & riwayat bayar siswa (/cek Nama/NIS)' },
    { command: 'riwayat', description: 'Lihat 10 transaksi kas terbaru' },
    { command: 'pemasukan', description: 'Lihat ringkasan & daftar pemasukan kas' },
    { command: 'pengeluaran', description: 'Lihat ringkasan & daftar pengeluaran kas' },
    { command: 'laporan', description: 'Laporan keuangan lengkap & rekap lunas/belum' },
    { command: 'rekap', description: 'Rekap kas minggu ini & bulan ini' },
    { command: 'keyboard', description: 'Tampilkan tombol keyboard cepat di bawah chat' },
    { command: 'id', description: 'Lihat Chat ID & User ID Telegram Anda' },
    { command: 'bantuan', description: 'Panduan lengkap perintah bot kas' }
  ];
  [{ type: 'default' }, { type: 'all_group_chats' }, { type: 'all_chat_administrators' }].forEach(sc => {
    try {
      UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/setMyCommands', {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ commands: daftarPerintah, scope: sc }),
        muteHttpExceptions: true
      });
    } catch (e) { /* abaikan */ }
  });
  const menuMode = String(props.getProperty('TG_MENU_MODE') || 'webapp');
  try {
    const payloadMenu = (menuMode === 'commands' || !CONFIG_APP.publicAppUrl)
      ? { menu_button: { type: 'commands' } }
      : {
          menu_button: {
            type: 'web_app',
            text: 'Aplikasi Kas',
            web_app: { url: CONFIG_APP.publicAppUrl }
          }
        };
    UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/setChatMenuButton', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payloadMenu),
      muteHttpExceptions: true
    });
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
    const adminRaw = teksOpsional_(input && input.adminIds, 'User ID Admin Telegram', 300);
    if (adminRaw) {
      const daftarA = adminRaw.split(',').map(s => s.trim()).filter(Boolean);
      const salahA = daftarA.find(x => !normUserIdTg_(x));
      if (salahA) throw new Error('User ID Admin "' + salahA + '" tidak valid (harus angka positif User ID dari /id, contoh 123456789).');
    }
    const tokenBaru = teksOpsional_(input && input.botToken, 'Token Bot Telegram', 200);
    if (tokenBaru && !/^\d{5,15}:[A-Za-z0-9_-]{20,80}$/.test(tokenBaru)) {
      throw new Error('Format Token Bot Telegram tidak valid (contoh format dari @BotFather: 123456789:ABCdef...).');
    }
    const relayUrl = teksOpsional_(input && input.relayUrl, 'URL Cloudflare Worker', 250);
    if (relayUrl && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s]*)?$/i.test(relayUrl)) {
      throw new Error('URL Cloudflare Worker harus diawali https:// dan berformat valid.');
    }
    const secretBaru = teksOpsional_(input && input.webhookSecret, 'Kunci Secret Webhook', 128);
    if (secretBaru && !/^[A-Za-z0-9_-]{16,128}$/.test(secretBaru)) {
      throw new Error('Kunci Secret Webhook harus 16–128 karakter (huruf, angka, _ atau -).');
    }
    const notifBayar = (input && input.notifBayar === 'Tidak') ? 'Tidak' : 'Ya';
    const notifPengeluaran = (input && input.notifPengeluaran === 'Tidak') ? 'Tidak' : 'Ya';
    const notifKasKurang = (input && input.notifKasKurang === 'Tidak') ? 'Tidak' : 'Ya';
    const menuMode = (input && input.menuButtonMode === 'commands') ? 'commands' : 'webapp';

    const props = PropertiesService.getScriptProperties();
    props.setProperty('TG_AKTIF', aktif);
    props.setProperty('TG_CHAT_ID', chatRaw);
    props.setProperty('TG_ADMIN_IDS', adminRaw);
    props.setProperty('TG_MENU_MODE', menuMode);
    props.setProperty('TG_RELAY_URL', relayUrl);
    props.setProperty('TG_NOTIF_BAYAR', notifBayar);
    props.setProperty('TG_NOTIF_PENGELUARAN', notifPengeluaran);
    props.setProperty('TG_NOTIF_KAS_KURANG', notifKasKurang);
    if (tokenBaru) props.setProperty('TG_BOT_TOKEN', tokenBaru);
    if (secretBaru) props.setProperty('TG_WEBHOOK_SECRET', secretBaru);
    const botTokAktif = tokenBaru || String(props.getProperty('TG_BOT_TOKEN') || '').trim();
    if (botTokAktif) sinkronMenuButtonTelegram_(botTokAktif);

    catatAudit_(sesi, 'UBAH', 'Pengaturan', 'TG_CONFIG',
      'Pengaturan Telegram: aktif=' + aktif + ', relay=' + (relayUrl ? 'Cloudflare' : 'Polling') +
      ', bayar=' + notifBayar + ', pengeluaran=' + notifPengeluaran + ', kasKurang=' + notifKasKurang +
      (tokenBaru ? ' (token diperbarui)' : '') + (secretBaru ? ' (secret webhook diperbarui)' : ''));
    return bacaPengaturanTelegram_();
  });
}

function formatPesanTunggakanBulan_(bulanOpsional) {
  const judul = escHtmlTg_(CONFIG_APP.judul);
  const peng = bacaPengaturan_();
  const filterBln = bulanOpsional && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(bulanOpsional).trim())
    ? String(bulanOpsional).trim() : null;
  const r = hitungTunggakanMultiBulan_(peng, null, null, filterBln);
  if (!r.daftar.length) {
    return '<b>' + judul + ' — Info Tunggakan Kas (Minggu 1–4)</b>\nPeriode: <b>' + escHtmlTg_(r.labelRentang) + '</b>\nSemua siswa aktif (' + r.totalSiswa + ' siswa) sudah <b>Lunas Penuh</b>!';
  }
  const baris = [
    '<b>' + judul + ' — Info Tunggakan Kas (Minggu 1–4)</b>',
    'Periode: <b>' + escHtmlTg_(r.labelRentang) + '</b> (' + r.bulanList.length + ' bulan) · ' + escHtmlTg_(formatRupiahServer_(r.kewajibanPerMinggu)) + '/minggu',
    'Siswa belum lunas: <b>' + r.jmlMenunggak + ' / ' + r.totalSiswa + ' siswa</b>',
    ''
  ];
  r.daftar.slice(0, 35).forEach((x, i) => {
    baris.push((i + 1) + '. <b>' + escHtmlTg_(x.NamaSiswa) + '</b> (' + escHtmlTg_(x.Kelas) + ') — ' +
      escHtmlTg_(x.LabelMingguBelum) + ' · Total belum lunas: <b>' + escHtmlTg_(formatRupiahServer_(x.Kurang)) + '</b>');
  });
  if (r.daftar.length > 35) baris.push('... dan ' + (r.daftar.length - 35) + ' siswa lainnya.');
  baris.push('', 'Total seluruh tunggakan (' + escHtmlTg_(r.labelRentang) + '): <b>' + escHtmlTg_(formatRupiahServer_(r.totalTunggakanSemua)) + '</b>');
  return baris.join('\n');
}

function kirimInfoTunggakanTelegram(token) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin', 'Bendahara']);
    batasiLaju_('tg_tunggakan_' + sesi.id, 5, 300);
    const cfg = bacaPengaturanTelegram_();
    if (!cfg.tokenTersimpan) throw new Error('Token Bot Telegram belum diatur di Backup & Pengaturan.');
    if (!cfg.chatId) throw new Error('Chat ID Grup Telegram belum diisi di Backup & Pengaturan.');
    const pesan = formatPesanTunggakanBulan_();
    const res = kirimTelegram_(cfg.chatId, pesan);
    if (!res.ok) throw new Error('Gagal mengirim info tunggakan: ' + res.pesan);
    catatAudit_(sesi, 'TAMBAH', 'Pengaturan', 'TG_TUNGGAKAN', 'Mengirim info tunggakan kas (Minggu 1–4) ke Telegram');
    return { pesan: 'Info tunggakan kas (Minggu 1–4) berhasil dikirim ke Telegram.' };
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
    const url = TG_API_BASE_ + botToken + '/getUpdates?limit=20';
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

function aktifkanWebhookTelegram(token) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    batasiLaju_('tg_wh_' + sesi.id, 5, 300);
    const props = PropertiesService.getScriptProperties();
    const botToken = String(props.getProperty('TG_BOT_TOKEN') || '').trim();
    if (!botToken) throw new Error('Simpan Token Bot Telegram terlebih dahulu.');
    const relayUrl = String(props.getProperty('TG_RELAY_URL') || '').trim();

    if (relayUrl) {
      let rahasia = String(props.getProperty('TG_WEBHOOK_SECRET') || '').trim();
      if (!rahasia) {
        rahasia = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
        props.setProperty('TG_WEBHOOK_SECRET', rahasia);
      }
      const rSet = UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/setWebhook', {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({
          url: relayUrl,
          secret_token: rahasia,
          allowed_updates: ['message', 'edited_message', 'channel_post', 'callback_query'],
          drop_pending_updates: true
        }),
        muteHttpExceptions: true
      });
      let jSet = null;
      try { jSet = JSON.parse(rSet.getContentText()); } catch (e) { /* abaikan */ }
      if (!jSet || !jSet.ok) throw new Error('Gagal memasang Webhook Cloudflare: ' + ((jSet && jSet.description) || 'cek URL Worker & Token Bot.'));
      // Matikan trigger polling 1 menit karena sudah pakai webhook instan
      ScriptApp.getProjectTriggers().forEach(t => {
        if (t.getHandlerFunction() === 'pollingTelegram') ScriptApp.deleteTrigger(t);
      });
    } else {
      const rDel = UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/deleteWebhook', {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ drop_pending_updates: true }),
        muteHttpExceptions: true
      });
      let jDel = null;
      try { jDel = JSON.parse(rDel.getContentText()); } catch (e) { /* abaikan */ }
      if (!jDel || !jDel.ok) throw new Error('Gagal mengaktifkan Bot Tanya Kas: ' + ((jDel && jDel.description) || 'cek Token Bot Telegram.'));
      const adaTrigger = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pollingTelegram');
      if (!adaTrigger) {
        ScriptApp.newTrigger('pollingTelegram').timeBased().everyMinutes(1).create();
      }
      props.deleteProperty('TG_LAST_OFFSET');
    }

    sinkronMenuButtonTelegram_(botToken);

    props.setProperty('TG_WEBHOOK_AKTIF', 'Ya');
    catatAudit_(sesi, 'UBAH', 'Pengaturan', 'TG_BOT_AKTIF',
      relayUrl ? 'Mengaktifkan Bot Tanya Kas mode Webhook Instan (Cloudflare Workers)' : 'Mengaktifkan Bot Tanya Kas mode polling 1 menit');
    return bacaPengaturanTelegram_();
  });
}

function ambilRahasiaWebhookTelegram(token) {
  return respon_(() => {
    cekSesi_(token, ['Admin']);
    const props = PropertiesService.getScriptProperties();
    let rahasia = String(props.getProperty('TG_WEBHOOK_SECRET') || '').trim();
    if (!rahasia) {
      rahasia = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '').slice(0, 40);
      props.setProperty('TG_WEBHOOK_SECRET', rahasia);
    }
    return { secret: rahasia, gasWebhookUrl: CONFIG_APP.webAppUrl + '?tg=' + rahasia };
  });
}

function cekStatusBotTelegram(token) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    batasiLaju_('tg_st_' + sesi.id, 10, 300);
    const props = PropertiesService.getScriptProperties();
    const botToken = String(props.getProperty('TG_BOT_TOKEN') || '').trim();
    if (!botToken) throw new Error('Token Bot Telegram belum disimpan.');
    const rMe = UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/getMe', { method: 'get', muteHttpExceptions: true });
    const rWh = UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/getWebhookInfo', { method: 'get', muteHttpExceptions: true });
    let jMe = null, jWh = null;
    try { jMe = JSON.parse(rMe.getContentText()); } catch (e) { /* abaikan */ }
    try { jWh = JSON.parse(rWh.getContentText()); } catch (e) { /* abaikan */ }
    if (!jMe || !jMe.ok) throw new Error('Token Bot tidak valid: ' + ((jMe && jMe.description) || 'cek ulang token.'));
    const relayUrl = String(props.getProperty('TG_RELAY_URL') || '').trim();
    const wh = (jWh && jWh.ok && jWh.result) ? jWh.result : {};
    const triggerAktif = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'pollingTelegram');
    const cache = CacheService.getScriptCache();
    const modeLabel = relayUrl
      ? (wh.url === relayUrl ? 'Webhook Instan (Cloudflare Workers · 1–3 dtk)' : 'Webhook Cloudflare belum terpasang — klik Aktifkan')
      : (triggerAktif && props.getProperty('TG_WEBHOOK_AKTIF') === 'Ya' ? 'Polling 24 Jam (cek otomatis tiap 1 menit)' : 'Belum aktif — klik Aktifkan Bot Tanya Kas');
    return {
      botUsername: '@' + (jMe.result.username || '-'),
      botNama: jMe.result.first_name || '-',
      bisaBacaGrup: !!jMe.result.can_read_all_group_messages,
      webhookTerpasang: relayUrl ? (wh.url === relayUrl) : (triggerAktif && props.getProperty('TG_WEBHOOK_AKTIF') === 'Ya'),
      modeLabel: modeLabel,
      cekTerakhir: relayUrl ? ('Webhook antrean: ' + Number(wh.pending_update_count || 0)) : (cache.get('TG_LAST_POLL') || 'Menunggu siklus 1 menit'),
      errorTerakhir: String(wh.last_error_message || ''),
      logTerakhir: String(cache.get('TG_LAST_LOG') || props.getProperty('TG_LAST_LOG') || 'Belum ada perintah masuk ke bot.')
    };
  });
}

function nonaktifkanWebhookTelegram(token) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const props = PropertiesService.getScriptProperties();
    const botToken = String(props.getProperty('TG_BOT_TOKEN') || '').trim();
    if (botToken) {
      try { UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/deleteWebhook', { method: 'post', muteHttpExceptions: true }); } catch (e) { /* abaikan */ }
    }
    ScriptApp.getProjectTriggers().forEach(t => {
      if (t.getHandlerFunction() === 'pollingTelegram') ScriptApp.deleteTrigger(t);
    });
    props.setProperty('TG_WEBHOOK_AKTIF', 'Tidak');
    catatAudit_(sesi, 'UBAH', 'Pengaturan', 'TG_BOT_AKTIF', 'Menonaktifkan Bot Tanya Kas Telegram');
    return bacaPengaturanTelegram_();
  });
}

function pollingTelegram(e) {
  if (!e || !e.triggerUid) return;
  if (!ScriptApp.getProjectTriggers().some(t => t.getUniqueId() === String(e.triggerUid))) return;
  prosesPollingTelegram_();
}

function prosesPollingTelegram_() {
  if (SEDANG_UJI_) return;
  const props = PropertiesService.getScriptProperties();
  if (props.getProperty('TG_WEBHOOK_AKTIF') !== 'Ya') return;
  const botToken = String(props.getProperty('TG_BOT_TOKEN') || '').trim();
  if (!botToken) return;
  const kunci = LockService.getScriptLock();
  if (!kunci.tryLock(3000)) return;
  try {
    const offset = Number(props.getProperty('TG_LAST_OFFSET') || 0);
    const url = TG_API_BASE_ + botToken + '/getUpdates?limit=20&timeout=0' + (offset > 0 ? '&offset=' + offset : '');
    const resp = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true });
    let json = null;
    try { json = JSON.parse(resp.getContentText()); } catch (err) { /* abaikan */ }
    CacheService.getScriptCache().put('TG_LAST_POLL', teksTanggal_(new Date()), 600);
    if (!json || !json.ok || !Array.isArray(json.result) || !json.result.length) return;
    let maksId = offset;
    json.result.forEach(upd => {
      if (upd && Number(upd.update_id) >= maksId) maksId = Number(upd.update_id) + 1;
    });
    props.setProperty('TG_LAST_OFFSET', String(maksId));
    json.result.forEach(upd => {
      try { prosesSatuUpdateTelegram_(upd); } catch (err) { console.error('Update TG:', err); }
    });
  } catch (err) {
    console.error('Polling TG:', err);
  } finally {
    kunci.releaseLock();
  }
}

function prosesWebhookTelegram_(e) {
  if (!e || !e.postData || !e.postData.contents) return;
  const upd = JSON.parse(e.postData.contents);
  prosesSatuUpdateTelegram_(upd);
}

const PETA_TOMBOL_TG_ = {
  '💰 Saldo Kas': '/saldo',
  '📋 Riwayat Kas': '/riwayat',
  '📈 Pemasukan': '/pemasukan',
  '📉 Pengeluaran': '/pengeluaran',
  '📊 Rekap Kas': '/rekap',
  '⚠️ Tunggakan M1–M4': '/belumlunas',
  '⚠️ Tunggakan': '/tunggakan',
  '📑 Laporan Kas': '/laporan',
  '🔍 Cek Siswa': '/cek',
  '➕ Input Admin': '/input',
  '💵 Catat Bayar Siswa': '/wiz_bayar',
  '📈 Catat Pemasukan': '/wiz_masuk',
  '📉 Catat Pengeluaran': '/wiz_keluar',
  '🗑️ Hapus Data': '/hapus',
  '❌ Batal Input': '/batal',
  'ℹ️ Bantuan': '/bantuan',
  '❌ Tutup Menu': '/tutupmenu'
};

function petakanTombolTg_(teks) {
  const s = String(teks || '').trim();
  return Object.prototype.hasOwnProperty.call(PETA_TOMBOL_TG_, s) ? PETA_TOMBOL_TG_[s] : '';
}

function buatReplyKeyboardTg_(isGrup, paksaKeyboard) {
  const urlApp = CONFIG_APP.publicAppUrl || CONFIG_APP.webAppUrl;
  if (!isGrup) {
    return {
      keyboard: [
        [{ text: '💰 Saldo Kas' }, { text: '⚠️ Tunggakan' }],
        [{ text: '📈 Pemasukan' }, { text: '📉 Pengeluaran' }],
        [{ text: '📋 Riwayat Kas' }, { text: '📑 Laporan Kas' }],
        [{ text: '💵 Catat Bayar Siswa' }, { text: '➕ Input Admin' }],
        [{ text: '📈 Catat Pemasukan' }, { text: '📉 Catat Pengeluaran' }],
        [{ text: '🗑️ Hapus Data' }, { text: '🔍 Cek Siswa' }],
        [{ text: 'ℹ️ Bantuan' }, { text: '📱 Buka Aplikasi Kas', web_app: { url: urlApp } }]
      ],
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: 'Pilih tombol menu atau ketik /cek Nama...'
    };
  }
  if (paksaKeyboard) {
    return {
      keyboard: [
        [{ text: '💰 Saldo Kas' }, { text: '⚠️ Tunggakan' }],
        [{ text: '📈 Pemasukan' }, { text: '📉 Pengeluaran' }],
        [{ text: '📋 Riwayat Kas' }, { text: '📑 Laporan Kas' }],
        [{ text: '➕ Input Admin' }, { text: '🗑️ Hapus Data' }],
        [{ text: '🔍 Cek Siswa' }, { text: '❌ Tutup Menu' }]
      ],
      resize_keyboard: true,
      selective: true,
      input_field_placeholder: 'Pilih menu atau ketik /cek Nama...'
    };
  }
  return {
    inline_keyboard: [
      [{ text: '💰 Saldo Kas', callback_data: '/saldo' }, { text: '⚠️ Tunggakan', callback_data: '/tunggakan' }],
      [{ text: '📈 Pemasukan', callback_data: '/pemasukan' }, { text: '📉 Pengeluaran', callback_data: '/pengeluaran' }],
      [{ text: '📋 Riwayat', callback_data: '/riwayat' }, { text: '📑 Laporan', callback_data: '/laporan' }],
      [{ text: '💵 Catat Bayar', callback_data: '/bayar' }, { text: '📈 Catat Masuk', callback_data: '/masuk' }],
      [{ text: '📉 Catat Keluar', callback_data: '/keluar' }, { text: '🗑️ Hapus Data', callback_data: '/hapus' }],
      [{ text: '➕ Menu Input Admin', callback_data: '/input' }, { text: '📱 Aplikasi Kas', url: urlApp }]
    ]
  };
}

function buatMenuInputAdminTg_(isGrup) {
  if (!isGrup) {
    return {
      keyboard: [
        [{ text: '💵 Catat Bayar Siswa' }],
        [{ text: '📈 Catat Pemasukan' }, { text: '📉 Catat Pengeluaran' }],
        [{ text: '🗑️ Hapus Data' }, { text: '❌ Batal Input' }],
        [{ text: '💰 Saldo Kas' }]
      ],
      resize_keyboard: true,
      one_time_keyboard: false,
      input_field_placeholder: 'Pilih aksi admin...'
    };
  }
  return {
    inline_keyboard: [
      [{ text: '💵 Panduan /bayar', callback_data: '/bayar' }, { text: '📈 Panduan /masuk', callback_data: '/masuk' }],
      [{ text: '📉 Panduan /keluar', callback_data: '/keluar' }, { text: '🗑️ Hapus Data Salah', callback_data: '/hapus' }]
    ]
  };
}

function kunciWizardTg_(chatId, userId) {
  return 'TG_WIZ_' + String(chatId) + '_' + String(userId);
}

function simpanWizardTg_(chatId, userId, state) {
  try {
    CacheService.getScriptCache().put(kunciWizardTg_(chatId, userId), JSON.stringify(state), 600);
  } catch (e) { /* abaikan */ }
}

function bacaWizardTg_(chatId, userId) {
  try {
    const raw = CacheService.getScriptCache().get(kunciWizardTg_(chatId, userId));
    return raw ? JSON.parse(raw) : null;
  } catch (e) { return null; }
}

function hapusWizardTg_(chatId, userId) {
  try { CacheService.getScriptCache().remove(kunciWizardTg_(chatId, userId)); } catch (e) { /* abaikan */ }
}

function parseNominalTg_(raw) {
  const bersih = String(raw || '').replace(/rp\.?/ig, '').replace(/[.,\s_]/g, '').trim();
  if (!/^\d+$/.test(bersih)) return NaN;
  return Number(bersih);
}

function parseTanggalTg_(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s || s === '-' || s === 'hari ini' || s === 'today' || s === 'skrg' || s === 'sekarang') return hariIni_();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    return dmy[3] + '-' + String(dmy[2]).padStart(2, '0') + '-' + String(dmy[1]).padStart(2, '0');
  }
  throw new Error('Format tanggal tidak valid. Gunakan YYYY-MM-DD (contoh ' + hariIni_() + ') atau ketik "hari ini".');
}

function cariSiswaTg_(kata) {
  const q = String(kata || '').trim().toLowerCase();
  if (!q) return { status: 'kosong', daftar: [] };
  const aktif = bacaTabel_(SHEETS.SISWA, true).filter(s => String(s.Status || 'Aktif') === 'Aktif');
  const tepatNis = aktif.filter(s => String(s.NIS).toLowerCase() === q);
  if (tepatNis.length === 1) return { status: 'ok', siswa: tepatNis[0] };
  const tepatNama = aktif.filter(s => String(s.NamaSiswa).toLowerCase() === q);
  if (tepatNama.length === 1) return { status: 'ok', siswa: tepatNama[0] };
  const cocok = aktif.filter(s => String(s.NIS).toLowerCase().indexOf(q) !== -1 || String(s.NamaSiswa).toLowerCase().indexOf(q) !== -1);
  if (cocok.length === 1) return { status: 'ok', siswa: cocok[0] };
  if (!cocok.length) return { status: 'tidak_ada', daftar: [] };
  return { status: 'ganda', daftar: cocok.slice(0, 8) };
}

function daftarKategoriAktifTg_(jenis) {
  return bacaTabel_(SHEETS.KATEGORI, true).filter(k =>
    String(k.Status || 'Aktif') === 'Aktif' &&
    String(k.Jenis) === jenis &&
    String(k.NamaKategori).toLowerCase() !== NAMA_KATEGORI_IURAN.toLowerCase()
  );
}

function cariKategoriTg_(kata, jenis) {
  const daftar = daftarKategoriAktifTg_(jenis);
  const q = String(kata || '').trim();
  if (!q) return { status: 'kosong', daftar: daftar };
  if (/^\d+$/.test(q)) {
    const idx = Number(q) - 1;
    if (idx >= 0 && idx < daftar.length) return { status: 'ok', kategori: daftar[idx] };
  }
  const ql = q.toLowerCase();
  const tepat = daftar.find(k => String(k.NamaKategori).toLowerCase() === ql);
  if (tepat) return { status: 'ok', kategori: tepat };
  const cocok = daftar.filter(k => String(k.NamaKategori).toLowerCase().indexOf(ql) !== -1);
  if (cocok.length === 1) return { status: 'ok', kategori: cocok[0] };
  return { status: cocok.length ? 'ganda' : 'tidak_ada', daftar: cocok.length ? cocok : daftar };
}

function prosesPerintahAdminTg_(cmd, arg, from, chatId, isGrup) {
  const auth = cekAdminTelegram_(from);
  if (!auth.ok) return { teks: auth.pesan };
  const sesiTg = { id: 'TG:' + auth.nama, nama: 'Telegram (' + auth.nama + ')', role: 'Admin' };
  const judul = escHtmlTg_(CONFIG_APP.judul);

  if (cmd === '/input') {
    const baris = [
      '<b>' + judul + ' — Mode Input Admin</b>',
      'Halo <b>' + escHtmlTg_(auth.nama) + '</b>! Semua input di sini langsung tersimpan & sinkron otomatis ke Google Sheets dan Website.',
      ''
    ];
    if (!isGrup) {
      baris.push(
        'Pilih tombol di bawah untuk panduan langkah demi langkah, atau pakai perintah cepat 1 baris:',
        '• <code>/bayar Nama/NIS | Nominal | Periode | Tanggal | Ket</code>',
        '• <code>/masuk Nominal | Kategori | Keterangan | Tanggal</code>',
        '• <code>/keluar Nominal | Kategori | Keterangan | Tanggal</code>',
        '• <code>/hapus</code> atau <code>/hapus Kode</code> (hapus data yang salah input)'
      );
    } else {
      baris.push(
        'Format perintah cepat 1 baris (langsung di grup atau chat pribadi):',
        '• <b>Bayar Siswa:</b> <code>/bayar Rafano | 15000 | AUTO</code>',
        '• <b>Pemasukan:</b> <code>/masuk 50000 | Pemasukan Lainnya | Sumbangan</code>',
        '• <b>Pengeluaran:</b> <code>/keluar 15000 | Perlengkapan Kelas | Beli spidol</code>',
        '• <b>Hapus Data Salah:</b> <code>/hapus</code> atau <code>/hapus terakhir</code>',
        '',
        '<i>Tips: Untuk input interaktif bertahap lewat tombol, kirim /input lewat chat pribadi ke bot.</i>'
      );
    }
    return { teks: baris.join('\n'), replyMarkup: buatMenuInputAdminTg_(isGrup) };
  }

  if (cmd === '/wiz_bayar' || cmd === '/wiz_masuk' || cmd === '/wiz_keluar') {
    if (isGrup) {
      const petaCmd = { '/wiz_bayar': '/bayar', '/wiz_masuk': '/masuk', '/wiz_keluar': '/keluar' };
      return prosesPerintahAdminTg_(petaCmd[cmd], '', from, chatId, isGrup);
    }
    const tombolBatal = { keyboard: [[{ text: '❌ Batal Input' }]], resize_keyboard: true };
    if (cmd === '/wiz_bayar') {
      simpanWizardTg_(chatId, auth.id, { jenis: 'bayar', tahap: 'siswa', data: {} });
      return {
        teks: '<b>💵 Catat Pembayaran Siswa (Langkah 1/4)</b>\nKetik <b>Nama</b> atau <b>NIS</b> siswa yang membayar:',
        replyMarkup: tombolBatal
      };
    }
    const jenisTrx = cmd === '/wiz_masuk' ? 'Pemasukan' : 'Pengeluaran';
    const daftarKat = daftarKategoriAktifTg_(jenisTrx);
    if (!daftarKat.length) {
      return { teks: 'Belum ada kategori aktif untuk ' + jenisTrx + '. Tambahkan terlebih dahulu di website.' };
    }
    simpanWizardTg_(chatId, auth.id, { jenis: cmd === '/wiz_masuk' ? 'masuk' : 'keluar', tahap: 'kategori', data: {} });
    const listK = daftarKat.map((k, i) => (i + 1) + '. ' + escHtmlTg_(k.NamaKategori)).join('\n');
    return {
      teks: '<b>' + (jenisTrx === 'Pemasukan' ? '📈 Catat Pemasukan' : '📉 Catat Pengeluaran') + ' (Langkah 1/3)</b>\nBalas dengan <b>nomor</b> atau <b>nama kategori</b>:\n' + listK,
      replyMarkup: tombolBatal
    };
  }

  if (cmd === '/bayar') {
    if (!arg) {
      const peng = bacaPengaturan_();
      return {
        teks: [
          '<b>💵 Cara Catat Pembayaran Siswa</b>',
          'Format: <code>/bayar Nama/NIS | Nominal | Periode(opsional) | Tanggal(opsional) | Ket(opsional)</code>',
          '',
          '<b>Contoh:</b>',
          '• Otomatis lunasi tunggakan terlama: <code>/bayar Rafano | 15000</code>',
          '• Beberapa minggu sekaligus: <code>/bayar Rafano | 15000 | M2..M4</code>',
          '• Satu atau beberapa bulan: <code>/bayar Rafano | 40000 | 2026-11..2026-12</code>',
          '• Cicilan minggu tertentu: <code>/bayar 2026001 | 3000 | ' + escHtmlTg_(peng.periodeAktif) + ' | ' + hariIni_() + ' | Cicil</code>'
        ].join('\n')
      };
    }
    const parts = arg.split('|').map(s => s.trim());
    if (parts.length < 2) {
      return { teks: '⚠️ Format kurang lengkap. Gunakan tanda <code>|</code> sebagai pemisah:\n<code>/bayar Nama/NIS | Nominal | Periode(opsional) | Tanggal(opsional) | Ket(opsional)</code>' };
    }
    const hasilSiswa = cariSiswaTg_(parts[0]);
    if (hasilSiswa.status === 'tidak_ada') {
      return { teks: '⚠️ Siswa "<b>' + escHtmlTg_(parts[0]) + '</b>" tidak ditemukan di daftar siswa aktif.' };
    }
    if (hasilSiswa.status === 'ganda') {
      return {
        teks: '⚠️ Ditemukan beberapa siswa cocok. Gunakan NIS atau nama lebih lengkap:\n' +
          hasilSiswa.daftar.map(s => '• <code>' + escHtmlTg_(s.NIS) + '</code> ' + escHtmlTg_(s.NamaSiswa) + ' (' + escHtmlTg_(s.Kelas) + ')').join('\n')
      };
    }
    const nominal = parseNominalTg_(parts[1]);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      return { teks: '⚠️ Nominal tidak valid ("' + escHtmlTg_(parts[1]) + '"). Contoh: <code>15000</code>' };
    }
    const periodeRaw = parts[2] || 'AUTO';
    const tgl = parseTanggalTg_(parts[3] || '');
    const ket = parts.slice(4).join(' | ').trim() || 'Input via Telegram';

    const hasil = simpanIuranMultiPeriode_(sesiTg, {
      ID_Siswa: hasilSiswa.siswa.ID,
      Nominal: nominal,
      Periode: periodeRaw,
      Tanggal: tgl,
      Keterangan: ket
    }, { tanpaNotif: String(chatId) === String(bacaPengaturanTelegram_().chatId).split(',')[0].trim() });

    const ringkas = hitungRingkasanDashboard_({ id: 'BOT', role: 'Guru' });
    const baris = [
      '✅ <b>Pembayaran Berhasil Dicatat & Sinkron!</b>',
      'Siswa: <b>' + escHtmlTg_(hasil.NamaSiswa) + '</b> (' + escHtmlTg_(hasil.Kelas) + ' · NIS <code>' + escHtmlTg_(hasil.NIS) + '</code>)',
      'Tanggal: ' + escHtmlTg_(hasil.Tanggal),
      'Total Bayar: <b>' + escHtmlTg_(formatRupiahServer_(hasil.TotalNominal)) + '</b>',
      'Dicatat oleh: ' + escHtmlTg_(hasil.NamaPencatat),
      ''
    ];
    hasil.Rincian.slice(0, 12).forEach(r => {
      baris.push('• <code>' + escHtmlTg_(r.NoKuitansi) + '</code> ' + escHtmlTg_(labelPeriodeServer_(r.Periode)) + ' — <b>' + escHtmlTg_(formatRupiahServer_(r.Nominal)) + '</b> (' + escHtmlTg_(r.StatusBayar) + ')');
    });
    if (hasil.Rincian.length > 12) baris.push('... +' + (hasil.Rincian.length - 12) + ' periode lainnya');
    baris.push(
      '',
      hasil.SisaTunggakanSetelah > 0
        ? ('Sisa tunggakan siswa: <b>' + escHtmlTg_(formatRupiahServer_(hasil.SisaTunggakanSetelah)) + '</b> (' + escHtmlTg_(hasil.LabelTunggakanSetelah) + ')')
        : 'Status siswa: <b>Lunas penuh semua periode dipantau</b>',
      'Saldo Kas Terbaru: <b>' + escHtmlTg_(formatRupiahServer_(ringkas.saldoSaatIni)) + '</b>'
    );
    return { teks: baris.join('\n') };
  }

  if (cmd === '/masuk' || cmd === '/keluar') {
    const jenis = cmd === '/masuk' ? 'Pemasukan' : 'Pengeluaran';
    const daftarKat = daftarKategoriAktifTg_(jenis);
    if (!arg) {
      const listK = daftarKat.map((k, i) => (i + 1) + '. ' + escHtmlTg_(k.NamaKategori)).join('\n') || '(Belum ada kategori)';
      return {
        teks: [
          '<b>' + (jenis === 'Pemasukan' ? '📈 Cara Catat Pemasukan Kas' : '📉 Cara Catat Pengeluaran Kas') + '</b>',
          'Format: <code>' + cmd + ' Nominal | Kategori | Keterangan | Tanggal(opsional)</code>',
          '',
          '<b>Kategori ' + jenis + ' tersedia:</b>',
          listK,
          '',
          '<b>Contoh:</b>',
          jenis === 'Pemasukan'
            ? '<code>/masuk 50000 | 1 | Sumbangan donatur kelas</code>'
            : '<code>/keluar 15000 | 1 | Beli spidol & penghapus</code>'
        ].join('\n')
      };
    }
    const parts = arg.split('|').map(s => s.trim());
    if (parts.length < 3) {
      return { teks: '⚠️ Format kurang lengkap. Gunakan pemisah <code>|</code>:\n<code>' + cmd + ' Nominal | Kategori | Keterangan | Tanggal(opsional)</code>' };
    }
    const nominal = parseNominalTg_(parts[0]);
    if (!Number.isFinite(nominal) || nominal <= 0) {
      return { teks: '⚠️ Nominal tidak valid ("' + escHtmlTg_(parts[0]) + '"). Contoh: <code>25000</code>' };
    }
    const resKat = cariKategoriTg_(parts[1], jenis);
    if (resKat.status !== 'ok') {
      const listK = (resKat.daftar || []).map((k, i) => (i + 1) + '. ' + escHtmlTg_(k.NamaKategori)).join('\n');
      return { teks: '⚠️ Kategori "' + escHtmlTg_(parts[1]) + '" tidak cocok secara unik. Pilih salah satu:\n' + listK };
    }
    const ket = parts[2];
    if (!ket) return { teks: '⚠️ Keterangan transaksi wajib diisi.' };
    const tgl = parseTanggalTg_(parts[3] || '');
    const trx = simpanTransaksiInternal_(sesiTg, {
      Tanggal: tgl,
      Jenis: jenis,
      ID_Kategori: resKat.kategori.ID,
      Nominal: nominal,
      Keterangan: ket
    }, '');
    return {
      teks: [
        '✅ <b>' + jenis + ' Berhasil Dicatat & Sinkron!</b>',
        'Kode: <code>' + escHtmlTg_(trx.KodeTransaksi) + '</code>',
        'Tanggal: ' + escHtmlTg_(trx.Tanggal),
        'Kategori: <b>' + escHtmlTg_(trx.NamaKategori) + '</b>',
        'Nominal: <b>' + escHtmlTg_(formatRupiahServer_(trx.Nominal)) + '</b>',
        'Keterangan: ' + escHtmlTg_(trx.Keterangan),
        'Dicatat oleh: ' + escHtmlTg_(trx.NamaPencatat),
        'Saldo Kas Terbaru: <b>' + escHtmlTg_(formatRupiahServer_(trx.SaldoSetelah)) + '</b>'
      ].join('\n')
    };
  }

  if (cmd === '/hapus_batal') {
    return { teks: 'Penghapusan dibatalkan. Data tidak ada yang berubah.' };
  }

  if (cmd === '/hapus' || cmd === '/hapus_tanya') {
    const buatKonfirmasi = (tipe, obj, detailTambahan) => {
      const kode = tipe === 'IUR' ? (obj.NoKuitansi || obj.ID) : (obj.KodeTransaksi || obj.ID);
      const baris = [
        '⚠️ <b>Konfirmasi Hapus Data</b>',
        'Jenis: <b>' + (tipe === 'IUR' ? 'Pembayaran Iuran Siswa' : ('Transaksi ' + escHtmlTg_(obj.Jenis))) + '</b>',
        'Kode: <code>' + escHtmlTg_(kode) + '</code>',
        'Tanggal: ' + escHtmlTg_(normTanggal_(obj.Tanggal)),
        'Nominal: <b>' + escHtmlTg_(formatRupiahServer_(obj.Nominal)) + '</b>'
      ];
      if (detailTambahan) baris.push(detailTambahan);
      baris.push('', 'Data yang dihapus akan otomatis memperbarui status pembayaran & menghitung ulang saldo kas.');
      return {
        teks: baris.join('\n'),
        replyMarkup: {
          inline_keyboard: [[
            { text: '✅ Ya, Hapus Permanen', callback_data: '/hapus_ya ' + tipe + ':' + obj.ID },
            { text: '❌ Batal', callback_data: '/hapus_batal' }
          ]]
        }
      };
    };

    if (cmd === '/hapus_tanya') {
      const m = String(arg || '').match(/^(IUR|TRX):(.+)$/);
      if (!m) return { teks: '⚠️ Data yang dipilih tidak valid.' };
      const tipe = m[1], targetId = m[2].trim();
      if (tipe === 'IUR') {
        const iur = bacaTabel_(SHEETS.IURAN, true).find(x => String(x.ID) === targetId);
        if (!iur) return { teks: 'Data iuran tersebut sudah dihapus sebelumnya.' };
        const sis = bacaTabel_(SHEETS.SISWA, true).find(s => String(s.ID) === String(iur.ID_Siswa));
        return buatKonfirmasi('IUR', iur, 'Siswa: <b>' + escHtmlTg_(sis ? sis.NamaSiswa : '-') + '</b> · Periode: ' + escHtmlTg_(labelPeriodeServer_(iur.Periode)));
      }
      const trx = bacaTabel_(SHEETS.TRANSAKSI, true).find(x => String(x.ID) === targetId);
      if (!trx) return { teks: 'Data transaksi tersebut sudah dihapus sebelumnya.' };
      return buatKonfirmasi('TRX', trx, 'Keterangan: ' + escHtmlTg_(String(trx.Keterangan || '-').slice(0, 90)));
    }

    const q = String(arg || '').trim();
    if (!q) {
      const terbaru = bacaTerbaru_(SHEETS.TRANSAKSI, 8);
      if (!terbaru.length) return { teks: '<b>🗑️ Hapus Data</b>\nBelum ada data transaksi atau pembayaran yang tersimpan.' };
      const semuaIur = bacaTabel_(SHEETS.IURAN, true);
      const petaIur = {};
      semuaIur.forEach(x => { petaIur[String(x.ID)] = x; });
      const baris = [
        '<b>🗑️ Hapus Data Transaksi / Pembayaran (Admin)</b>',
        'Pilih salah satu dari 8 data terbaru di bawah untuk dihapus, atau ketik <code>/hapus Kode</code> (contoh: <code>/hapus terakhir</code>):',
        ''
      ];
      const tombol = [];
      terbaru.forEach((t, i) => {
        const refId = String(t.ReferensiID || '').trim();
        const iur = refId ? petaIur[refId] : null;
        const tipe = iur ? 'IUR' : 'TRX';
        const targetId = iur ? iur.ID : t.ID;
        const kode = iur ? (iur.NoKuitansi || t.KodeTransaksi) : t.KodeTransaksi;
        const tanda = String(t.Jenis) === 'Pemasukan' ? '+' : '-';
        baris.push((i + 1) + '. <code>' + escHtmlTg_(kode) + '</code> | ' + escHtmlTg_(normTanggal_(t.Tanggal)) + ' | ' + tanda + escHtmlTg_(formatRupiahServer_(t.Nominal)) +
          '\n   ' + escHtmlTg_(String(t.Keterangan || '-').slice(0, 60)));
        tombol.push([{
          text: '🗑️ ' + (i + 1) + '. ' + kode + ' (' + formatRupiahServer_(t.Nominal) + ')',
          callback_data: '/hapus_tanya ' + tipe + ':' + targetId
        }]);
      });
      return { teks: baris.join('\n'), replyMarkup: { inline_keyboard: tombol } };
    }

    if (q.toLowerCase() === 'terakhir' || q.toLowerCase() === 'last') {
      const terbaru = bacaTerbaru_(SHEETS.TRANSAKSI, 1);
      if (!terbaru.length) return { teks: 'Belum ada transaksi yang bisa dihapus.' };
      const t = terbaru[0];
      const refId = String(t.ReferensiID || '').trim();
      if (refId) {
        const iur = bacaTabel_(SHEETS.IURAN, true).find(x => String(x.ID) === refId);
        if (iur) {
          const sis = bacaTabel_(SHEETS.SISWA, true).find(s => String(s.ID) === String(iur.ID_Siswa));
          return buatKonfirmasi('IUR', iur, 'Siswa: <b>' + escHtmlTg_(sis ? sis.NamaSiswa : '-') + '</b> · Periode: ' + escHtmlTg_(labelPeriodeServer_(iur.Periode)));
        }
      }
      return buatKonfirmasi('TRX', t, 'Keterangan: ' + escHtmlTg_(String(t.Keterangan || '-').slice(0, 90)));
    }

    const ql = q.toLowerCase();
    const iurCocok = bacaTabel_(SHEETS.IURAN, true).find(x =>
      String(x.NoKuitansi || '').toLowerCase() === ql || String(x.ID || '').toLowerCase() === ql
    );
    if (iurCocok) {
      const sis = bacaTabel_(SHEETS.SISWA, true).find(s => String(s.ID) === String(iurCocok.ID_Siswa));
      return buatKonfirmasi('IUR', iurCocok, 'Siswa: <b>' + escHtmlTg_(sis ? sis.NamaSiswa : '-') + '</b> · Periode: ' + escHtmlTg_(labelPeriodeServer_(iurCocok.Periode)));
    }
    const trxCocok = bacaTabel_(SHEETS.TRANSAKSI, true).find(x =>
      String(x.KodeTransaksi || '').toLowerCase() === ql || String(x.ID || '').toLowerCase() === ql
    );
    if (trxCocok) {
      const refId = String(trxCocok.ReferensiID || '').trim();
      if (refId) {
        const iur = bacaTabel_(SHEETS.IURAN, true).find(x => String(x.ID) === refId);
        if (iur) {
          const sis = bacaTabel_(SHEETS.SISWA, true).find(s => String(s.ID) === String(iur.ID_Siswa));
          return buatKonfirmasi('IUR', iur, 'Siswa: <b>' + escHtmlTg_(sis ? sis.NamaSiswa : '-') + '</b> · Periode: ' + escHtmlTg_(labelPeriodeServer_(iur.Periode)));
        }
      }
      return buatKonfirmasi('TRX', trxCocok, 'Keterangan: ' + escHtmlTg_(String(trxCocok.Keterangan || '-').slice(0, 90)));
    }
    return { teks: '⚠️ Kode "<b>' + escHtmlTg_(q) + '</b>" tidak ditemukan. Ketik <code>/hapus</code> untuk melihat daftar 8 data terbaru.' };
  }

  if (cmd === '/hapus_ya') {
    const m = String(arg || '').match(/^(IUR|TRX):(.+)$/);
    if (!m) return { teks: '⚠️ Permintaan hapus tidak valid.' };
    const tipe = m[1], targetId = m[2].trim();
    if (tipe === 'IUR') {
      const res = hapusIuranInternal_(sesiTg, targetId);
      if (!res) return { teks: 'Data iuran tersebut sudah tidak ada (mungkin sudah dihapus).' };
      const ringkas = hitungRingkasanDashboard_({ id: 'BOT', role: 'Guru' });
      return {
        teks: [
          '✅ <b>Pembayaran Iuran & Transaksi Kas Terkait Berhasil Dihapus!</b>',
          'No Kuitansi: <code>' + escHtmlTg_(res.iuran.NoKuitansi) + '</code>',
          'Periode: ' + escHtmlTg_(labelPeriodeServer_(res.iuran.Periode)),
          'Nominal: <b>' + escHtmlTg_(formatRupiahServer_(res.iuran.Nominal)) + '</b>',
          'Dihapus oleh: ' + escHtmlTg_(sesiTg.nama),
          'Saldo Kas Terbaru: <b>' + escHtmlTg_(formatRupiahServer_(ringkas.saldoSaatIni)) + '</b>'
        ].join('\n')
      };
    }
    const resT = hapusTransaksiInternal_(sesiTg, targetId, true);
    if (!resT) return { teks: 'Data transaksi tersebut sudah tidak ada (mungkin sudah dihapus).' };
    const ringkasT = hitungRingkasanDashboard_({ id: 'BOT', role: 'Guru' });
    return {
      teks: [
        '✅ <b>Transaksi Berhasil Dihapus & Saldo Dihitung Ulang!</b>',
        'Kode: <code>' + escHtmlTg_(resT.transaksi.KodeTransaksi) + '</code>',
        'Jenis: ' + escHtmlTg_(resT.transaksi.Jenis) + ' · Nominal: <b>' + escHtmlTg_(formatRupiahServer_(resT.transaksi.Nominal)) + '</b>',
        'Dihapus oleh: ' + escHtmlTg_(sesiTg.nama),
        'Saldo Kas Terbaru: <b>' + escHtmlTg_(formatRupiahServer_(ringkasT.saldoSaatIni)) + '</b>'
      ].join('\n')
    };
  }

  return null;
}

function prosesLangkahWizardTg_(state, teks, from, chatId) {
  const auth = cekAdminTelegram_(from);
  if (!auth.ok) { hapusWizardTg_(chatId, from.id); return { teks: auth.pesan }; }
  const tombolBatal = { keyboard: [[{ text: '❌ Batal Input' }]], resize_keyboard: true };
  const sesiTg = { id: 'TG:' + auth.nama, nama: 'Telegram (' + auth.nama + ')', role: 'Admin' };

  if (state.jenis === 'bayar') {
    if (state.tahap === 'siswa') {
      const res = cariSiswaTg_(teks);
      if (res.status !== 'ok') {
        const tambahan = res.status === 'ganda'
          ? '\n' + res.daftar.map(s => '• <code>' + escHtmlTg_(s.NIS) + '</code> ' + escHtmlTg_(s.NamaSiswa)).join('\n')
          : '';
        return { teks: '⚠️ Siswa tidak ditemukan unik. Ketik Nama lengkap atau NIS:' + tambahan, replyMarkup: tombolBatal };
      }
      state.data.ID_Siswa = res.siswa.ID;
      state.data.NamaSiswa = res.siswa.NamaSiswa;
      state.data.NIS = res.siswa.NIS;
      state.tahap = 'nominal';
      simpanWizardTg_(chatId, auth.id, state);
      const t = cekTunggakanLengkap_({ id: 'BOT', role: 'Guru' }, { mode: 'seluruh', q: res.siswa.NIS, status: 'semua' });
      const infoS = t.daftar.find(x => String(x.ID) === String(res.siswa.ID));
      const infoT = infoS && infoS.TotalNominal > 0
        ? ('\nTunggakan saat ini: <b>' + escHtmlTg_(formatRupiahServer_(infoS.TotalNominal)) + '</b> (' + escHtmlTg_(infoS.LabelPeriodeBelum) + ')')
        : '\nStatus saat ini: <b>Lunas penuh</b>';
      return {
        teks: '<b>💵 Bayar Siswa (Langkah 2/4)</b>\nSiswa: <b>' + escHtmlTg_(res.siswa.NamaSiswa) + '</b>' + infoT + '\n\nKetik <b>Nominal pembayaran</b> (contoh: <code>15000</code>):',
        replyMarkup: tombolBatal
      };
    }
    if (state.tahap === 'nominal') {
      const nom = parseNominalTg_(teks);
      if (!Number.isFinite(nom) || nom <= 0) {
        return { teks: '⚠️ Nominal harus angka lebih dari 0 (contoh: <code>10000</code>).', replyMarkup: tombolBatal };
      }
      state.data.Nominal = nom;
      state.tahap = 'periode';
      simpanWizardTg_(chatId, auth.id, state);
      const peng = bacaPengaturan_();
      return {
        teks: [
          '<b>💵 Bayar Siswa (Langkah 3/4)</b>',
          'Siswa: <b>' + escHtmlTg_(state.data.NamaSiswa) + '</b> · Nominal: <b>' + escHtmlTg_(formatRupiahServer_(nom)) + '</b>',
          '',
          'Ketik <b>Periode</b> pembayaran:',
          '• Ketik <code>AUTO</code> untuk lunasi otomatis dari tunggakan terlama',
          '• Contoh minggu: <code>' + escHtmlTg_(peng.periodeAktif) + '</code> atau <code>M2..M4</code>',
          '• Contoh bulan: <code>' + escHtmlTg_(peng.bulanAktif) + '</code> atau <code>2026-11..2026-12</code>'
        ].join('\n'),
        replyMarkup: { keyboard: [[{ text: 'AUTO' }, { text: peng.periodeAktif }], [{ text: '❌ Batal Input' }]], resize_keyboard: true }
      };
    }
    if (state.tahap === 'periode') {
      try { uraiDaftarPeriode_(teks, bacaPengaturan_()); } catch (err) {
        return { teks: '⚠️ ' + escHtmlTg_(err.message) + '\nCoba lagi (atau ketik <code>AUTO</code>):', replyMarkup: tombolBatal };
      }
      state.data.Periode = teks;
      state.tahap = 'ket';
      simpanWizardTg_(chatId, auth.id, state);
      return {
        teks: '<b>💵 Bayar Siswa (Langkah 4/4)</b>\nKetik <b>Keterangan</b> (atau ketik <code>-</code> untuk tanpa keterangan).\nOpsional tambahkan tanggal dengan <code>|</code>, contoh: <code>Bayar tunai | ' + hariIni_() + '</code>',
        replyMarkup: { keyboard: [[{ text: '-' }], [{ text: '❌ Batal Input' }]], resize_keyboard: true }
      };
    }
    if (state.tahap === 'ket') {
      const p = teks.split('|').map(s => s.trim());
      const ket = (!p[0] || p[0] === '-') ? 'Input via Telegram' : p[0];
      const tgl = parseTanggalTg_(p[1] || '');
      hapusWizardTg_(chatId, auth.id);
      const hasil = simpanIuranMultiPeriode_(sesiTg, {
        ID_Siswa: state.data.ID_Siswa,
        Nominal: state.data.Nominal,
        Periode: state.data.Periode,
        Tanggal: tgl,
        Keterangan: ket
      });
      const ringkas = hitungRingkasanDashboard_({ id: 'BOT', role: 'Guru' });
      const rinc = hasil.Rincian.slice(0, 10).map(r => '• ' + escHtmlTg_(labelPeriodeServer_(r.Periode)) + ' — <b>' + escHtmlTg_(formatRupiahServer_(r.Nominal)) + '</b> (' + escHtmlTg_(r.StatusBayar) + ')');
      return {
        teks: [
          '✅ <b>Pembayaran Siswa Berhasil Disimpan!</b>',
          'Siswa: <b>' + escHtmlTg_(hasil.NamaSiswa) + '</b> (' + escHtmlTg_(hasil.Kelas) + ')',
          'Tanggal: ' + escHtmlTg_(hasil.Tanggal) + ' · Total: <b>' + escHtmlTg_(formatRupiahServer_(hasil.TotalNominal)) + '</b>',
          ''
        ].concat(rinc).concat([
          '',
          hasil.SisaTunggakanSetelah > 0 ? ('Sisa tunggakan: <b>' + escHtmlTg_(formatRupiahServer_(hasil.SisaTunggakanSetelah)) + '</b>') : 'Status: <b>Lunas penuh</b>',
          'Saldo Kas Terbaru: <b>' + escHtmlTg_(formatRupiahServer_(ringkas.saldoSaatIni)) + '</b>'
        ]).join('\n'),
        replyMarkup: buatReplyKeyboardTg_(false, false, true)
      };
    }
  }

  if (state.jenis === 'masuk' || state.jenis === 'keluar') {
    const jenis = state.jenis === 'masuk' ? 'Pemasukan' : 'Pengeluaran';
    if (state.tahap === 'kategori') {
      const resK = cariKategoriTg_(teks, jenis);
      if (resK.status !== 'ok') {
        const listK = (resK.daftar || []).map((k, i) => (i + 1) + '. ' + escHtmlTg_(k.NamaKategori)).join('\n');
        return { teks: '⚠️ Pilih nomor atau nama kategori yang sesuai:\n' + listK, replyMarkup: tombolBatal };
      }
      state.data.ID_Kategori = resK.kategori.ID;
      state.data.NamaKategori = resK.kategori.NamaKategori;
      state.tahap = 'nominal';
      simpanWizardTg_(chatId, auth.id, state);
      return {
        teks: '<b>' + jenis + ' (Langkah 2/3)</b>\nKategori: <b>' + escHtmlTg_(resK.kategori.NamaKategori) + '</b>\n\nKetik <b>Nominal</b> (contoh: <code>25000</code>):',
        replyMarkup: tombolBatal
      };
    }
    if (state.tahap === 'nominal') {
      const nom = parseNominalTg_(teks);
      if (!Number.isFinite(nom) || nom <= 0) {
        return { teks: '⚠️ Nominal harus angka lebih dari 0 (contoh: <code>25000</code>).', replyMarkup: tombolBatal };
      }
      state.data.Nominal = nom;
      state.tahap = 'ket';
      simpanWizardTg_(chatId, auth.id, state);
      return {
        teks: '<b>' + jenis + ' (Langkah 3/3)</b>\nKetik <b>Keterangan</b> transaksi.\nOpsional tambahkan tanggal setelah <code>|</code>, contoh: <code>Beli spidol 3 pcs | ' + hariIni_() + '</code>',
        replyMarkup: tombolBatal
      };
    }
    if (state.tahap === 'ket') {
      const p = teks.split('|').map(s => s.trim());
      const ket = p[0];
      if (!ket) return { teks: '⚠️ Keterangan tidak boleh kosong.', replyMarkup: tombolBatal };
      const tgl = parseTanggalTg_(p[1] || '');
      hapusWizardTg_(chatId, auth.id);
      const trx = simpanTransaksiInternal_(sesiTg, {
        Tanggal: tgl, Jenis: jenis, ID_Kategori: state.data.ID_Kategori, Nominal: state.data.Nominal, Keterangan: ket
      }, '');
      return {
        teks: [
          '✅ <b>' + jenis + ' Berhasil Disimpan!</b>',
          'Kode: <code>' + escHtmlTg_(trx.KodeTransaksi) + '</code>',
          'Tanggal: ' + escHtmlTg_(trx.Tanggal),
          'Kategori: <b>' + escHtmlTg_(trx.NamaKategori) + '</b>',
          'Nominal: <b>' + escHtmlTg_(formatRupiahServer_(trx.Nominal)) + '</b>',
          'Keterangan: ' + escHtmlTg_(trx.Keterangan),
          'Saldo Kas Terbaru: <b>' + escHtmlTg_(formatRupiahServer_(trx.SaldoSetelah)) + '</b>'
        ].join('\n'),
        replyMarkup: buatReplyKeyboardTg_(false, false, true)
      };
    }
  }
  hapusWizardTg_(chatId, auth.id);
  return null;
}

function jawabCallbackTelegram_(callbackId) {
  if (SEDANG_UJI_ || !callbackId) return;
  const botToken = String(PropertiesService.getScriptProperties().getProperty('TG_BOT_TOKEN') || '').trim();
  if (!botToken) return;
  try {
    UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/answerCallbackQuery', {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ callback_query_id: String(callbackId) }),
      muteHttpExceptions: true
    });
  } catch (e) { /* abaikan */ }
}

function prosesSatuUpdateTelegram_(upd) {
  const updId = upd && upd.update_id;
  if (updId !== undefined) {
    const cache = CacheService.getScriptCache();
    const kUpd = 'TG_UPD_' + String(updId);
    if (cache.get(kUpd)) return;
    cache.put(kUpd, '1', 600);
  }

  if (upd && upd.callback_query) {
    const cb = upd.callback_query;
    jawabCallbackTelegram_(cb.id);
    if (!cb.message || !cb.message.chat || !cb.data) return;
    const chatId = String(cb.message.chat.id);
    const isGrup = cb.message.chat.type && cb.message.chat.type !== 'private';
    const isAdmin = cekAdminTelegram_(cb.from).ok;
    try { batasiLaju_('tg_cmd_' + chatId, 25, 60); } catch (err) { return; }
    const bagian = String(cb.data || '').trim().split(/\s+/);
    const cmd = bagian[0].toLowerCase().split('@')[0];
    const arg = bagian.slice(1).join(' ').trim();
    const opsi = { replyMarkup: buatReplyKeyboardTg_(isGrup, false, isAdmin) };
    if (cb.message.message_thread_id) opsi.threadId = cb.message.message_thread_id;
    let balasan = '';
    if (['/input', '/bayar', '/masuk', '/keluar', '/hapus', '/hapus_tanya', '/hapus_ya', '/hapus_batal', '/wiz_bayar', '/wiz_masuk', '/wiz_keluar'].indexOf(cmd) !== -1) {
      try {
        const resAdm = prosesPerintahAdminTg_(cmd, arg, cb.from, chatId, isGrup);
        if (resAdm) {
          balasan = resAdm.teks;
          if (resAdm.replyMarkup) opsi.replyMarkup = resAdm.replyMarkup;
        }
      } catch (err) {
        balasan = '⚠️ Gagal memproses: ' + escHtmlTg_(err && err.message ? err.message : 'Terjadi kesalahan.');
      }
    } else {
      balasan = formatBalasanTelegramCepat_(chatId, cmd, arg, cb.from);
    }
    if (balasan) {
      const res = kirimTelegram_(chatId, balasan, opsi);
      try {
        CacheService.getScriptCache().put('TG_LAST_LOG',
          teksTanggal_(new Date()) + ' | ' + cmd + ' (tombol) | chat ' + chatId + ' | ' + (res.ok ? 'OK' : ('GAGAL: ' + res.pesan)), 21600);
      } catch (err) { /* abaikan */ }
    }
    return;
  }

  const msg = upd && (upd.message || upd.edited_message || upd.channel_post);
  if (!msg || !msg.chat || !msg.text) return;
  const isAnonAdmin = msg.from && String(msg.from.username || '') === 'GroupAnonymousBot';
  if (msg.from && msg.from.is_bot && !isAnonAdmin) return;
  const chatId = String(msg.chat.id);
  const isGrup = msg.chat.type && msg.chat.type !== 'private';
  const isAdmin = cekAdminTelegram_(msg.from).ok;
  const raw = String(msg.text || '').trim();
  if (!raw) return;

  const dariTombol = petakanTombolTg_(raw);
  if (isGrup && !raw.startsWith('/') && !dariTombol) return;

  try { batasiLaju_('tg_cmd_' + chatId, 25, 60); } catch (err) { return; }

  const opsiDasar = {};
  if (msg.message_id) opsiDasar.replyTo = msg.message_id;
  if (msg.message_thread_id) opsiDasar.threadId = msg.message_thread_id;

  const teksProses = dariTombol || raw;
  const bagian = teksProses.split(/\s+/);
  const cmdMentah = bagian[0].toLowerCase().split('@')[0];
  const cmd = (dariTombol || raw.startsWith('/')) ? (cmdMentah.startsWith('/') ? cmdMentah : ('/' + cmdMentah)) : '';
  const arg = bagian.slice(1).join(' ').trim();

  if (cmd === '/batal') {
    if (msg.from && msg.from.id !== undefined) hapusWizardTg_(chatId, msg.from.id);
    kirimTelegram_(chatId, 'Input transaksi dibatalkan.', Object.assign({}, opsiDasar, { replyMarkup: buatReplyKeyboardTg_(isGrup, false, isAdmin) }));
    return;
  }

  // Cek apakah admin sedang berada dalam sesi wizard input (khusus private chat)
  if (!isGrup && !cmd && msg.from && msg.from.id !== undefined) {
    const wiz = bacaWizardTg_(chatId, msg.from.id);
    if (wiz) {
      try {
        const resWiz = prosesLangkahWizardTg_(wiz, raw, msg.from, chatId);
        if (resWiz && resWiz.teks) {
          const opsiW = Object.assign({}, opsiDasar);
          if (resWiz.replyMarkup) opsiW.replyMarkup = resWiz.replyMarkup;
          kirimTelegram_(chatId, resWiz.teks, opsiW);
          return;
        }
      } catch (err) {
        kirimTelegram_(chatId, '⚠️ ' + escHtmlTg_(err && err.message ? err.message : 'Input tidak valid.'), opsiDasar);
        return;
      }
    }
  }

  const cmdFinal = cmd || ('/' + cmdMentah);

  if (cmdFinal === '/tutupmenu') {
    const opsiTutup = Object.assign({}, opsiDasar, { replyMarkup: { remove_keyboard: true, selective: isGrup } });
    kirimTelegram_(chatId, 'Tombol keyboard disembunyikan. Ketik /menu atau /keyboard kapan saja untuk menampilkan kembali.', opsiTutup);
    return;
  }

  // Perintah input & hapus khusus Admin
  if (['/input', '/bayar', '/masuk', '/keluar', '/hapus', '/hapus_tanya', '/hapus_ya', '/hapus_batal', '/wiz_bayar', '/wiz_masuk', '/wiz_keluar'].indexOf(cmdFinal) !== -1) {
    let balasanAdm = '';
    const opsiAdm = Object.assign({}, opsiDasar);
    try {
      const resAdm = prosesPerintahAdminTg_(cmdFinal, arg, msg.from, chatId, isGrup);
      if (resAdm) {
        balasanAdm = resAdm.teks;
        if (resAdm.replyMarkup) opsiAdm.replyMarkup = resAdm.replyMarkup;
        else if (!isGrup) opsiAdm.replyMarkup = buatReplyKeyboardTg_(false, false, isAdmin);
      }
    } catch (err) {
      balasanAdm = '⚠️ Gagal mencatat transaksi: ' + escHtmlTg_(err && err.message ? err.message : 'Periksa kembali format input Anda.');
    }
    if (balasanAdm) {
      const res = kirimTelegram_(chatId, balasanAdm, opsiAdm);
      try {
        CacheService.getScriptCache().put('TG_LAST_LOG',
          teksTanggal_(new Date()) + ' | ' + cmdFinal + ' | chat ' + chatId + ' | ' + (res.ok ? 'OK' : ('GAGAL: ' + res.pesan)), 21600);
      } catch (err) { /* abaikan */ }
    }
    return;
  }

  const balasan = formatBalasanTelegramCepat_(chatId, cmdFinal, arg, msg.from);
  if (balasan) {
    const opsi = Object.assign({}, opsiDasar);
    if (cmdFinal === '/keyboard') {
      opsi.replyMarkup = buatReplyKeyboardTg_(isGrup, true, isAdmin);
    } else if (!isGrup || ['/menu', '/start', '/bantuan', '/help', '/saldo', '/belumlunas', '/tunggakan', '/laporan'].indexOf(cmdFinal) !== -1) {
      opsi.replyMarkup = buatReplyKeyboardTg_(isGrup, false, isAdmin);
    }
    const res = kirimTelegram_(chatId, balasan, opsi);
    try {
      CacheService.getScriptCache().put('TG_LAST_LOG',
        teksTanggal_(new Date()) + ' | ' + cmdFinal + ' | chat ' + chatId + ' | ' + (res.ok ? 'OK' : ('GAGAL: ' + res.pesan)), 21600);
    } catch (err) { /* abaikan */ }
  }
}

// Cache balasan terikat nomor versi sheet (otomatis segar begitu ada transaksi/iuran baru, nol baca Google Sheets berulang)
function versiDataKas_() {
  const v = versiTabel_([SHEETS.TRANSAKSI.nama, SHEETS.IURAN.nama, SHEETS.SISWA.nama, SHEETS.KATEGORI.nama]);
  return [v[SHEETS.TRANSAKSI.nama], v[SHEETS.IURAN.nama], v[SHEETS.SISWA.nama], v[SHEETS.KATEGORI.nama]].join('|');
}

function formatBalasanTelegramCepat_(chatId, cmd, arg, from) {
  if (cmd === '/id' || cmd === '/start' || cmd === '/bantuan' || cmd === '/help' || cmd === '/menu' || cmd === '/keyboard') {
    return formatBalasanTelegram_(chatId, cmd, arg, from);
  }
  const cache = CacheService.getScriptCache();
  const butuhArg = ['/cek', '/belumlunas', '/tunggakan', '/pemasukan', '/pengeluaran', '/laporan'].indexOf(cmd) !== -1;
  const kunci = 'TG_RPL_' + cmd + '_' + (butuhArg ? String(arg || 'all').trim().toLowerCase().slice(0, 40) : 'all');
  const versi = versiDataKas_();
  const tersimpan = cache.get(kunci);
  if (tersimpan) {
    try {
      const o = JSON.parse(tersimpan);
      if (o && o.v === versi && o.t) return o.t;
    } catch (e) { /* abaikan */ }
  }
  const teks = formatBalasanTelegram_(chatId, cmd, arg, from);
  if (teks) {
    try { cache.put(kunci, JSON.stringify({ v: versi, t: teks }), 300); } catch (e) { /* abaikan */ }
  }
  return teks;
}

function formatTunggakanTg_(arg) {
  const judul = escHtmlTg_(CONFIG_APP.judul);
  const raw = String(arg || '').trim();
  const sesiBot = { id: 'BOT', role: 'Guru' };
  const peng = bacaPengaturan_();
  let opsi = { mode: 'seluruh', status: 'belum' };
  if (/^\d{4}-(0[1-9]|1[0-2])-M[1-5]$/i.test(raw)) {
    opsi = { mode: 'mingguan', periode: raw.toUpperCase(), status: 'belum' };
  } else if (/^M[1-5]$/i.test(raw)) {
    opsi = { mode: 'mingguan', periode: peng.bulanAktif + '-' + raw.toUpperCase(), status: 'belum' };
  } else if (/^\d{4}-(0[1-9]|1[0-2])$/.test(raw)) {
    opsi = { mode: 'bulanan', bulan: raw, status: 'belum' };
  } else if (raw) {
    opsi = { mode: 'seluruh', q: raw, status: 'semua' };
  }
  const r = cekTunggakanLengkap_(sesiBot, opsi);
  if (opsi.q) {
    if (!r.daftar.length) return 'Data siswa "<b>' + escHtmlTg_(raw) + '</b>" tidak ditemukan.';
    const baris = ['<b>' + judul + ' — Cek Tunggakan Siswa</b>', 'Periode: <b>' + escHtmlTg_(r.labelPeriode) + '</b>', ''];
    r.daftar.slice(0, 10).forEach(x => {
      if (x.TotalNominal === 0) {
        baris.push('✅ <b>' + escHtmlTg_(x.NamaSiswa) + '</b> (' + escHtmlTg_(x.Kelas) + ') — <b>Lunas penuh</b>');
      } else {
        baris.push('⚠️ <b>' + escHtmlTg_(x.NamaSiswa) + '</b> (' + escHtmlTg_(x.Kelas) + ')' +
          '\n   Belum bayar: ' + escHtmlTg_(x.LabelPeriodeBelum) +
          '\n   Jumlah tunggakan: <b>' + x.JumlahTunggakan + ' minggu</b> · Total: <b>' + escHtmlTg_(formatRupiahServer_(x.TotalNominal)) + '</b>');
      }
    });
    return baris.join('\n');
  }
  if (!r.daftar.length) {
    return '<b>' + judul + ' — Info Tunggakan Kas</b>\nPeriode: <b>' + escHtmlTg_(r.labelPeriode) + '</b>\nSemua siswa aktif (' + r.totalSiswa + ' siswa) sudah <b>Lunas Penuh</b>!';
  }
  const baris = [
    '<b>' + judul + ' — Info Tunggakan Kas</b>',
    'Periode: <b>' + escHtmlTg_(r.labelPeriode) + '</b> · ' + escHtmlTg_(formatRupiahServer_(r.kewajibanPerMinggu)) + '/minggu',
    'Belum lunas: <b>' + r.jmlBelumLunas + ' / ' + r.totalSiswa + ' siswa</b> (' + r.totalMingguBelum + ' tunggakan)',
    ''
  ];
  r.daftar.slice(0, 30).forEach((x, i) => {
    baris.push((i + 1) + '. <b>' + escHtmlTg_(x.NamaSiswa) + '</b> (' + escHtmlTg_(x.Kelas) + ') — ' +
      escHtmlTg_(x.LabelPeriodeBelum) + ' · <b>' + x.JumlahTunggakan + ' mgg</b> · <b>' + escHtmlTg_(formatRupiahServer_(x.TotalNominal)) + '</b>');
  });
  if (r.daftar.length > 30) baris.push('... dan ' + (r.daftar.length - 30) + ' siswa lainnya.');
  baris.push(
    '',
    'Total tunggakan: <b>' + escHtmlTg_(formatRupiahServer_(r.totalTunggakanSemua)) + '</b>',
    '<i>Filter cepat: /tunggakan ' + escHtmlTg_(peng.bulanAktif) + ' · /tunggakan M3 · /tunggakan NamaSiswa</i>'
  );
  return baris.join('\n');
}

function formatArusKasTg_(jenis, arg) {
  const judul = escHtmlTg_(CONFIG_APP.judul);
  const peng = bacaPengaturan_();
  const bln = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(arg || '').trim()) ? String(arg).trim() : peng.bulanAktif;
  const petaKat = petaNama_(SHEETS.KATEGORI, 'NamaKategori');
  const petaUser = petaNama_(SHEETS.PENGGUNA, 'NamaLengkap');
  const daftar = bacaTabel_(SHEETS.TRANSAKSI, true).filter(t =>
    String(t.Jenis) === jenis && normTanggal_(t.Tanggal).slice(0, 7) === bln
  );
  const total = daftar.reduce((a, t) => a + (Number(t.Nominal) || 0), 0);
  const ikon = jenis === 'Pemasukan' ? '📈' : '📉';
  const baris = [
    ikon + ' <b>' + judul + ' — ' + jenis + ' (' + escHtmlTg_(namaBulanSingkat_(bln)) + ')</b>',
    'Total ' + jenis + ': <b>' + escHtmlTg_(formatRupiahServer_(total)) + '</b> (' + daftar.length + ' transaksi)',
    ''
  ];
  if (!daftar.length) {
    baris.push('<i>Belum ada data ' + jenis.toLowerCase() + ' pada bulan ini.</i>');
    return baris.join('\n');
  }
  daftar.slice(-10).reverse().forEach((t, i) => {
    const kat = petaKat[t.ID_Kategori] || '-';
    const penc = namaPencatatDariId_(t.DicatatOleh, petaUser);
    baris.push((i + 1) + '. <b>' + escHtmlTg_(normTanggal_(t.Tanggal)) + '</b> | <b>' + escHtmlTg_(formatRupiahServer_(t.Nominal)) + '</b>' +
      '\n   ' + escHtmlTg_(kat) + ' — ' + escHtmlTg_(String(t.Keterangan || '').slice(0, 65)) +
      '\n   <i>Oleh: ' + escHtmlTg_(penc) + '</i>');
  });
  return baris.join('\n');
}

function formatLaporanTg_(arg) {
  const judul = escHtmlTg_(CONFIG_APP.judul);
  const peng = bacaPengaturan_();
  const bln = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(arg || '').trim()) ? String(arg).trim() : peng.bulanAktif;
  const petaKat = petaNama_(SHEETS.KATEGORI, 'NamaKategori');
  const semuaTrx = bacaTabel_(SHEETS.TRANSAKSI, true);
  const batasAwal = bln + '-01', batasAkhir = bln + '-31';
  let saldoSebelum = peng.saldoAwal, totalMasuk = 0, totalKeluar = 0;
  const perKat = {};
  semuaTrx.forEach(t => {
    const tgl = normTanggal_(t.Tanggal);
    const nom = Number(t.Nominal) || 0;
    if (tgl < batasAwal) {
      saldoSebelum += String(t.Jenis) === 'Pemasukan' ? nom : -nom;
    } else if (tgl >= batasAwal && tgl <= batasAkhir) {
      if (String(t.Jenis) === 'Pemasukan') totalMasuk += nom; else totalKeluar += nom;
      const k = t.Jenis + '|' + (petaKat[t.ID_Kategori] || 'Lainnya');
      if (!perKat[k]) perKat[k] = { jenis: t.Jenis, nama: petaKat[t.ID_Kategori] || 'Lainnya', total: 0 };
      perKat[k].total += nom;
    }
  });
  const saldoAkhir = saldoSebelum + totalMasuk - totalKeluar;
  const sesiBot = { id: 'BOT', role: 'Guru' };
  const tMinggu = cekTunggakanLengkap_(sesiBot, { mode: 'mingguan', periode: peng.periodeAktif, status: 'semua' });
  const tBulan = cekTunggakanLengkap_(sesiBot, { mode: 'bulanan', bulan: bln, status: 'semua' });
  const tSemua = cekTunggakanLengkap_(sesiBot, { mode: 'seluruh', status: 'semua' });

  const baris = [
    '📑 <b>' + judul + ' — Laporan Keuangan (' + escHtmlTg_(namaBulanSingkat_(bln)) + ')</b>',
    '',
    'Saldo Awal Bulan: ' + escHtmlTg_(formatRupiahServer_(saldoSebelum)),
    'Total Pemasukan: <b>+' + escHtmlTg_(formatRupiahServer_(totalMasuk)) + '</b>',
    'Total Pengeluaran: <b>-' + escHtmlTg_(formatRupiahServer_(totalKeluar)) + '</b>',
    'Saldo Akhir: <b>' + escHtmlTg_(formatRupiahServer_(saldoAkhir)) + '</b>',
    '',
    '<b>Status Pembayaran Siswa (' + escHtmlTg_(namaBulanSingkat_(bln)) + '):</b>',
    '• Lunas penuh: <b>' + tBulan.jmlLunas + ' siswa</b> · Belum lunas: <b>' + tBulan.jmlBelumLunas + ' siswa</b>',
    '• Tunggakan Minggu Ini (' + escHtmlTg_(peng.periodeAktif) + '): <b>' + escHtmlTg_(formatRupiahServer_(tMinggu.totalTunggakanSemua)) + '</b>',
    '• Tunggakan Bulan Ini: <b>' + escHtmlTg_(formatRupiahServer_(tBulan.totalTunggakanSemua)) + '</b>',
    '• Total Tunggakan Keseluruhan (' + escHtmlTg_(tSemua.labelPeriode) + '): <b>' + escHtmlTg_(formatRupiahServer_(tSemua.totalTunggakanSemua)) + '</b>'
  ];
  const daftarKat = Object.values(perKat).sort((a, b) => b.total - a.total).slice(0, 6);
  if (daftarKat.length) {
    baris.push('', '<b>Ringkasan per Kategori:</b>');
    daftarKat.forEach(k => {
      baris.push('• ' + (k.jenis === 'Pemasukan' ? '+' : '-') + escHtmlTg_(formatRupiahServer_(k.total)) + ' (' + escHtmlTg_(k.nama) + ')');
    });
  }
  baris.push('', '<i>Unduh PDF atau Excel lengkap melalui menu Laporan di Aplikasi Kas.</i>');
  return baris.join('\n');
}

function formatBalasanTelegram_(chatId, cmd, arg, from) {
  const judul = escHtmlTg_(CONFIG_APP.judul);
  if (cmd === '/start' || cmd === '/bantuan' || cmd === '/help' || cmd === '/menu' || cmd === '/keyboard') {
    return [
      '<b>' + judul + ' — Bot Info & Input Kas</b>',
      'Pilih tombol cepat di bawah atau ketik perintah berikut:',
      '',
      '<b>Informasi Kas (Semua Anggota):</b>',
      '/saldo — Cek saldo kas & status kas saat ini',
      '/tunggakan — Cek tunggakan semua periode (bisa tambah bulan/minggu/nama)',
      '/cek <i>NIS/Nama</i> — Cek status & riwayat bayar siswa',
      '/pemasukan — Ringkasan & daftar pemasukan bulan ini',
      '/pengeluaran — Ringkasan & daftar pengeluaran bulan ini',
      '/riwayat — Lihat 10 transaksi kas terbaru',
      '/laporan — Laporan keuangan & rekap lunas/belum lunas',
      '/rekap — Ringkasan rekap kas minggu & bulan ini',
      '',
      '<b>Khusus Admin (Terdaftar):</b>',
      '/input — Menu interaktif catat bayar/pemasukan/pengeluaran',
      '/bayar <i>Nama | Nominal | Periode</i> — Catat bayar siswa',
      '/masuk <i>Nominal | Kategori | Ket</i> — Catat pemasukan',
      '/keluar <i>Nominal | Kategori | Ket</i> — Catat pengeluaran',
      '/hapus <i>[Kode / terakhir]</i> — Hapus transaksi/iuran yang salah',
      '',
      '/keyboard — Tampilkan tombol cepat · /id — Lihat Chat ID & User ID'
    ].join('\n');
  }

  if (cmd === '/id') {
    const uid = from && from.id !== undefined ? String(from.id) : '-';
    return [
      'Chat ID ruangan ini: <code>' + escHtmlTg_(chatId) + '</code>',
      'User ID Telegram Anda: <code>' + escHtmlTg_(uid) + '</code>',
      '',
      '• Salin <b>Chat ID</b> ke <i>Pengaturan Kas Kelas → Chat ID Grup / Pemantau</i>.',
      '• Salin <b>User ID</b> ke <i>Pengaturan Kas Kelas → User ID Admin Telegram</i> agar bisa input transaksi lewat Telegram.'
    ].join('\n');
  }

  if (cmd === '/saldo') {
    const r = hitungRingkasanDashboard_({ id: 'BOT', role: 'Guru' });
    const baris = [
      '<b>' + judul + ' — Info Saldo Kas</b>',
      'Periode aktif: ' + escHtmlTg_(labelPeriodeServer_(r.mingguIni)),
      '',
      'Saldo Kas Saat Ini: <b>' + escHtmlTg_(formatRupiahServer_(r.saldoSaatIni)) + '</b>',
      'Pemasukan Bulan Ini: ' + escHtmlTg_(formatRupiahServer_(r.masukBulan)),
      'Pengeluaran Bulan Ini: ' + escHtmlTg_(formatRupiahServer_(r.keluarBulan)),
      'Kas Minggu Ini: <b>' + r.jmlLunas + ' / ' + r.totalSiswa + ' siswa lunas</b>'
    ];
    if (r.kasKurang) {
      baris.push('', '⚠️ <b>Saldo di bawah batas minimum</b> (' + escHtmlTg_(formatRupiahServer_(r.batasSaldoMin)) + '). Disarankan Iuran Tambahan ' + escHtmlTg_(formatRupiahServer_(r.nominalIuranTambahan)) + '/siswa.');
    }
    return baris.join('\n');
  }

  if (cmd === '/riwayat') {
    const petaKat = petaNama_(SHEETS.KATEGORI, 'NamaKategori');
    const petaUser = petaNama_(SHEETS.PENGGUNA, 'NamaLengkap');
    const terbaru = bacaTerbaru_(SHEETS.TRANSAKSI, 10);
    if (!terbaru.length) return '<b>' + judul + ' — Riwayat Kas</b>\nBelum ada transaksi kas yang tercatat.';
    const baris = ['<b>' + judul + ' — Riwayat 10 Transaksi Terbaru</b>', ''];
    terbaru.forEach((t, i) => {
      const tanda = String(t.Jenis) === 'Pemasukan' ? '+' : '-';
      const kat = petaKat[t.ID_Kategori] || '-';
      const penc = namaPencatatDariId_(t.DicatatOleh, petaUser);
      baris.push((i + 1) + '. <b>' + escHtmlTg_(normTanggal_(t.Tanggal)) + '</b> | ' + tanda + escHtmlTg_(formatRupiahServer_(t.Nominal)) +
        '\n   ' + escHtmlTg_(kat) + ' — ' + escHtmlTg_(String(t.Keterangan || '').slice(0, 65)) +
        '\n   <i>Saldo: ' + escHtmlTg_(formatRupiahServer_(t.SaldoSetelah)) + ' · Oleh: ' + escHtmlTg_(penc) + '</i>');
    });
    return baris.join('\n');
  }

  if (cmd === '/pemasukan') {
    return formatArusKasTg_('Pemasukan', arg);
  }

  if (cmd === '/pengeluaran') {
    return formatArusKasTg_('Pengeluaran', arg);
  }

  if (cmd === '/laporan') {
    return formatLaporanTg_(arg);
  }

  if (cmd === '/rekap') {
    const peng = bacaPengaturan_();
    const per = peng.periodeAktif;
    const wajib = kewajibanUntukPeriode_(per, peng);
    const siswa = bacaTabel_(SHEETS.SISWA, true).filter(s => String(s.Status || 'Aktif') === 'Aktif');
    const semuaIuran = bacaTabel_(SHEETS.IURAN, true);
    const iuran = semuaIuran.filter(x => normPeriode_(x.Periode) === per);
    const peta = {};
    iuran.forEach(x => { const k = String(x.ID_Siswa); peta[k] = (peta[k] || 0) + (Number(x.Nominal) || 0); });
    let lunas = 0, cicil = 0, belum = 0, terkumpul = 0;
    siswa.forEach(s => {
      const b = peta[String(s.ID)] || 0;
      terkumpul += b;
      if (b >= wajib) lunas++; else if (b > 0) cicil++; else belum++;
    });
    const tb = hitungTunggakanMultiBulan_(peng, siswa, semuaIuran, null);
    return [
      '<b>' + judul + ' — Rekap Kas</b>',
      'Periode aktif: ' + escHtmlTg_(labelPeriodeServer_(per)),
      'Kewajiban: ' + escHtmlTg_(formatRupiahServer_(wajib)) + '/minggu',
      '',
      '<b>Minggu Ini:</b>',
      'Lunas: <b>' + lunas + '</b> · Cicil: <b>' + cicil + '</b> · Belum Bayar: <b>' + belum + '</b>',
      'Terkumpul: <b>' + escHtmlTg_(formatRupiahServer_(terkumpul)) + '</b> dari ' + escHtmlTg_(formatRupiahServer_(siswa.length * wajib)),
      '',
      '<b>Rekap Tunggakan ' + escHtmlTg_(tb.labelRentang) + ' (Minggu 1–4):</b>',
      'Lunas penuh: <b>' + tb.jmlLunasPenuh + '</b> siswa · Belum lunas: <b>' + tb.jmlMenunggak + '</b> siswa',
      'Total tunggakan: <b>' + escHtmlTg_(formatRupiahServer_(tb.totalTunggakanSemua)) + '</b>'
    ].join('\n');
  }

  if (cmd === '/belumlunas' || cmd === '/tunggakan') {
    return formatTunggakanTg_(arg);
  }

  if (cmd === '/cek') {
    const q = String(arg || '').trim().toLowerCase();
    if (q.length < 2) return 'Ketik NIS atau nama siswa setelah perintah /cek.\nContoh: <code>/cek 2026001</code> atau <code>/cek Rafano</code>';
    const semuaSiswa = bacaTabel_(SHEETS.SISWA, true).filter(s => String(s.Status || 'Aktif') === 'Aktif');
    const cocok = semuaSiswa.filter(s => String(s.NIS).toLowerCase() === q || String(s.NamaSiswa).toLowerCase().indexOf(q) !== -1);
    if (!cocok.length) return 'Data siswa dengan kata kunci "<b>' + escHtmlTg_(arg) + '</b>" tidak ditemukan.';
    if (cocok.length > 5) {
      return 'Ditemukan ' + cocok.length + ' siswa yang cocok. Ketik nama lebih lengkap atau gunakan NIS:\n' +
        cocok.slice(0, 8).map(s => '- <code>' + escHtmlTg_(s.NIS) + '</code> ' + escHtmlTg_(s.NamaSiswa) + ' (' + escHtmlTg_(s.Kelas) + ')').join('\n');
    }
    const peng = bacaPengaturan_();
    const bln = peng.bulanAktif;
    const perTamb = bln + '-TAMBAHAN';
    const semuaIuran = bacaTabel_(SHEETS.IURAN, true);
    const tbSemua = hitungTunggakanMultiBulan_(peng, cocok, semuaIuran, null);
    const blok = [];
    cocok.forEach(s => {
      const riw = semuaIuran.filter(x => String(x.ID_Siswa) === String(s.ID));
      const itemT = tbSemua.daftar.find(x => String(x.ID) === String(s.ID)) || null;
      const bayarTamb = riw.filter(x => normPeriode_(x.Periode) === perTamb).reduce((a, x) => a + (Number(x.Nominal) || 0), 0);
      const garis = [
        '<b>' + escHtmlTg_(s.NamaSiswa) + '</b> (' + escHtmlTg_(s.Kelas) + ' · NIS <code>' + escHtmlTg_(s.NIS) + '</code>)',
        'Periode dipantau: <b>' + escHtmlTg_(tbSemua.labelRentang) + '</b> (Minggu 1–4)'
      ];
      if (itemT && itemT.RincianBulan && itemT.RincianBulan.length) {
        garis.push('Tunggakan per bulan:');
        itemT.RincianBulan.forEach(rb => {
          garis.push('• <b>' + escHtmlTg_(rb.labelBulan) + '</b>: ' + escHtmlTg_(rb.labelMinggu) + ' — kurang <b>' + escHtmlTg_(formatRupiahServer_(rb.kurang)) + '</b>');
        });
        garis.push('Total belum lunas: <b>' + escHtmlTg_(formatRupiahServer_(itemT.Kurang)) + '</b>');
      } else {
        garis.push('Status: <b>Lunas Penuh (' + escHtmlTg_(tbSemua.labelRentang) + ')</b>');
      }
      if (bayarTamb > 0) {
        const stTamb = bayarTamb >= peng.nominalIuranTambahan ? 'Lunas' : ('Cicil (kurang ' + formatRupiahServer_(peng.nominalIuranTambahan - bayarTamb) + ')');
        garis.push('Iuran Tambahan ' + escHtmlTg_(bln) + ': <b>' + escHtmlTg_(stTamb) + '</b>');
      }
      const akhir = riw.slice(-5).reverse();
      if (akhir.length) {
        garis.push('Riwayat bayar terakhir:');
        akhir.forEach(x => {
          garis.push('• ' + escHtmlTg_(normTanggal_(x.Tanggal)) + ' | ' + escHtmlTg_(labelPeriodeServer_(x.Periode)) + ' | ' + escHtmlTg_(formatRupiahServer_(x.Nominal)) + ' (' + escHtmlTg_(x.StatusBayar) + ')');
        });
      } else {
        garis.push('<i>Belum ada riwayat pembayaran.</i>');
      }
      blok.push(garis.join('\n'));
    });
    return blok.join('\n\n');
  }

  return 'Perintah tidak dikenali. Ketik /bantuan untuk melihat daftar perintah kas.';
}
// ===== AKHIR BLOK: TELEGRAM =====
