// Menilai respons GET /api/mobile/app-info (docs/RANCANGAN.md §3.1 & §4.1).
import { isUpdateRequired } from "../../utils/version";

export const SCHOOL_MESSAGES = {
  unreachable: "Server sekolah tidak bisa dihubungi. Periksa domain dan koneksi internet.",
  notEducore: "Domain ini bukan server EduCore. Tanyakan alamat yang benar ke sekolah.",
  disabled: "Sekolah ini belum mendukung aplikasi EduCore. Silakan gunakan website sekolah.",
  updateRequired: "Perbarui aplikasi EduCore untuk melanjutkan.",
};

/**
 * @returns {{ ok: true, school, features: string[], apiVersion: number }
 *   | { ok: false, reason: "not_educore"|"disabled"|"update_required", message: string }}
 */
export function evaluateAppInfo(appInfo, appVersion) {
  if (!appInfo || typeof appInfo !== "object" || appInfo.app !== "educore") {
    return { ok: false, reason: "not_educore", message: SCHOOL_MESSAGES.notEducore };
  }
  const mobile = appInfo.mobile ?? {};
  if (mobile.enabled !== true) {
    return { ok: false, reason: "disabled", message: SCHOOL_MESSAGES.disabled };
  }
  if (isUpdateRequired(appVersion, mobile.min_app_version)) {
    return { ok: false, reason: "update_required", message: SCHOOL_MESSAGES.updateRequired };
  }
  return {
    ok: true,
    school: {
      name: String(appInfo.school?.name || "Sekolah"),
      logo_url: appInfo.school?.logo_url || null,
    },
    features: Array.isArray(mobile.features) ? mobile.features.map(String) : [],
    apiVersion: Number(appInfo.api_version) || 1,
  };
}

/**
 * Error saat memanggil app-info → pesan untuk layar domain. Respons yang bukan
 * JSON (halaman HTML, 404 dari server lain) berarti bukan server EduCore.
 */
export function appInfoErrorMessage(error) {
  if (!error) return null;
  if (error.status === "FETCH_ERROR" || error.status === "TIMEOUT_ERROR") {
    return SCHOOL_MESSAGES.unreachable;
  }
  return SCHOOL_MESSAGES.notEducore;
}

/** URL logo absolut. logo_url dari server biasanya relatif ("/assets/..."). */
export function resolveLogoUrl(baseUrl, logoUrl) {
  if (!logoUrl) return null;
  if (/^https?:\/\//i.test(logoUrl)) return logoUrl;
  if (!baseUrl) return null;
  return `${baseUrl.replace(/\/+$/, "")}/${logoUrl.replace(/^\/+/, "")}`;
}

/** URL absolut di server sekolah untuk path/URL dari respons (lampiran, halaman web). */
export const resolveSchoolUrl = resolveLogoUrl;
