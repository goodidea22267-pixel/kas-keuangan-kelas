# Kas Telegram Bridge (Cloudflare Workers)

Jembatan webhook **stateless** berbasis Cloudflare Workers untuk mempercepat respons bot Telegram aplikasi **Kas keuangan kelas** (target 1–3 detik), dengan **Google Sheets** tetap sebagai database utama.

## Arsitektur
- **Telegram Webhook → Cloudflare Worker (`kas-telegram-bridge`)**:
  - Memverifikasi header `X-Telegram-Bot-Api-Secret-Token` (perbandingan timing-safe SHA-256).
  - Menyaring pesan obrolan biasa di grup (non-perintah) & pesan bot lain langsung di edge tanpa membangunkan Google Apps Script.
  - Deduplikasi `update_id` ringan.
  - Langsung membalas `HTTP 200 OK` ke Telegram (< 5 ms) agar webhook tidak pernah error/macet.
  - Meneruskan payload perintah valid ke Google Apps Script di latar belakang (`ctx.waitUntil`).
- **Google Apps Script → Google Sheets (dengan cache terikat versi)**:
  - Balasan perintah (`/saldo`, `/riwayat`, `/rekap`, `/belumlunas`, `/cek`) di-cache 5 menit terikat nomor versi sheet (`CacheService`), otomatis segar begitu ada perubahan data, sehingga tidak membaca Google Sheets berulang-ulang.
- **Tanpa Durable Objects, D1, R2, atau KV.**

## Rahasia (Secrets)
Diatur di Cloudflare Workers (tidak pernah disimpan di repositori):
- `TG_WEBHOOK_SECRET`: kunci rahasia yang sama dengan `TG_WEBHOOK_SECRET` di pengaturan Telegram aplikasi kas.
- `GAS_WEBHOOK_URL`: URL Web App Google Apps Script dengan parameter `?tg=<TG_WEBHOOK_SECRET>`.

## Perintah Pengembangan
```bash
npm run typecheck
npm test
cf deploy --dry-run
```
