// ===== BLOK: AUTH =====
function respon_(fn) {
  try { return { ok: true, data: fn() }; }
  catch (e) {
    const pesan = String((e && e.message) || e);
    const internal = !e || (e.name && e.name !== 'Error') || /^Exception|Service |timed out|too large|Argument|quota|Limit Exceeded|Invalid argument|permission|izin akses/i.test(pesan) || /[\w-]{25,}/.test(pesan);
    if (internal && !e.sesiHabis) { console.error(e); return { ok: false, pesan: 'Terjadi gangguan di server. Coba lagi sebentar lagi.', sesiHabis: false }; }
    return { ok: false, pesan: pesan.slice(0, 300), sesiHabis: !!(e && e.sesiHabis) };
  }
}

function cekPemilik_() {
  const aktif = Session.getActiveUser().getEmail();
  if (!aktif || aktif !== Session.getEffectiveUser().getEmail()) {
    throw new Error('Fungsi ini hanya boleh dijalankan pemilik dari editor Apps Script.');
  }
}

function batasiLaju_(kunci, maks, detik) {
  const cache = CacheService.getScriptCache();
  const jendela = Math.floor(Date.now() / 1000 / detik);
  const k = 'LAJU_' + String(kunci).toLowerCase().slice(0, 80) + '_' + jendela;
  const n = Number(cache.get(k) || 0);
  if (n >= maks) throw new Error('Terlalu banyak permintaan. Coba lagi beberapa saat lagi.');
  cache.put(k, String(n + 1), detik + 5);
}

function buatPasswordAcak_() {
  let p = '';
  while (!/[a-z]/.test(p) || !/\d/.test(p)) p = Utilities.getUuid().replace(/-/g, '').slice(0, 14);
  return p;
}

function heksa_(bytes) { return bytes.map(b => ('0' + (b & 0xff).toString(16)).slice(-2)).join(''); }

function hashPassword_(plain, salt, iterasi) {
  const g = salt || Utilities.getUuid().replace(/-/g, '');
  const n = iterasi || ITERASI_HASH;
  const kunci = Utilities.newBlob(String(plain)).getBytes();
  let h = Utilities.computeHmacSha256Signature(Utilities.newBlob(g).getBytes(), kunci);
  for (let i = 1; i < n; i++) h = Utilities.computeHmacSha256Signature(h, kunci);
  return 'v2$' + n + '$' + g + '$' + heksa_(h);
}

function samaPersis_(a, b) {
  a = String(a); b = String(b);
  let beda = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) beda |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return beda === 0;
}

function cocokPassword_(plain, tersimpan) {
  const s = String(tersimpan || '');
  const p = s.split('$');
  if (p[0] !== 'v2' || p.length !== 4) return false;
  const n = Number(p[1]);
  if (!Number.isInteger(n) || n < 1 || n > 100000) return false;
  return samaPersis_(hashPassword_(plain, p[2], n), s);
}

function perluHashUlang_(tersimpan) {
  const p = String(tersimpan || '').split('$');
  return !(p[0] === 'v2' && Number(p[1]) === ITERASI_HASH);
}

function validasiPassword_(password, username) {
  const p = String(password || '');
  if (p.length < 8 || p.length > 100) throw new Error('Password 8 sampai 100 karakter.');
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) throw new Error('Password harus memuat huruf dan angka.');
  if (username && p.toLowerCase() === String(username).toLowerCase()) throw new Error('Password tidak boleh sama dengan username.');
  return p;
}

const USERNAME_AKUN_BERSAMA_ = 'gurusiswa';
const SESI_MAKS_MS_ = 7 * 24 * 3600 * 1000;
function versiGagal_() { return PropertiesService.getScriptProperties().getProperty('VERSI_GAGAL') || '1'; }
function versiSesi_() { return PropertiesService.getScriptProperties().getProperty('VERSI_SESI') || '1'; }
function sidikPassword_(hash) { return String(hash || '').slice(-12); }

function cekSesi_(token, roles) {
  const cache = CacheService.getScriptCache();
  const json = typeof token === 'string' && /^[0-9a-f]{64}$/.test(token) ? cache.get('SESS_' + token) : null;
  const sesi = json ? JSON.parse(json) : null;
  const u = sesi && sesi.v === versiSesi_() && Date.now() - Number(sesi.t || 0) < SESI_MAKS_MS_
    ? bacaTabel_(SHEETS.PENGGUNA, true).find(x => String(x.ID) === sesi.id) : null;
  if (!u || String(u.Status || 'Aktif') !== 'Aktif' || String(u.Role) !== sesi.role
    || sidikPassword_(u.Password) !== sesi.h) {
    if (token) cache.remove('SESS_' + token);
    const e = new Error('Sesi berakhir. Silakan masuk kembali.');
    e.sesiHabis = true;
    throw e;
  }
  cache.put('SESS_' + token, json, SESSION_DURATION_SEC);
  batasiLaju_('aksi_' + sesi.id, String(sesi.username || '').toLowerCase() === USERNAME_AKUN_BERSAMA_ ? 1200 : 300, 60);
  if (roles && roles.indexOf(sesi.role) === -1) throw new Error('Anda tidak memiliki akses ke fitur ini.');
  return sesi;
}

function login(username, password) {
  return respon_(() => {
    const salah = 'Username atau password salah.';
    const u = String(username || '').trim();
    const p = String(password || '');
    if (!u || !p || u.length > 50 || p.length > 100) throw new Error(salah);
    const cache = CacheService.getScriptCache();
    const kunciGagal = 'GAGAL_' + versiGagal_() + '_' + u.toLowerCase().slice(0, 60) + '_' + Math.floor(Date.now() / 300000);
    const kunciSkrip = LockService.getScriptLock();
    if (!kunciSkrip.tryLock(5000)) throw new Error('Server sedang sibuk. Coba lagi.');
    let gagal;
    try { gagal = Number(cache.get(kunciGagal) || 0); if (gagal < 5) cache.put(kunciGagal, String(gagal + 1), 360); }
    finally { kunciSkrip.releaseLock(); }
    if (gagal >= 5) throw new Error('Terlalu banyak percobaan gagal. Coba lagi dalam beberapa menit.');
    const user = bacaTabel_(SHEETS.PENGGUNA, true).find(x => String(x.Username).toLowerCase() === u.toLowerCase());
    const cocok = cocokPassword_(p, user ? user.Password : 'v2$' + ITERASI_HASH + '$palsu$0') && !!user;
    if (!cocok) throw new Error(salah);
    const st = String(user.Status || 'Aktif');
    if (st === 'Menunggu') throw new Error('Akun Anda masih menunggu persetujuan Admin.');
    if (st !== 'Aktif') throw new Error('Akun ini dinonaktifkan. Hubungi Admin.');
    let hash = String(user.Password);
    if (perluHashUlang_(hash)) { hash = hashPassword_(p); ubahBaris_(SHEETS.PENGGUNA, String(user.ID), { Password: hash }); }
    cache.remove(kunciGagal);
    const token = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
    const sesi = { id: String(user.ID), username: String(user.Username), nama: String(user.NamaLengkap),
      role: String(user.Role), v: versiSesi_(), h: sidikPassword_(hash), t: Date.now() };
    cache.put('SESS_' + token, JSON.stringify(sesi), SESSION_DURATION_SEC);
    return { token: token, user: { id: sesi.id, username: sesi.username, nama: sesi.nama, role: sesi.role } };
  });
}

function keluar(token) {
  return respon_(() => { if (token) CacheService.getScriptCache().remove('SESS_' + String(token).slice(0, 80)); return true; });
}

function gantiPasswordSaya(token, lama, baru) {
  return respon_(() => {
    const sesi = cekSesi_(token, null);
    if (String(sesi.username || '').toLowerCase() === USERNAME_AKUN_BERSAMA_) {
      throw new Error('Password akun bersama Guru & Siswa dikunci. Hanya Admin yang dapat mengubahnya di Kelola Pengguna.');
    }
    batasiLaju_('gantipw_' + sesi.id, 5, 300);
    const u = bacaTabel_(SHEETS.PENGGUNA, false).find(x => String(x.ID) === sesi.id);
    if (!u || !cocokPassword_(String(lama || ''), u.Password)) throw new Error('Password lama salah.');
    const pw = validasiPassword_(baru, u.Username);
    if (pw === String(lama)) throw new Error('Password baru harus berbeda dari password lama.');
    const hash = hashPassword_(pw);
    ubahBaris_(SHEETS.PENGGUNA, sesi.id, { Password: hash });
    sesi.h = sidikPassword_(hash);
    CacheService.getScriptCache().put('SESS_' + token, JSON.stringify(sesi), SESSION_DURATION_SEC);
    return true;
  });
}

function penggunaKeKlien_(u) {
  return { ID: u.ID, Username: u.Username, NamaLengkap: u.NamaLengkap, Role: u.Role, Status: u.Status || 'Aktif' };
}
// ===== AKHIR BLOK: AUTH =====

// ===== BLOK: KELOLA_PENGGUNA =====
function daftarPengguna(token, opsi) {
  return respon_(() => {
    cekSesi_(token, ['Admin']);
    opsi = opsi || {};
    return halaman_(SHEETS.PENGGUNA, {
      q: opsi.q, mulai: opsi.mulai, jumlah: opsi.jumlah || 25,
      kolom: ['ID', 'Username', 'NamaLengkap', 'Role', 'Status']
    });
  });
}

function simpanPengguna(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const id = input && input.ID ? String(input.ID) : '';
    const username = String(input && input.Username || '').trim().toLowerCase();
    if (!/^[a-z0-9._-]{3,30}$/.test(username)) throw new Error('Username harus 3 sampai 30 karakter (huruf kecil, angka, titik, garis).');
    const namaLengkap = teksWajib_(input && input.NamaLengkap, 'Nama Lengkap', 120);
    const role = pilihanSah_(input && input.Role, 'Peran', CONFIG_APP.roles);
    const status = pilihanSah_((input && input.Status) || 'Aktif', 'Status', ['Aktif', 'Nonaktif']);

    return denganKunci_(() => {
      const semua = bacaTabel_(SHEETS.PENGGUNA, false);
      if (semua.some(r => String(r.Username).toLowerCase() === username && String(r.ID) !== id)) {
        throw new Error('Username sudah dipakai.');
      }
      if (id) {
        const lama = semua.find(r => String(r.ID) === id);
        if (!lama) throw new Error('Data pengguna tidak ditemukan.');
        if (id === sesi.id && (role !== 'Admin' || status !== 'Aktif')) {
          throw new Error('Anda tidak bisa menonaktifkan atau mengubah peran akun sendiri.');
        }
        const adminAktifLain = semua.some(r => String(r.ID) !== id && r.Role === 'Admin' && String(r.Status || 'Aktif') === 'Aktif');
        if (lama.Role === 'Admin' && (role !== 'Admin' || status !== 'Aktif') && !adminAktifLain) {
          throw new Error('Harus tetap ada minimal satu Admin yang aktif.');
        }
        const hasil = ubahBaris_(SHEETS.PENGGUNA, id, { Username: username, NamaLengkap: namaLengkap, Role: role, Status: status });
        catatAudit_(sesi, 'UBAH', SHEETS.PENGGUNA.nama, id, 'Ubah akun ' + username + ' (' + role + ', ' + status + ')');
        return penggunaKeKlien_(hasil);
      } else {
        const pw = validasiPassword_(input && input.Password, username);
        const hasil = tambahBaris_(SHEETS.PENGGUNA, {
          Username: username, Password: hashPassword_(pw), NamaLengkap: namaLengkap, Role: role, Status: status
        });
        catatAudit_(sesi, 'TAMBAH', SHEETS.PENGGUNA.nama, hasil.ID, 'Tambah akun ' + username + ' (' + role + ')');
        return penggunaKeKlien_(hasil);
      }
    });
  });
}

function resetPasswordPengguna(token, id, baru) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const targetId = teksWajib_(id, 'ID Pengguna', 30);
    return denganKunci_(() => {
      const u = bacaTabel_(SHEETS.PENGGUNA, false).find(r => String(r.ID) === targetId);
      if (!u) throw new Error('Data pengguna tidak ditemukan.');
      const pw = validasiPassword_(baru, u.Username);
      ubahBaris_(SHEETS.PENGGUNA, targetId, { Password: hashPassword_(pw) });
      catatAudit_(sesi, 'UBAH', SHEETS.PENGGUNA.nama, targetId, 'Reset password akun ' + u.Username);
      return true;
    });
  });
}

function buatAkunBersamaGuruSiswa(token, input) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const pwInput = String((input && input.password) || '').trim();
    const pw = pwInput
      ? validasiPassword_(pwInput, USERNAME_AKUN_BERSAMA_)
      : ('kaskelas' + String(Math.floor(1000 + Math.random() * 9000)));
    return denganKunci_(() => {
      const semua = bacaTabel_(SHEETS.PENGGUNA, false);
      const lama = semua.find(r => String(r.Username).toLowerCase() === USERNAME_AKUN_BERSAMA_);
      const dataAkun = {
        Username: USERNAME_AKUN_BERSAMA_,
        Password: hashPassword_(pw),
        NamaLengkap: 'Guru & Siswa (Pantau Kas)',
        Role: 'Guru',
        Status: 'Aktif'
      };
      let hasil;
      if (lama) {
        hasil = ubahBaris_(SHEETS.PENGGUNA, String(lama.ID), dataAkun);
        catatAudit_(sesi, 'UBAH', SHEETS.PENGGUNA.nama, String(lama.ID), 'Memperbarui akun bersama Guru & Siswa (' + USERNAME_AKUN_BERSAMA_ + ')');
      } else {
        hasil = tambahBaris_(SHEETS.PENGGUNA, dataAkun);
        catatAudit_(sesi, 'TAMBAH', SHEETS.PENGGUNA.nama, String(hasil.ID), 'Membuat akun bersama Guru & Siswa (' + USERNAME_AKUN_BERSAMA_ + ')');
      }
      return { akun: penggunaKeKlien_(hasil), username: USERNAME_AKUN_BERSAMA_, password: pw };
    });
  });
}

function ubahStatusPengguna(token, id, status) {
  return respon_(() => {
    const sesi = cekSesi_(token, ['Admin']);
    const targetId = teksWajib_(id, 'ID Pengguna', 30);
    const st = pilihanSah_(status, 'Status', ['Aktif', 'Nonaktif']);
    if (targetId === sesi.id && st !== 'Aktif') throw new Error('Anda tidak bisa menonaktifkan akun sendiri.');
    return denganKunci_(() => {
      const semua = bacaTabel_(SHEETS.PENGGUNA, false);
      const u = semua.find(r => String(r.ID) === targetId);
      if (!u) throw new Error('Data pengguna tidak ditemukan.');
      if (u.Role === 'Admin' && st !== 'Aktif') {
        const lain = semua.some(r => String(r.ID) !== targetId && r.Role === 'Admin' && String(r.Status || 'Aktif') === 'Aktif');
        if (!lain) throw new Error('Harus tetap ada minimal satu Admin yang aktif.');
      }
      const hasil = ubahBaris_(SHEETS.PENGGUNA, targetId, { Status: st });
      catatAudit_(sesi, 'UBAH', SHEETS.PENGGUNA.nama, targetId, 'Ubah status akun ' + u.Username + ' menjadi ' + st);
      return penggunaKeKlien_(hasil);
    });
  });
}
// ===== AKHIR BLOK: KELOLA_PENGGUNA =====
