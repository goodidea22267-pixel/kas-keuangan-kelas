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

    const props = PropertiesService.getScriptProperties();
    props.setProperty('TG_AKTIF', aktif);
    props.setProperty('TG_CHAT_ID', chatRaw);
    props.setProperty('TG_RELAY_URL', relayUrl);
    props.setProperty('TG_NOTIF_BAYAR', notifBayar);
    props.setProperty('TG_NOTIF_PENGELUARAN', notifPengeluaran);
    props.setProperty('TG_NOTIF_KAS_KURANG', notifKasKurang);
    if (tokenBaru) props.setProperty('TG_BOT_TOKEN', tokenBaru);
    if (secretBaru) props.setProperty('TG_WEBHOOK_SECRET', secretBaru);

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
  const bln = String(bulanOpsional || peng.bulanAktif || hariIni_().slice(0, 7)).slice(0, 7);
  const r = hitungTunggakanBulan_(bln, peng);
  if (!r.daftar.length) {
    return '<b>' + judul + ' — Info Tunggakan Kas (Minggu 1–4)</b>\nBulan: ' + escHtmlTg_(r.bulan) +
      '\nSemua siswa aktif (' + r.totalSiswa + ' siswa) sudah <b>Lunas Penuh</b> untuk Minggu 1–4!';
  }
  const baris = [
    '<b>' + judul + ' — Info Tunggakan Kas (Minggu 1–4)</b>',
    'Bulan: <b>' + escHtmlTg_(r.bulan) + '</b> · Kewajiban: ' + escHtmlTg_(formatRupiahServer_(r.kewajibanPerMinggu)) + '/minggu (' + escHtmlTg_(formatRupiahServer_(r.targetSebulan)) + '/bulan)',
    'Siswa belum lunas: <b>' + r.jmlMenunggak + ' / ' + r.totalSiswa + ' siswa</b>',
    ''
  ];
  r.daftar.slice(0, 35).forEach((x, i) => {
    baris.push((i + 1) + '. <b>' + escHtmlTg_(x.NamaSiswa) + '</b> (' + escHtmlTg_(x.Kelas) + ') — ' +
      escHtmlTg_(x.LabelMingguBelum) + ' · Total belum lunas: <b>' + escHtmlTg_(formatRupiahServer_(x.Kurang)) + '</b>');
  });
  if (r.daftar.length > 35) baris.push('... dan ' + (r.daftar.length - 35) + ' siswa lainnya.');
  baris.push('', 'Total seluruh tunggakan (Minggu 1–4): <b>' + escHtmlTg_(formatRupiahServer_(r.totalTunggakanSemua)) + '</b>');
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

    const daftarPerintah = [
      { command: 'menu', description: 'Tampilkan tombol menu cepat & Aplikasi Kas' },
      { command: 'saldo', description: 'Cek saldo kas kelas saat ini' },
      { command: 'riwayat', description: 'Lihat 10 transaksi kas terbaru' },
      { command: 'cek', description: 'Cek status kas siswa (/cek NIS atau Nama)' },
      { command: 'rekap', description: 'Rekap kas minggu ini & bulan ini' },
      { command: 'belumlunas', description: 'Info tunggakan kas penuh Minggu 1–4 & total belum lunas' },
      { command: 'keyboard', description: 'Tampilkan tombol keyboard cepat di bawah chat' },
      { command: 'id', description: 'Lihat Chat ID grup/chat ini' },
      { command: 'bantuan', description: 'Panduan perintah bot kas' }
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
    if (CONFIG_APP.publicAppUrl) {
      try {
        UrlFetchApp.fetch(TG_API_BASE_ + botToken + '/setChatMenuButton', {
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify({
            menu_button: {
              type: 'web_app',
              text: 'Aplikasi Kas',
              web_app: { url: CONFIG_APP.publicAppUrl }
            }
          }),
          muteHttpExceptions: true
        });
      } catch (e) { /* abaikan */ }
    }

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
  '📊 Rekap Kas': '/rekap',
  '⚠️ Tunggakan M1–M4': '/belumlunas',
  '🔍 Cek Siswa': '/cek',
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
        [{ text: '💰 Saldo Kas' }, { text: '📋 Riwayat Kas' }],
        [{ text: '📊 Rekap Kas' }, { text: '⚠️ Tunggakan M1–M4' }],
        [{ text: '🔍 Cek Siswa' }, { text: 'ℹ️ Bantuan' }],
        [{ text: '📱 Buka Aplikasi Kas', web_app: { url: urlApp } }]
      ],
      resize_keyboard: true,
      is_persistent: true,
      input_field_placeholder: 'Pilih menu atau ketik /cek Nama...'
    };
  }
  if (paksaKeyboard) {
    return {
      keyboard: [
        [{ text: '💰 Saldo Kas' }, { text: '📋 Riwayat Kas' }],
        [{ text: '📊 Rekap Kas' }, { text: '⚠️ Tunggakan M1–M4' }],
        [{ text: '🔍 Cek Siswa' }, { text: '❌ Tutup Menu' }]
      ],
      resize_keyboard: true,
      selective: true,
      input_field_placeholder: 'Pilih menu atau ketik /cek Nama...'
    };
  }
  return {
    inline_keyboard: [
      [{ text: '💰 Saldo Kas', callback_data: '/saldo' }, { text: '📋 Riwayat', callback_data: '/riwayat' }],
      [{ text: '📊 Rekap Kas', callback_data: '/rekap' }, { text: '⚠️ Tunggakan M1–M4', callback_data: '/belumlunas' }],
      [{ text: '📱 Buka Aplikasi Kas', url: urlApp }]
    ]
  };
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
    try { batasiLaju_('tg_cmd_' + chatId, 25, 60); } catch (err) { return; }
    const bagian = String(cb.data || '').trim().split(/\s+/);
    const cmd = bagian[0].toLowerCase().split('@')[0];
    const arg = bagian.slice(1).join(' ').trim();
    const balasan = formatBalasanTelegramCepat_(chatId, cmd, arg);
    if (balasan) {
      const opsi = { replyMarkup: buatReplyKeyboardTg_(isGrup, false) };
      if (cb.message.message_thread_id) opsi.threadId = cb.message.message_thread_id;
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
  const raw = String(msg.text || '').trim();
  if (!raw) return;

  const dariTombol = petakanTombolTg_(raw);
  if (isGrup && !raw.startsWith('/') && !dariTombol) return;

  try { batasiLaju_('tg_cmd_' + chatId, 25, 60); } catch (err) { return; }
  const teksProses = dariTombol || raw;
  const bagian = teksProses.split(/\s+/);
  const cmdMentah = bagian[0].toLowerCase().split('@')[0];
  const cmd = cmdMentah.startsWith('/') ? cmdMentah : ('/' + cmdMentah);
  const arg = bagian.slice(1).join(' ').trim();

  if (cmd === '/tutupmenu') {
    const opsiTutup = { replyMarkup: { remove_keyboard: true, selective: isGrup } };
    if (msg.message_id) opsiTutup.replyTo = msg.message_id;
    if (msg.message_thread_id) opsiTutup.threadId = msg.message_thread_id;
    kirimTelegram_(chatId, 'Tombol keyboard disembunyikan. Ketik /menu atau /keyboard kapan saja untuk menampilkan kembali.', opsiTutup);
    return;
  }

  const balasan = formatBalasanTelegramCepat_(chatId, cmd, arg);
  if (balasan) {
    const opsi = {};
    if (msg.message_id) opsi.replyTo = msg.message_id;
    if (msg.message_thread_id) opsi.threadId = msg.message_thread_id;
    if (cmd === '/keyboard') {
      opsi.replyMarkup = buatReplyKeyboardTg_(isGrup, true);
    } else if (!isGrup || cmd === '/menu' || cmd === '/start' || cmd === '/bantuan' || cmd === '/help' || cmd === '/saldo' || cmd === '/belumlunas') {
      opsi.replyMarkup = buatReplyKeyboardTg_(isGrup, false);
    }
    const res = kirimTelegram_(chatId, balasan, opsi);
    try {
      CacheService.getScriptCache().put('TG_LAST_LOG',
        teksTanggal_(new Date()) + ' | ' + cmd + ' | chat ' + chatId + ' | ' + (res.ok ? 'OK' : ('GAGAL: ' + res.pesan)), 21600);
    } catch (err) { /* abaikan */ }
  }
}

// Cache balasan terikat nomor versi sheet (otomatis segar begitu ada transaksi/iuran baru, nol baca Google Sheets berulang)
function versiDataKas_() {
  const v = versiTabel_([SHEETS.TRANSAKSI.nama, SHEETS.IURAN.nama, SHEETS.SISWA.nama, SHEETS.KATEGORI.nama]);
  return [v[SHEETS.TRANSAKSI.nama], v[SHEETS.IURAN.nama], v[SHEETS.SISWA.nama], v[SHEETS.KATEGORI.nama]].join('|');
}

function formatBalasanTelegramCepat_(chatId, cmd, arg) {
  if (cmd === '/id' || cmd === '/start' || cmd === '/bantuan' || cmd === '/help' || cmd === '/menu' || cmd === '/keyboard') {
    return formatBalasanTelegram_(chatId, cmd, arg);
  }
  const cache = CacheService.getScriptCache();
  const kunci = 'TG_RPL_' + cmd + '_' + (cmd === '/cek' ? String(arg || '').trim().toLowerCase().slice(0, 40) : 'all');
  const versi = versiDataKas_();
  const tersimpan = cache.get(kunci);
  if (tersimpan) {
    try {
      const o = JSON.parse(tersimpan);
      if (o && o.v === versi && o.t) return o.t;
    } catch (e) { /* abaikan */ }
  }
  const teks = formatBalasanTelegram_(chatId, cmd, arg);
  if (teks) {
    try { cache.put(kunci, JSON.stringify({ v: versi, t: teks }), 300); } catch (e) { /* abaikan */ }
  }
  return teks;
}

function formatBalasanTelegram_(chatId, cmd, arg) {
  const judul = escHtmlTg_(CONFIG_APP.judul);
  if (cmd === '/start' || cmd === '/bantuan' || cmd === '/help' || cmd === '/menu' || cmd === '/keyboard') {
    return [
      '<b>' + judul + ' — Bot Info Kas</b>',
      'Pilih tombol cepat di bawah atau ketik perintah berikut:',
      '',
      '/saldo — Cek saldo kas & status kas saat ini',
      '/riwayat — Lihat 10 transaksi kas terbaru',
      '/rekap — Ringkasan rekap kas minggu & bulan ini',
      '/belumlunas — Info tunggakan penuh Minggu 1–4 & total belum lunas',
      '/cek <i>NIS atau Nama</i> — Cek status & riwayat bayar siswa',
      'Contoh: <code>/cek 2026001</code> atau <code>/cek Rafano</code>',
      '/keyboard — Tampilkan tombol keyboard cepat',
      '/id — Tampilkan Chat ID grup/chat ini'
    ].join('\n');
  }

  if (cmd === '/id') {
    return 'Chat ID ruangan ini: <code>' + escHtmlTg_(chatId) + '</code>\nSalin angka tersebut ke menu <b>Backup & Pengaturan → Chat ID Grup / Pemantau</b>.';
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
    const terbaru = bacaTerbaru_(SHEETS.TRANSAKSI, 10);
    if (!terbaru.length) return '<b>' + judul + ' — Riwayat Kas</b>\nBelum ada transaksi kas yang tercatat.';
    const baris = ['<b>' + judul + ' — Riwayat 10 Transaksi Terbaru</b>', ''];
    terbaru.forEach((t, i) => {
      const tanda = String(t.Jenis) === 'Pemasukan' ? '+' : '-';
      const kat = petaKat[t.ID_Kategori] || '-';
      baris.push((i + 1) + '. <b>' + escHtmlTg_(normTanggal_(t.Tanggal)) + '</b> | ' + tanda + escHtmlTg_(formatRupiahServer_(t.Nominal)) +
        '\n   ' + escHtmlTg_(kat) + ' — ' + escHtmlTg_(String(t.Keterangan || '').slice(0, 70)) +
        '\n   <i>Saldo: ' + escHtmlTg_(formatRupiahServer_(t.SaldoSetelah)) + '</i>');
    });
    return baris.join('\n');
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
    const tb = hitungTunggakanBulan_(peng.bulanAktif, peng, siswa, semuaIuran);
    return [
      '<b>' + judul + ' — Rekap Kas</b>',
      'Periode aktif: ' + escHtmlTg_(labelPeriodeServer_(per)),
      'Kewajiban: ' + escHtmlTg_(formatRupiahServer_(wajib)) + '/minggu',
      '',
      '<b>Minggu Ini:</b>',
      'Lunas: <b>' + lunas + '</b> · Cicil: <b>' + cicil + '</b> · Belum Bayar: <b>' + belum + '</b>',
      'Terkumpul: <b>' + escHtmlTg_(formatRupiahServer_(terkumpul)) + '</b> dari ' + escHtmlTg_(formatRupiahServer_(siswa.length * wajib)),
      '',
      '<b>Rekap Bulan ' + escHtmlTg_(tb.bulan) + ' (Minggu 1–4):</b>',
      'Lunas penuh M1–M4: <b>' + tb.jmlLunasPenuh + '</b> siswa',
      'Belum lunas M1–M4: <b>' + tb.jmlMenunggak + '</b> siswa',
      'Total tunggakan M1–M4: <b>' + escHtmlTg_(formatRupiahServer_(tb.totalTunggakanSemua)) + '</b>'
    ].join('\n');
  }

  if (cmd === '/belumlunas') {
    return formatPesanTunggakanBulan_();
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
    const wajib = Number(peng.kewajibanIuran) || 5000;
    const perTamb = bln + '-TAMBAHAN';
    const semuaIuran = bacaTabel_(SHEETS.IURAN, true);
    const blok = [];
    cocok.forEach(s => {
      const riw = semuaIuran.filter(x => String(x.ID_Siswa) === String(s.ID));
      const bayarPerMgg = { 1: 0, 2: 0, 3: 0, 4: 0 };
      riw.forEach(x => {
        const m = normPeriode_(x.Periode).match(/^(\d{4}-\d{2})-M([1-4])$/);
        if (m && m[1] === bln) bayarPerMgg[Number(m[2])] += Number(x.Nominal) || 0;
      });
      const belumNums = [];
      let totalKurang = 0;
      const barisMgg = [1, 2, 3, 4].map(mg => {
        const b = bayarPerMgg[mg] || 0;
        const k = Math.max(0, wajib - b);
        if (k > 0) { belumNums.push(mg); totalKurang += k; }
        const st = b >= wajib ? 'Lunas (' + formatRupiahServer_(b) + ')' : (b > 0 ? 'Cicil (kurang ' + formatRupiahServer_(k) + ')' : 'Belum Bayar (' + formatRupiahServer_(wajib) + ')');
        return '• Minggu ' + mg + ': <b>' + escHtmlTg_(st) + '</b>';
      });
      const bayarTamb = riw.filter(x => normPeriode_(x.Periode) === perTamb).reduce((a, x) => a + (Number(x.Nominal) || 0), 0);
      const garis = [
        '<b>' + escHtmlTg_(s.NamaSiswa) + '</b> (' + escHtmlTg_(s.Kelas) + ' · NIS <code>' + escHtmlTg_(s.NIS) + '</code>)',
        'Status Kas ' + escHtmlTg_(bln) + ' (Minggu 1–4):',
        ...barisMgg,
        totalKurang > 0
          ? 'Total belum lunas (' + escHtmlTg_(ringkasRentangMinggu_(belumNums)) + '): <b>' + escHtmlTg_(formatRupiahServer_(totalKurang)) + '</b>'
          : 'Status Bulan Ini: <b>Lunas Penuh (Minggu 1–4)</b>'
      ];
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
