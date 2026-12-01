// Info build dari app.config.js (dibaca saat runtime lewat expo-constants).
import Constants from "expo-constants";

const config = Constants.expoConfig ?? {};

/** "development" | "preview" | "production" (lihat app.config.js) */
export const APP_VARIANT = config.extra?.appVariant ?? "production";

/** http:// dan IP lokal hanya diizinkan di build development. */
export const ALLOW_INSECURE_SERVER = APP_VARIANT === "development";

/** Dikirim sebagai X-App-Version dan dibandingkan dengan min_app_version. */
export const APP_VERSION = config.version ?? "0.0.0";

/** Package id versi Play Store (final, docs/RANCANGAN.md §9.1). */
export const PLAY_STORE_PACKAGE = "id.educore.app";

