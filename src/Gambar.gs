// ===== BLOK: GAMBAR =====
const GAMBAR_TIPE_ = ['image/jpeg'], GAMBAR_MAKS_ = 2 * 1024 * 1024, GAMBAR_PER_6JAM_ = 40;

function folderGambar_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_GAMBAR');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* terhapus: buat baru */ } }
  const f = DriveApp.createFolder(CONFIG_APP.judul + ' - Gambar');
  props.setProperty('FOLDER_GAMBAR', f.getId());
  return f;
}

function jenisGambar_(b) {
  const u = i => b[i] & 0xff, n = b.length;
  if (n > 3 && u(0) === 0xFF && u(1) === 0xD8 && u(2) === 0xFF && u(n - 2) === 0xFF && u(n - 1) === 0xD9) return 'image/jpeg';
  if (b.length > 8 && u(0) === 0x89 && u(1) === 0x50 && u(2) === 0x4E && u(3) === 0x47) return 'image/png';
  if (b.length > 12 && String.fromCharCode(u(0), u(1), u(2), u(3)) === 'RIFF' && String.fromCharCode(u(8), u(9), u(10), u(11)) === 'WEBP') return 'image/webp';
  return '';
}

function simpanGambar_(data, awalan, sesi) {
  if (!data || typeof data.isi !== 'string' || data.isi.length > GAMBAR_MAKS_ * 1.4) throw new Error('Gambar tidak terbaca atau terlalu besar. Pilih ulang.');
  batasiLaju_('unggah_' + (sesi ? sesi.id : '-'), GAMBAR_PER_6JAM_, 21600);
  const bytes = Utilities.base64Decode(data.isi);
  if (!bytes.length || bytes.length > GAMBAR_MAKS_) throw new Error('Ukuran gambar maksimal 2 MB.');
  const tipe = jenisGambar_(bytes);
  if (GAMBAR_TIPE_.indexOf(tipe) === -1) throw new Error('File harus foto/gambar. Pilih ulang.');
  const ekor = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' }[tipe];
  const nama = String(awalan || 'nota').replace(/[^\w-]/g, '_').slice(0, 40) + '_' + Date.now() + ekor;
  const file = folderGambar_().createFile(Utilities.newBlob(bytes, tipe, nama));
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e) {
    file.setTrashed(true);
    throw new Error('Akun Google ini tidak mengizinkan berbagi file ke "siapa saja yang punya link", jadi gambar tidak bisa tampil. Pakai akun Gmail biasa atau minta admin Workspace mengizinkan.');
  }
  return file.getId();
}

function buangGambar_(id) {
  const folder = PropertiesService.getScriptProperties().getProperty('FOLDER_GAMBAR');
  if (!id || !folder) return;
  try {
    const f = DriveApp.getFileById(String(id)), induk = f.getParents();
    while (induk.hasNext()) if (induk.next().getId() === folder) { f.setTrashed(true); return; }
  } catch (e) { /* sudah tidak ada */ }
}
// ===== AKHIR BLOK: GAMBAR =====

// ===== BLOK: BACKUP =====
function folderBackup_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('FOLDER_BACKUP');
  if (id) { try { const f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* buat baru */ } }
  const f = DriveApp.createFolder(CONFIG_APP.judul + ' - Backup');
  props.setProperty('FOLDER_BACKUP', f.getId());
  return f;
}

function jalankanBackup_(sesi, jenis) {
  return denganKunci_(() => {
    const waktu = teksTanggal_(new Date());
    const cap = waktu.replace(/[: ]/g, '-');
    const namaFile = CONFIG_APP.judul + ' - Backup ' + cap;
    const salinan = DriveApp.getFileById(ID_SPREADSHEET).makeCopy(namaFile, folderBackup_());
    const link = salinan.getUrl();
    const baris = tambahBaris_(SHEETS.BACKUP, {
      Waktu: waktu,
      NamaFile: namaFile,
      LinkDrive: link,
      Jenis: jenis === 'Otomatis' ? 'Otomatis' : 'Manual',
      ID_Pengguna: sesi ? String(sesi.id) : 'SISTEM',
      NamaPengguna: sesi ? String(sesi.nama) : 'Backup Otomatis'
    });
    catatAudit_(sesi, 'TAMBAH', SHEETS.BACKUP.nama, baris.ID, 'Backup ' + baris.Jenis + ': ' + namaFile);
    return baris;
  });
}
// ===== AKHIR BLOK: BACKUP =====
