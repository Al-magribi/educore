// Info build dari app.config.js (dibaca saat runtime lewat expo-constants).
import Constants from "expo-constants";

const config = Constants.expoConfig ?? {};

/** "development" | "preview" | "production" (lihat app.config.js) */
export const APP_VARIANT = config.extra?.appVariant ?? "production";

/** http:// dan IP lokal hanya diizinkan di build development. */
export const ALLOW_INSECURE_SERVER = APP_VARIANT === "development";

/** Dikirim sebagai X-App-Version dan dibandingkan dengan min_app_version. */
export const APP_VERSION = config.version ?? "0.0.0";

/** APK rilis terbaru (README "Rilis APK"). Ganti ke Play Store setelah terbit di sana. */
export const APP_DOWNLOAD_URL =
  "https://github.com/Al-magribi/educore/releases/latest/download/EduCore.apk";

