# CLAUDE.md — Aplikasi Android EduCore (`mobile/`)

Berlaku untuk semua file di `mobile/`. Aturan ini **menggantikan** §1–§8 CLAUDE.md root (antd, Muse, palet indigo) untuk aplikasi mobile. Aturan branch dan kepemilikan di §0 root tetap berlaku.

Rancangan lengkap (alur, kontrak API, notifikasi, rilis): [docs/RANCANGAN.md](docs/RANCANGAN.md). Baca dulu sebelum menambah layar atau endpoint.

Panduan Expo dari template (wajib dibaca, berlaku kecuali bertentangan dengan file ini):

@AGENTS.md

Penyesuaian terhadap AGENTS.md: proyek ini **JavaScript**, jadi rute ditulis `_layout.jsx`/`*.jsx`, bukan `.tsx`, dan tidak ada `tsc --noEmit`. Pemeriksaannya `npm run lint`, `npm test`, dan `npm run doctor`.

## 0. Branch & kepemilikan

- Kode aplikasi hanya di branch **`feature/mobile`**, hanya di folder `mobile/`. Jangan mengedit file di luar `mobile/` dari branch ini.
- `feature/mobile` **tidak** di-compose ke `release/*`/`product/*` dan tidak ikut `sync-main-to-features.yml`. Butuh `CLAUDE.md`/workflow terbaru? `git merge origin/main` secara manual.
- Endpoint server untuk aplikasi **tidak** ditulis di `feature/mobile`:

| Kebutuhan | Branch | Lokasi |
|---|---|---|
| `app-info`, perangkat, inbox notifikasi, service push | `main` | `server/router/mobile/`, `server/services/push/` |
| Token login untuk mobile | `main` | `server/router/auth/RouterAuth.js` |
| Bearer di middleware | `feature/lms` | `server/middleware/authorize.js` |
| Data absensi & pemicu notifikasi | `feature/lms` | `server/router/lms/mobile/` |
| Fitur domain lain nanti (tagihan, tahfiz) | `feature/<domain>` | `server/router/<domain>/mobile/` → `/api/<domain>/mobile/*` |

- Satu perubahan yang butuh server + aplikasi: kerjakan server di branch pemiliknya dulu, lalu aplikasi di `feature/mobile`. Selama menunggu, pakai mock di `mobile/mock/`.

## 1. Stack

- **Expo SDK 58** (React Native 0.88, React 19.3; managed + prebuild/CNG), **JavaScript** (`.js`/`.jsx`, bukan TypeScript), `expo-router` untuk navigasi dengan rute di `src/app/`. Naik SDK = PR tersendiri (`npx expo install expo@^<versi> --fix`, lalu `npm run doctor`).
- Tambah paket selalu dengan `npx expo install <paket>`. Kalau `npm install` paket non-Expo gagal karena konflik peer dependency (mis. `react-dom`), pasang dulu pasangannya lewat `npx expo install`. Jangan memakai `--force`/`--legacy-peer-deps`.
- Data: `@reduxjs/toolkit` + **RTK Query** (sama dengan web). Penyimpanan: `expo-secure-store` untuk token, `@react-native-async-storage/async-storage` untuk domain & info sekolah.
- Notifikasi: `expo-notifications` + `expo-device`. Ikon: `lucide-react-native` (+ `react-native-svg`). Tanggal: `dayjs` locale `id`, zona `Asia/Jakarta`. Font: Open Sans (`@expo-google-fonts/open-sans`).
- **Ikon selalu diimpor dari `src/ui/icons.js`**, bukan dari `"lucide-react-native"` langsung. Metro tidak membuang ekspor yang tidak dipakai, jadi import dari paket utama memasukkan ±1.500 ikon ke bundle (3,2 MB → 5,7 MB). Ikon baru: tambahkan satu baris `export { default as Nama } from "lucide-react-native/icons/nama-kebab"` di sana.
- **Tidak ada library UI kit** (React Native Paper, NativeBase, Tamagui, dsb.) tanpa persetujuan. Komponen dibuat sendiri di `src/ui/` dari token.
- Jangan memakai paket yang butuh kode native di luar config plugin Expo tanpa persetujuan. Jangan mengedit folder `android/` yang dihasilkan prebuild secara manual. Ubah lewat `app.config.js`/config plugin.
- `mobile/package.json` berdiri sendiri. Jangan menambah dependency mobile ke `package.json` root atau `client/`.

### Wajib gratis

Semua layanan memakai paket gratis ([docs/RANCANGAN.md §9.5](docs/RANCANGAN.md#95-biaya-semua-layanan-di-paket-gratis)). Satu-satunya biaya adalah Play Console (US$25 sekali bayar).

- **Tidak ada OTA**: jangan memasang `expo-updates`/EAS Update atau CodePush. Paket Free hanya 1.000 pengguna aktif/bulan.
- **Push**: hanya Expo Push Service (gratis, 600 notifikasi/detik per proyek untuk semua sekolah) dengan FCM di proyek Firebase Spark. Jangan mengaktifkan produk Firebase berbayar.
- **Build**: EAS Build Free hanya 15 build Android/bulan. Pakai satu development build + Metro untuk kerja harian. Build `preview`/`production` hanya untuk uji internal dan rilis. Jangan memasang build otomatis di CI per push.
- **Package id `id.educore.app` final**. Jangan diubah.
- Jangan menambah layanan atau SDK yang berbayar atau butuh kartu kredit (crash reporting, analytics, backend pusat, paket EAS berbayar) tanpa persetujuan. Laporan crash memakai Android vitals di Play Console.

## 2. Server sekolah & API

- **Domain sekolah adalah satu-satunya sumber base URL.** Tidak ada URL server yang di-hardcode selain di mock/dev.
- Semua request lewat `baseQuery` di `src/api/`: `https://<domain>` + `Authorization: Bearer <token>` + `X-Client: educore-mobile` + `X-App-Version`. Jangan memanggil `fetch` langsung di layar.
- Aplikasi **hanya** boleh memanggil `/api/mobile/*`, `/api/auth/*`, dan `/api/<domain>/mobile/*`. Jangan memakai endpoint halaman web (`/api/lms/parent/dashboard`, dsb.), karena bentuknya ikut berubah bersama UI web.
- Sebelum menampilkan fitur, cek `appInfo.mobile.features`. Server sekolah bisa lebih lama dari aplikasi, jadi fitur yang tidak ada di daftar disembunyikan, bukan error.
- Fitur untuk siswa diumumkan dengan awalan `student:` (mis. `student:finance_savings`); tanpa awalan = orang tua. Cek lewat `useHasFeature()`/`hasFeature()` di `src/features/school/features.js`, jangan `features.includes(...)` langsung ([docs/RANCANGAN.md §4.6](docs/RANCANGAN.md#46-menu-siswa-setara-menu-website-siswa)).
- Sesi login berlaku **90 hari** dan bisa dicabut server (logout, ganti kata sandi, akun nonaktif). Aplikasi tidak menghitung masa berlaku sendiri; cukup menangani 401.
- `401` → hapus token, kembali ke Login dengan pesan "Sesi berakhir, silakan masuk lagi." `403` → tampilkan pesan dari server. Pesan error dari `error.data.message` bila ada.
- Hanya role `student` dan `parent`. Role lain di-logout setelah login, dengan pesan yang mengarahkan ke website.
- Hanya HTTPS. `http://` dan IP lokal hanya di build development (`APP_VARIANT=development`).
- Token tidak pernah ditulis ke log, AsyncStorage, Redux persist, atau laporan error.

## 3. Design token

Sumber kebenaran: `src/theme/tokens.js`. Jangan menulis hex di file layar/komponen, import dari sana.

### Palet brand

Sumber: https://colorhunt.co/palette/1b365d005a9c60c1e5a0e0ef

| Token | Hex | Peran | Teks di atasnya |
|---|---|---|---|
| `navy` | `#1B365D` | Judul, header, tab aktif, latar gelap, kartu sekolah | putih (12.1:1) |
| `primary` | `#005A9C` | Tombol utama, link, ikon aktif, fokus | putih (7.1:1) |
| `sky` | `#60C1E5` | Aksen, ilustrasi, garis/indikator, ikon besar | **navy** (5.9:1); jangan putih (2.0:1) |
| `ice` | `#A0E0EF` | Latar lembut: chip terpilih, highlight, badge info | navy (8.3:1) atau primary (4.9:1) |

### Netral & semantik

| Token | Hex | Pakai untuk |
|---|---|---|
| `bg` | `#F4F8FB` | Latar layar |
| `surface` | `#FFFFFF` | Card, sheet, input |
| `text` | `#0F1B2D` | Teks utama |
| `muted` | `#5B6B80` | Label, keterangan, waktu (5.4:1 di putih) |
| `border` | `#D6E2EC` | Garis card/input, pemisah |
| `success` / `successSoft` | `#15803D` / `#DCFCE7` (teks `#166534`) | Hadir, tepat waktu |
| `warning` / `warningSoft` | `#B45309` / `#FEF3C7` (teks `#92400E`) | Terlambat, izin |
| `danger` / `dangerSoft` | `#B91C1C` / `#FEE2E2` (teks `#991B1B`) | Alpa, error |

- Status absensi selalu memakai `StatusBadge`: soft bg + teks gelap + label teks. **Warna tidak boleh jadi satu-satunya penanda.**
- `sky` dan `ice` bukan warna status. Jangan memakainya untuk error/sukses.
- Mode gelap belum didukung v1: `userInterfaceStyle: "light"`.

### Skala

- Spacing: `4 / 8 / 12 / 16 / 24 / 32`. Padding layar horizontal `16`, jarak antar section `24`.
- Radius: `sm 8` (input, tombol, badge) · `md 12` (card) · `lg 16` (sheet, kartu hero) · `full` (avatar, chip).
- Tipografi (Open Sans): `title 22/700` · `heading 18/700` · `body 15/400` · `label 13/600` · `caption 12/400`. Jangan di bawah 12. Hormati font scaling sistem (`allowFontScaling` tetap aktif, layout harus tetap rapi di 1.3x).
- Bayangan: satu level saja (`elevation 2` / shadow halus) untuk card. Jangan bayangan bertumpuk atau gradien warna-warni. Gradien hanya `navy → primary` di kartu hero Beranda.

## 4. Komponen (`src/ui/`)

| Komponen | Kegunaan |
|---|---|
| `Screen` | Wadah layar: safe area, latar `bg`, padding 16, pull-to-refresh opsional, status bar |
| `Card` | Latar `surface`, radius 12, border `border`, padding 16 |
| `Button` | `variant`: `primary` (latar primary, teks putih) · `secondary` (border primary) · `text`. Tinggi 48, `loading`, `disabled` |
| `TextField` | Label di atas, tinggi 48, radius 8, pesan error di bawah, `accessibilityLabel` |
| `StatusBadge` | Status absensi → warna + label Bahasa Indonesia |
| `AttendanceTodayCard` | Jam datang & pulang hari ini + status |
| `ChildSwitcher` | Pemilih anak untuk orang tua (chip horizontal; tersembunyi bila 1 anak) |
| `EmptyState` / `ErrorState` | Ikon + kalimat langkah berikutnya + tombol aksi (mis. "Coba lagi") |
| `Skeleton` | Placeholder saat memuat |
| `AttendanceSummary` | Persentase kehadiran + jumlah per status dalam sebulan |
| `ScreenHeader` | Judul layar + subjudul + aksi kanan opsional |
| `InlineAlert` | Pesan di dalam layar/form (`info` / `warning` / `danger`) |
| `SchoolLogo` | Logo sekolah dari server, ikon sekolah bila tidak ada/gagal dimuat |
| `AppText` | Teks dengan tipografi token (`variant`, `tone`). Pakai ini, bukan `<Text>` mentah |

Pakai komponen ini dulu sebelum menulis `StyleSheet` sendiri. Komponen baru yang dipakai di 2+ layar dipindah ke `src/ui/`.

## 5. Pola UX

- **Teks UI Bahasa Indonesia**, ramah orang tua: "Masuk", "Keluar", "Ganti sekolah", "Coba lagi". Hindari istilah teknis (token, API, server) kecuali di pesan domain.
- **Loading**: `Skeleton` untuk isi layar, spinner hanya di tombol. Tidak boleh layar kosong.
- **Kosong**: `EmptyState`, mis. "Belum ada data absensi bulan ini."
- **Error/offline**: `ErrorState` dengan tombol "Coba lagi". Saat tidak ada internet: banner "Tidak ada koneksi internet". Aplikasi selalu online, tidak ada antrean offline.
- **Refresh**: pull-to-refresh di Beranda, Absensi, Notifikasi. Refetch saat aplikasi kembali ke foreground.
- **Konfirmasi**: Keluar dan Ganti sekolah wajib dikonfirmasi (dialog), dengan menyebutkan nama sekolahnya.
- **Notifikasi**: minta izin setelah login, didahului penjelasan singkat ("Dapatkan kabar saat anak tiba dan pulang sekolah"). Bila ditolak, tampilkan status + tombol ke pengaturan di tab Akun. Ketuk notifikasi → buka Absensi anak & tanggal terkait.
- **Tombol back Android**: kembali satu layar; di tab utama, keluar dari aplikasi (bukan logout).
- **Waktu**: format `id-ID` 24 jam (`06.52`), tanggal `Jumat, 28 November 2026`, selalu zona Asia/Jakarta dari data server.

## 6. Aksesibilitas & layar

- Target sentuh minimal **48×48 dp**. Semua tombol ikon punya `accessibilityLabel`.
- Kontras teks ≥ 4.5:1 (tabel §3 sudah memenuhi; jangan pakai pasangan lain tanpa cek).
- Harus rapi di lebar **360 dp**, Android 7.0 (API 24, `minSdk` bawaan RN 0.88) sampai terbaru, font scale 1.3x.
- Tidak ada teks di dalam gambar. Ikon notifikasi Android: siluet putih transparan (`assets/notification-icon.png`).

## 7. Struktur & kode

- Ikuti struktur di [docs/RANCANGAN.md §8](docs/RANCANGAN.md#8-struktur-folder-mobile). Route di `src/app/` tipis (hanya memanggil komponen layar), isi layar di `src/features/<fitur>/`. Jangan menaruh komponen/hook/util di `src/app/`, karena setiap file di sana dianggap rute.
- `src/ui/Placeholder.jsx` hanya penanda boilerplate. Hapus pemakaiannya saat layar asli dibuat.
- Tes ditaruh di `__tests__/` di samping kodenya. `src/theme/__tests__/tokens.test.js` menjaga kontras; pasangan warna baru ditambahkan di sana.
- Satu fitur = satu folder: `api.js` (inject endpoint ke RTK Query), `slice.js` bila perlu, komponen layar, hook.
- Nama file komponen `PascalCase.jsx`, util `camelCase.js`.
- Tidak ada `console.log` yang tertinggal di kode rilis. Error ke handler terpusat.
- Versi aplikasi: `version` di `app.config.js` (semver), dikirim sebagai `X-App-Version`. Naikkan minor untuk fitur, patch untuk perbaikan.

## 8. Checklist sebelum commit

- [ ] Hanya file di `mobile/` yang berubah.
- [ ] Warna, spacing, radius dari `src/theme/tokens.js`; tidak ada hex baru di layar/komponen.
- [ ] Ada state loading, kosong, error, dan offline.
- [ ] Hanya endpoint `/api/mobile/*`, `/api/auth/*`, `/api/<domain>/mobile/*`; fitur dicek ke `appInfo.mobile.features`.
- [ ] Dicek di 360 dp dan font scale 1.3x.
- [ ] Teks UI Bahasa Indonesia dan konsisten.
- [ ] `npm run lint` dan `npm test` di `mobile/` lolos.
