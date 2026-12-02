// Fungsi murni untuk mengerjakan ujian CBT di aplikasi (docs/RANCANGAN.md §4.7).
import { resolveSchoolUrl } from "../school/appInfo";

export const DEFAULT_EXAM_PAGE_PATH = "/computer-based-test/start";

/**
 * Siswa dianggap meninggalkan layar ujian bila aplikasi tidak aktif
 * (pindah aplikasi, Home, layar dikunci, panel notifikasi, telepon), jendela
 * kehilangan fokus (bubble, jendela mengambang, dialog sistem), atau split screen.
 */
export const isAwayState = ({ appState, focused = true, multiWindow = false }) =>
  appState !== "active" || !focused || multiWindow;

/** Path halaman ujian web untuk dibuka di WebView. */
export function buildExamPagePath(examWebPath, exam) {
  const params = new URLSearchParams();
  params.set("exam_id", String(exam.id));
  if (exam.name) params.set("exam_name", String(exam.name).replaceAll(" ", "-"));
  params.set("app", "1");
  return `${examWebPath || DEFAULT_EXAM_PAGE_PATH}?${params.toString()}`;
}

/** URL tiket sesi web: server memasang cookie lalu redirect ke `nextPath`. */
export function buildWebSessionUrl(baseUrl, code, nextPath) {
  const path = `/api/mobile/web-session/${encodeURIComponent(code)}?next=${encodeURIComponent(nextPath)}`;
  return resolveSchoolUrl(baseUrl, path);
}

/** WebView hanya boleh membuka halaman di server sekolah. */
export function isSchoolUrl(url, baseUrl) {
  if (!url || !baseUrl) return false;
  if (url === "about:blank") return true;
  try {
    return new URL(url).origin === new URL(baseUrl).origin;
  } catch {
    return false;
  }
}

const PAGE_MESSAGES = ["exam:ready", "exam:finished", "exam:kicked", "exam:closed"];

/** Pesan dari halaman ujian (ReactNativeWebView.postMessage). */
export function parsePageMessage(raw) {
  try {
    const message = JSON.parse(raw);
    return message && PAGE_MESSAGES.includes(message.type) ? message : null;
  } catch {
    return null;
  }
}

/** Skrip untuk injectJavaScript: kirim pesan ke halaman ujian. */
export const pageMessageScript = (message) =>
  `window.__educoreExam && window.__educoreExam.receive(${JSON.stringify(message)}); true;`;

/** Status dari server (respons enter/violation) → yang dilakukan aplikasi. */
export function examStatusOutcome(status) {
  switch (status) {
    case "mengerjakan":
      return { resume: true };
    case "pelanggaran":
      return {
        resume: false,
        tone: "danger",
        message: "Kamu dikeluarkan dari ujian karena batas pelanggaran tercapai. Minta izin pengawas untuk melanjutkan.",
      };
    case "selesai":
      return { resume: false, tone: "info", message: "Ujian ini sudah selesai kamu kerjakan." };
    case "belum_masuk":
      return { resume: false, tone: "info", message: "Masukkan token ujian dari pengawas untuk mulai." };
    default:
      return null;
  }
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Coba ulang `task` bila gagal karena jaringan/server. Tidak ada antrean offline
 * (CLAUDE.md §5): hanya beberapa percobaan selama layar ujian terbuka.
 * @template T
 * @param {() => Promise<T>} task
 * @param {{ attempts?: number, delayMs?: number, shouldRetry?: (error: any) => boolean, sleep?: (ms: number) => Promise<void> }} [options]
 * @returns {Promise<T>}
 */
export async function retry(task, options = {}) {
  const { attempts = 4, delayMs = 1000, shouldRetry = () => true, sleep = wait } = options;
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await task();
    } catch (error) {
      lastError = error;
      if (attempt === attempts - 1 || !shouldRetry(error)) break;
      await sleep(delayMs * 2 ** attempt);
    }
  }
  throw lastError;
}

/** Hanya error jaringan / 5xx / timeout yang dicoba ulang; 4xx adalah jawaban server. */
export const isRetryableError = (error) => {
  const status = error?.status;
  if (typeof status === "number") return status >= 500;
  return status === "FETCH_ERROR" || status === "TIMEOUT_ERROR";
};
