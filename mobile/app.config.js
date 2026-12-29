// Konfigurasi Expo. Native (android/) dibuat ulang dari file ini saat prebuild:
// jangan edit android/ secara manual.
//
// APP_VARIANT:
//   development → package id ".dev", nama "EduCore (Dev)", HTTP lokal diizinkan
//   preview     → package id ".preview", untuk internal testing
//   (kosong)    → production
//
// Package id FINAL (disetujui 2026-11-28). Jangan diubah: mengganti package id
// berarti aplikasi baru di Play Store (pengguna, rating, unduhan hilang).

import { readFileSync } from "node:fs";
import { join } from "node:path";

const VARIANT = process.env.APP_VARIANT || "production";
const IS_DEV = VARIANT === "development";

const BASE_PACKAGE = "id.educore.app";
const PACKAGE_SUFFIX = { development: ".dev", preview: ".preview" }[VARIANT] || "";
const NAME_SUFFIX = { development: " (Dev)", preview: " (Preview)" }[VARIANT] || "";

// Config Firebase (FCM) untuk push. Isinya bukan rahasia. Build gagal bila paketnya
// tidak ada di file ini, jadi varian yang belum didaftarkan di Firebase dibangun
// tanpa push (aplikasinya tetap jalan).
const GOOGLE_SERVICES = "./google-services.json";
const HAS_FIREBASE = JSON.parse(
  readFileSync(join(__dirname, GOOGLE_SERVICES), "utf8"),
).client.some(
  ({ client_info: info }) =>
    info.android_client_info.package_name === `${BASE_PACKAGE}${PACKAGE_SUFFIX}`,
);

// Warna dari palet brand (lihat src/theme/tokens.js). Config dibaca oleh Node,
// jadi nilainya ditulis ulang di sini; samakan bila token berubah.
const NAVY = "#1B365D";
const PRIMARY = "#005A9C";
// Warna lingkaran logo EduCore (assets/splash-icon.png): latar ikon adaptif.
const LOGO_BG = "#01071B";

export default {
  expo: {
    name: `EduCore${NAME_SUFFIX}`,
    slug: "educore",
    scheme: "educore",
    version: "1.0.0",
    orientation: "portrait",
    userInterfaceStyle: "light",
    icon: "./assets/icon.png",
    platforms: ["android"],
    android: {
      package: `${BASE_PACKAGE}${PACKAGE_SUFFIX}`,
      ...(HAS_FIREBASE && { googleServicesFile: GOOGLE_SERVICES }),
      adaptiveIcon: {
        backgroundColor: LOGO_BG,
        foregroundImage: "./assets/android-icon-foreground.png",
        backgroundImage: "./assets/android-icon-background.png",
        monochromeImage: "./assets/android-icon-monochrome.png",
      },
      // Hanya izin yang dipakai. POST_NOTIFICATIONS ditambahkan expo-notifications.
      permissions: [],
      blockedPermissions: [
        "android.permission.READ_EXTERNAL_STORAGE",
        "android.permission.WRITE_EXTERNAL_STORAGE",
        "android.permission.SYSTEM_ALERT_WINDOW",
      ],
    },
    plugins: [
      "expo-router",
      "expo-secure-store",
      "expo-font",
      [
        "expo-splash-screen",
        {
          image: "./assets/splash-icon.png",
          // Logo EduCore (lingkaran). Samakan dengan SPLASH_LOGO_SIZE di AnimatedSplash.jsx.
          imageWidth: 120,
          resizeMode: "contain",
          backgroundColor: NAVY,
        },
      ],
      [
        "expo-notifications",
        {
          icon: "./assets/notification-icon.png",
          color: PRIMARY,
          defaultChannel: "absensi",
        },
      ],
      [
        // Bukti transfer dipilih dari galeri (Photo Picker Android, tanpa izin).
        // Kamera & mikrofon tidak dipakai, jadi izinnya diblokir.
        "expo-image-picker",
        {
          photosPermission: "Izinkan EduCore memilih foto bukti transfer.",
          cameraPermission: false,
          microphonePermission: false,
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            // Server sekolah wajib HTTPS. HTTP hanya untuk server lokal saat development.
            usesCleartextTraffic: IS_DEV,
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: false,
    },
    extra: {
      appVariant: VARIANT,
      // Proyek EAS @jadid007/educore. app.config.js dinamis, jadi `eas init`
      // tidak bisa menulisnya sendiri; diisi manual.
      eas: { projectId: "a2ffa378-1dad-4766-a3e8-94b2ef46051d" },
    },
    // Tanpa OTA (expo-updates): paket Free EAS Update hanya 1.000 MAU.
    // Semua perbaikan dirilis lewat Play Store. Lihat docs/RANCANGAN.md §9.5.
  },
};
