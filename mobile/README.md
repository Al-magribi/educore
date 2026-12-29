# EduCore Mobile

Aplikasi Android EduCore untuk siswa dan orang tua (Expo SDK 58, React Native, JavaScript).

- Aturan kerja: [CLAUDE.md](CLAUDE.md) (+ panduan Expo di [AGENTS.md](AGENTS.md))
- Rancangan: [docs/RANCANGAN.md](docs/RANCANGAN.md)
- Branch: `feature/mobile`, hanya folder `mobile/`

## Menjalankan

```bash
cd mobile
npm install
npm start            # Expo Go (cukup untuk layar biasa)
npm test
npm run lint
npm run doctor       # cek kecocokan dependency dengan SDK
npm run mock         # mock API server sekolah di port 4000 (lihat mock/README.md)
```

Notifikasi push dan `expo-secure-store` butuh **development build**, tidak bisa diuji penuh di Expo Go:

```bash
npm run build:dev    # sekali per perubahan native, lalu instal APK di HP
npm run start:dev
```

Varian dipilih lewat env `APP_VARIANT` (`development` | `preview` | kosong = production), sudah diatur per profil di `eas.json`. Untuk menjalankan varian development secara lokal di PowerShell: `$env:APP_VARIANT="development"; npm run start:dev`.

## Menambah dependency

Selalu `npx expo install <paket>` (bukan `npm install`) agar versinya cocok dengan SDK. Paket non-Expo yang ditolak karena konflik peer dependency biasanya butuh paket pasangannya dipasang lewat `npx expo install` lebih dulu.

## Rilis APK (unduhan dari website)

Menu "Aplikasi Android" di website dan tombol "Perbarui aplikasi" mengunduh `EduCore.apk` dari rilis GitHub **terbaru** di repo ini.

1. Naikkan `version` di `app.config.js`, lalu `npm run build:apk`.
2. Unduh APK hasil EAS (link-nya kedaluwarsa), beri nama persis `EduCore.apk`.
3. Buat rilis GitHub baru dengan tag `android-v<version>` dan lampirkan APK itu. Jangan ditandai pre-release.

- Push hanya aktif bila `id.educore.app` ada di `google-services.json` dan kunci FCM V1 diunggah ke EAS untuk paket itu.
- Keystore rilis dikelola EAS dan **tidak boleh diganti**: APK dengan kunci lain tidak bisa memperbarui aplikasi yang sudah terpasang. Saat pindah ke Play Store, pakai kunci yang sama untuk Play App Signing.
- Indonesia mewajibkan verifikasi developer Android sejak 30 September 2026: daftarkan `id.educore.app` + SHA-256 keystore di Android Developer Console, kalau tidak pemasangan APK bisa ditolak HP.

## Sebelum rilis pertama

- [x] Package id final: `id.educore.app`
- [ ] `npx eas-cli@latest init` → projectId masuk ke `extra.eas`
- [ ] Kredensial FCM v1 diunggah ke EAS
- [ ] Ikon aplikasi, splash, dan `assets/notification-icon.png` (siluet putih) final. Saat ini masih placeholder dari template Expo
