📋 RINGKASAN KEBUTUHAN — Kas keuangan kelas

Tujuan: Mencatat, memantau, dan melaporkan uang kas kelas secara transparan dengan 4 peran (Admin, Guru, Bendahara, Siswa), perhitungan saldo otomatis, bukti nota di Google Drive, cetak kuitansi & laporan PDF, audit log, serta backup data otomatis.

Pengguna & peran:
- Admin: kelola penuh semua data (Siswa, KategoriKas, Pengguna, Pengaturan Saldo Awal & Kewajiban Iuran), catat & hapus iuran/transaksi kas, pantau laporan, audit log, dan kelola backup otomatis/manual.
- Bendahara: catat iuran kas siswa (cetak kuitansi), catat pemasukan umum & pengeluaran kas beserta foto bukti nota, lihat data siswa & laporan kas.
- Guru: pantau dashboard, seluruh transaksi kas & bukti nota, rekap pembayaran siswa, laporan harian/bulanan/tahunan (cetak PDF), audit log, dan riwayat backup (mode baca/pantau).
- Siswa: cek transparansi saldo kas kelas, ringkasan grafik, riwayat transaksi kas kelas & bukti nota, serta status pembayaran iuran miliknya sendiri dan cetak kuitansi pribadinya.

Menu:
M1. Dashboard — ringkasan saldo otomatis (Saldo Awal + Pemasukan − Pengeluaran), total pemasukan & pengeluaran bulan ini, jumlah siswa lunas/belum lunas bulan berjalan, grafik arus kas bulanan, serta kartu status iuran pribadi khusus saat login sebagai Siswa. (role: Admin, Guru, Bendahara, Siswa)
M2. Iuran Siswa — pencatatan pembayaran iuran per siswa per periode (YYYY-MM), status otomatis (Lunas/Cicil/Belum Bayar), cetak kuitansi pembayaran, serta rekap pembayaran per siswa. (role: Admin, Guru, Bendahara, Siswa [hanya milik sendiri])
M3. Transaksi Kas — daftar arus kas (pemasukan & pengeluaran) dengan saldo berjalan otomatis, input pemasukan umum & pengeluaran + upload bukti nota ke Google Drive, lihat pratinjau nota. (role: Admin, Guru, Bendahara, Siswa [hanya lihat])
M4. Laporan — laporan kas harian, bulanan, tahunan, serta rekap pembayaran iuran per siswa dengan tombol Cetak / Simpan PDF. (role: Admin, Guru, Bendahara)
M5. Data Siswa — kelola daftar siswa dan penautan ke akun login Siswa. (role: Admin, Guru, Bendahara [lihat]; Admin [kelola])
M6. Kategori Kas — kelola kategori pemasukan & pengeluaran kelas. (role: Admin [kelola]; Guru, Bendahara [lihat])
M7. Audit Log — riwayat otomatis semua aktivitas tambah, ubah, dan hapus data beserta pelaku dan waktunya. (role: Admin, Guru)
M8. Backup & Pengaturan — pengaturan Saldo Awal & Nominal Kewajiban Iuran per periode, riwayat backup otomatis terjadwal (mingguan) + tombol Backup Sekarang ke Google Drive. (role: Admin [kelola]; Guru [lihat riwayat backup])
M9. Kelola Pengguna — tambah/ubah akun Admin, Guru, Bendahara, Siswa dan nonaktifkan akun. (role: Admin)

Data (7 sheet di Google Spreadsheet — disetujui, tidak diubah tanpa konfirmasi):
- Siswa: NIS (Teks, Wajib, Unik), NamaSiswa (Teks, Wajib), Kelas (Teks, Wajib), NoHP (HP), ID_Pengguna (Relasi → Pengguna), Status (Pilihan Aktif/Nonaktif, Wajib)
- KategoriKas: NamaKategori (Teks, Wajib, Unik), Jenis (Pilihan Pemasukan/Pengeluaran, Wajib), Keterangan (TeksPanjang), Status (Pilihan Aktif/Nonaktif, Wajib)
- IuranSiswa: NoKuitansi (Teks, Wajib, Unik, Otomatis), Tanggal (Tanggal, Wajib), ID_Siswa (Relasi → Siswa, Wajib), Periode (Teks, Wajib), Nominal (Uang, Wajib), StatusBayar (Pilihan Lunas/Cicil, Otomatis), Keterangan (TeksPanjang), ID_Transaksi (Relasi → TransaksiKas, Otomatis), DicatatOleh (Relasi → Pengguna, Otomatis)
- TransaksiKas: KodeTransaksi (Teks, Wajib, Unik, Otomatis), Tanggal (Tanggal, Wajib), Jenis (Pilihan Pemasukan/Pengeluaran, Wajib), ID_Kategori (Relasi → KategoriKas, Wajib), Nominal (Uang, Wajib), SaldoSetelah (Uang, Otomatis), Keterangan (TeksPanjang, Wajib), BuktiNota (Gambar), ReferensiID (Teks, Otomatis), DicatatOleh (Relasi → Pengguna, Otomatis)
- AuditLog: Waktu (Teks, Otomatis), ID_Pengguna (Relasi → Pengguna, Otomatis), NamaPengguna (Teks, Otomatis), Peran (Teks, Otomatis), Aksi (Pilihan TAMBAH/UBAH/HAPUS, Otomatis), Sheet (Teks, Otomatis), ID_Data (Teks, Otomatis), Rincian (TeksPanjang, Otomatis)
- RiwayatBackup: Waktu (Teks, Otomatis), NamaFile (Teks, Otomatis), LinkDrive (Teks, Otomatis), Jenis (Pilihan Otomatis/Manual, Otomatis), ID_Pengguna (Relasi → Pengguna, Otomatis), NamaPengguna (Teks, Otomatis)
- Pengguna: Username (Teks, Wajib, Unik), Password (Teks, Wajib — tersimpan teracak salt+SHA-256), NamaLengkap (Teks, Wajib), Role (Pilihan Admin/Guru/Bendahara/Siswa, Wajib), Status (Pilihan Aktif/Nonaktif, Wajib)

Hak data (lihat / tambah / ubah / hapus):
- Siswa: lihat Admin, Guru, Bendahara (Siswa hanya profil sendiri); tambah Admin; ubah Admin; hapus Admin (ditolak bila sudah ada iuran → ubah Status ke Nonaktif)
- KategoriKas: lihat Semua; tambah Admin; ubah Admin; hapus Admin (ditolak bila sudah dipakai transaksi → ubah Status ke Nonaktif)
- IuranSiswa: lihat Admin, Guru, Bendahara (Siswa hanya milik sendiri); tambah Admin, Bendahara; ubah ✗; hapus Admin (otomatis hapus transaksi kas terkait & hitung ulang saldo dan status bayar)
- TransaksiKas: lihat Semua; tambah Admin, Bendahara; ubah ✗; hapus Admin (otomatis hitung ulang saldo; transaksi asal iuran hanya bisa dihapus lewat IuranSiswa)
- AuditLog: lihat Admin, Guru; tambah ✗ (otomatis); ubah ✗; hapus ✗
- RiwayatBackup: lihat Admin, Guru; tambah Admin (+ otomatis terjadwal); ubah ✗; hapus ✗
- Pengguna: lihat Admin; tambah Admin; ubah Admin; hapus ✗ (pakai Status Nonaktif)

Aturan akses:
- Login dengan username + password teracak (salt + SHA-256) di sheet Pengguna; akun awal hanya Admin.
- Siswa hanya dapat melihat profil dan catatan iuran miliknya sendiri (ditautkan lewat Siswa.ID_Pengguna → Pengguna.ID), serta melihat transparansi saldo & transaksi kas kelas secara baca saja.
- Semua endpoint server memverifikasi sesi dan role (`cekSesi_`); tombol tanpa izin disembunyikan di antarmuka.

Aturan khusus:
1. IuranSiswa terhubung 1-ke-1 dengan TransaksiKas (`IuranSiswa.ID_Transaksi` ↔ `TransaksiKas.ReferensiID`) agar setiap pembayaran siswa otomatis tercatat sebagai pemasukan tanpa transaksi ganda.
2. Status pembayaran siswa (Lunas / Cicil / Belum Bayar) dihitung otomatis berdasarkan akumulasi nominal bayar pada periode tersebut dibandingkan Nominal Kewajiban Iuran.
3. Saldo kas (`SaldoSetelah`, Dashboard, Laporan) dihitung otomatis secara kronologis dari Saldo Awal + total Pemasukan − total Pengeluaran (tanpa input saldo manual).
4. Setiap baris di semua sheet memiliki ID unik otomatis (plus NoKuitansi & KodeTransaksi unik) tanpa duplikasi.
5. Bukti nota disimpan ke folder Google Drive ("Kas keuangan kelas - Gambar") dan link-nya dicatat di `TransaksiKas.BuktiNota`.
6. AuditLog otomatis merekam setiap aksi TAMBAH, UBAH, dan HAPUS lengkap dengan waktu, pelaku, peran, dan rincian perubahan.
7. Password pengguna selalu disimpan dengan salt acak + hash SHA-256.
8. Semua relasi antar-sheet menggunakan ID sebagai kunci penghubung yang tervalidasi.
9. Validasi ketat di server menolak transaksi/data yang tidak lengkap, nominal <= 0, tanggal masa depan, kategori tidak sesuai jenis, atau duplikat.
10. Mendukung laporan Harian, Bulanan, Tahunan, rekap pembayaran per siswa, cetak laporan PDF, cetak kuitansi pembayaran, serta backup otomatis terjadwal ke Google Drive ("Kas keuangan kelas - Backup").

Tampilan: Bersih & profesional, dioptimalkan untuk HP dan Laptop/komputer (responsif).

Asumsi yang saya ambil:
- Gaya tampilan memakai tema bawaan bersih & profesional yang nyaman di HP maupun laptop.
- Saldo Awal (default Rp 0) dan Nominal Kewajiban Iuran per periode bulanan (default Rp 20.000) disimpan di Pengaturan Aplikasi (Script Properties) dan bisa diubah kapan saja oleh Admin tanpa menambah sheet baru.
- Kategori default "Iuran Kas Siswa" (Pemasukan) dibuat otomatis saat setupDatabase agar integrasi IuranSiswa → TransaksiKas langsung berjalan mulus.
- Backup otomatis dijadwalkan mingguan lewat trigger Apps Script (menyalin spreadsheet ke folder Google Drive) dan Admin juga bisa menjalankan Backup Manual kapan saja.
- Zona waktu memakai Asia/Jakarta (WIB).
