// Modul native lokal penjaga layar ujian (docs/RANCANGAN.md §4.7).
// Disetujui 2026-12-02 sebagai pengecualian aturan "tanpa kode native di luar
// config plugin" (CLAUDE.md §1). Tidak tersedia di Expo Go / Jest: semua fungsi
// aman dipanggil dan melapor "fokus, bukan split screen".
import { requireOptionalNativeModule } from "expo";

const ExamGuard = requireOptionalNativeModule("ExamGuard");

/** Modul tersedia (development/preview/production build). */
export const isExamGuardAvailable = () => Boolean(ExamGuard);

/** @returns {{ focused: boolean, multiWindow: boolean }} */
export function getWindowState() {
  if (!ExamGuard) return { focused: true, multiWindow: false };
  try {
    return ExamGuard.getState();
  } catch {
    return { focused: true, multiWindow: false };
  }
}

/**
 * @param {(state: { focused: boolean, multiWindow: boolean }) => void} listener
 * @returns {() => void} pelepas
 */
export function addWindowStateListener(listener) {
  if (!ExamGuard) return () => {};
  const subscription = ExamGuard.addListener("onChange", listener);
  return () => subscription.remove();
}
