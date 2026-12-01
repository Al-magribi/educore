// Unduh berkas dari server sekolah ke cache aplikasi, dengan header yang sama
// seperti baseQuery (Bearer, X-Client, X-App-Version). Dipakai untuk berkas
// yang butuh login (mis. dokumen siswa), karena penampil bawaan Android tidak
// bisa membawa header Authorization sendiri.
//
// Pengunduh asli (expo-file-system) dipasang di api.js; di sini hanya logika,
// supaya bisa dites tanpa modul native.
import { SESSION_EXPIRED_MESSAGE } from "../features/auth/sessionSlice";
import { buildHeaders, joinUrl } from "./baseQuery";
import { ERROR_MESSAGES, NO_SCHOOL } from "./errors";

const DOWNLOAD_MESSAGES = {
  403: "Anda tidak memiliki akses ke berkas ini.",
  404: "Berkas tidak ditemukan di server sekolah.",
};

/** Status HTTP dari pesan error expo-file-system ("response has status: 404" / "HTTP 404"). */
export function statusFromDownloadError(error) {
  const match = /(?:status:?\s*|HTTP\s+)(\d{3})/i.exec(String(error?.message ?? ""));
  return match ? Number(match[1]) : null;
}

/** Nama file aman untuk cache: huruf, angka, titik, minus, garis bawah. */
export function safeFileName(name, fallback = "berkas") {
  const cleaned = String(name ?? "")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[._]+/, "")
    .slice(-80);
  return cleaned || fallback;
}

const toQuery = (params) => {
  const entries = Object.entries(params ?? {}).filter(([, v]) => v !== undefined && v !== null);
  if (entries.length === 0) return "";
  return `?${entries.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join("&")}`;
};

/**
 * @param {object} options
 * @param {(api) => string|null} options.getBaseUrl
 * @param {() => string|null} options.getToken
 * @param {(api) => Promise<void>|void} options.onUnauthorized
 * @param {string} options.appVersion
 * @param {(url: string, fileName: string, headers: object) => Promise<string>} options.downloadFn
 *        menyimpan ke cache dan mengembalikan uri lokal; melempar bila gagal
 * @returns {(arg: { url: string, params?: object, fileName: string }, api) => Promise<{data?: {uri: string}, error?: object}>}
 */
export function createDownloader({ getBaseUrl, getToken, onUnauthorized, appVersion, downloadFn }) {
  return async function download({ url, params, fileName }, api) {
    const baseUrl = getBaseUrl(api);
    if (!baseUrl) {
      return {
        error: {
          status: NO_SCHOOL,
          data: { message: ERROR_MESSAGES.noSchool },
        },
      };
    }
    const token = getToken();
    const headers = buildHeaders({ token, appVersion, accept: "*/*" });

    try {
      const uri = await downloadFn(
        `${joinUrl(baseUrl, url)}${toQuery(params)}`,
        safeFileName(fileName),
        headers,
      );
      return { data: { uri } };
    } catch (error) {
      const status = statusFromDownloadError(error);
      if (status === 401 && token) {
        if (getToken() === token) await onUnauthorized(api);
        return {
          error: { status, data: { message: SESSION_EXPIRED_MESSAGE } },
        };
      }
      if (status && DOWNLOAD_MESSAGES[status]) {
        return {
          error: { status, data: { message: DOWNLOAD_MESSAGES[status] } },
        };
      }
      if (status && status >= 500) {
        return { error: { status, data: { message: ERROR_MESSAGES.server } } };
      }
      return {
        error: {
          status: "FETCH_ERROR",
          data: { message: ERROR_MESSAGES.network },
        },
      };
    }
  };
}
