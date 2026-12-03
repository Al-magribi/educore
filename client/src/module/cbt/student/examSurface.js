// Deteksi "layar ujian tidak sah" di browser (bukan WebView aplikasi).
//
// Browser tidak bisa mengunci layar; yang bisa dilakukan adalah mendeteksi lalu
// mencatat pelanggaran. Sinyal yang dipakai, urut prioritas:
//   hidden          halaman tidak terlihat (pindah tab / aplikasi)
//   fullscreen_exit keluar dari layar penuh (hanya bila browser mendukung
//                   Fullscreen API untuk elemen; Safari iPhone tidak)
//   split           jendela jauh lebih kecil dari layar: split screen atau
//                   jendela mengambang di HP/tablet, snap di desktop
//   blur            fokus pindah ke jendela/aplikasi lain
//
// Nilai reason sama dengan yang diterima server (VIOLATION_REASONS di
// server/router/cbt/RouterExam.js); labelnya di ../violationReasons.js.

// Berapa lama sinyal harus bertahan sebelum dianggap keluar (ms). Memberi
// ruang untuk animasi rotasi layar, dialog sistem sesaat, dan sejenisnya.
export const SURFACE_SETTLE_MS = {
  hidden: 0,
  fullscreen_exit: 0,
  split: 1200,
  blur: 600,
};

// Luas jendela dibanding luas layar. Layar penuh di HP ~0,8–1 (dikurangi bar
// status, alamat, navigasi); split screen ~0,4–0,5; jendela mengambang lebih kecil.
const SPLIT_AREA_RATIO = 0.6;

const getFullscreenElement = () =>
  document.fullscreenElement || document.webkitFullscreenElement || null;

export const isFullscreenSupported = () => {
  if (typeof document === "undefined") return false;
  const root = document.documentElement;
  const enabled = document.fullscreenEnabled ?? document.webkitFullscreenEnabled;
  const canRequest =
    typeof root.requestFullscreen === "function" ||
    typeof root.webkitRequestFullscreen === "function";
  return Boolean(enabled && canRequest);
};

export const isInFullscreen = () => Boolean(getFullscreenElement());

/** Harus dipanggil dari aksi pengguna (klik). */
export const requestExamFullscreen = async () => {
  const root = document.documentElement;
  if (typeof root.requestFullscreen === "function") {
    await root.requestFullscreen({ navigationUI: "hide" });
  } else if (typeof root.webkitRequestFullscreen === "function") {
    await root.webkitRequestFullscreen();
  } else {
    throw new Error("Fullscreen API tidak didukung");
  }
  // Chromium: Esc harus ditekan lama untuk keluar dari layar penuh.
  try {
    await navigator.keyboard?.lock?.(["Escape"]);
  } catch {
    // tidak didukung, abaikan
  }
};

export const exitExamFullscreen = () => {
  try {
    navigator.keyboard?.unlock?.();
  } catch {
    // abaikan
  }
  if (!getFullscreenElement()) return;
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  try {
    const result = exit?.call(document);
    if (result && typeof result.catch === "function") result.catch(() => {});
  } catch {
    // abaikan
  }
};

export const FULLSCREEN_CHANGE_EVENTS = ["fullscreenchange", "webkitfullscreenchange"];

const isEditableFocused = () => {
  const el = document.activeElement;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  if (tag === "TEXTAREA") return true;
  if (tag !== "INPUT") return false;
  const type = String(el.type || "text").toLowerCase();
  return !["checkbox", "radio", "button", "submit", "range"].includes(type);
};

const isTouchDevice = () =>
  typeof window.matchMedia === "function" &&
  window.matchMedia("(pointer: coarse)").matches;

const isWindowShrunk = () => {
  const screenWidth = window.screen?.width || 0;
  const screenHeight = window.screen?.height || 0;
  if (!screenWidth || !screenHeight) return false;
  // Keyboard layar mengecilkan viewport di sebagian browser HP.
  if (isEditableFocused()) return false;
  const windowArea = window.innerWidth * window.innerHeight;
  const screenArea = screenWidth * screenHeight;
  return windowArea / screenArea < SPLIT_AREA_RATIO;
};

const isFocusAway = () => {
  if (typeof document.hasFocus !== "function") return false;
  if (document.hasFocus()) return false;
  // Fokus di iframe konten soal (video, dsb.) masih di dalam halaman ujian.
  return document.activeElement?.tagName !== "IFRAME";
};

/**
 * Kembalikan reason bila layar ujian tidak sah, atau null bila aman.
 * @param {{ fullscreenRequired: boolean, fullscreenArmed: boolean }} options
 *   fullscreenRequired: browser mendukung dan ujian memakai layar penuh.
 *   fullscreenArmed: siswa sudah pernah masuk layar penuh di sesi halaman ini.
 */
export const detectSurfaceIssue = ({ fullscreenRequired, fullscreenArmed }) => {
  if (document.hidden) return "hidden";

  // Sebelum siswa menekan tombol "Masuk layar penuh", soal tertutup gerbang;
  // keluar layar penuh dan ukuran jendela belum dinilai.
  const gateOpen = fullscreenRequired && !fullscreenArmed;

  if (fullscreenRequired && fullscreenArmed && !isInFullscreen()) {
    return "fullscreen_exit";
  }

  // Ukuran jendela hanya dinilai di perangkat sentuh (HP/tablet) atau saat
  // layar penuh aktif. Di desktop tanpa layar penuh, jendela yang tidak
  // dimaksimalkan bukan tanda split screen.
  if (!gateOpen && (isTouchDevice() || isInFullscreen()) && isWindowShrunk()) {
    return "split";
  }

  if (!gateOpen && isFocusAway()) return "blur";

  return null;
};
