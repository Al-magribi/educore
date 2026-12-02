// Fungsi murni untuk daftar ujian CBT siswa.
import { formatDateLong, formatDateShort, formatTime } from "../../utils/datetime";

export const EXAM_STATUS = {
  active: { label: "Dibuka", tone: "success" },
  upcoming: { label: "Akan datang", tone: "info" },
  finished: { label: "Selesai", tone: "neutral" },
};

/** Status ujian + status pengerjaan siswa → badge. */
export function examBadge(exam) {
  if (exam.attempt_status === "submitted") return { label: "Sudah dikerjakan", tone: "success" };
  if (exam.attempt_status === "blocked") return { label: "Dihentikan pengawas", tone: "danger" };
  if (exam.attempt_status === "in_progress") {
    return exam.status === "finished"
      ? { label: "Waktu habis", tone: "warning" }
      : { label: "Sedang dikerjakan", tone: "warning" };
  }
  if (exam.status === "finished") return { label: "Tidak mengikuti", tone: "danger" };
  return EXAM_STATUS[exam.status] ?? { label: "Ujian", tone: "neutral" };
}

/** Siswa bisa mulai/lanjut mengerjakan (di website). */
export const canTakeExam = (exam) =>
  exam.status === "active" && !["submitted", "blocked"].includes(exam.attempt_status);

const time = (value) => (value ? new Date(value).getTime() : 0);

/** Kelompok tab: berlangsung (paling cepat berakhir), akan datang, selesai (terbaru). */
export function groupExams(exams) {
  const list = exams ?? [];
  return {
    active: list.filter((e) => e.status === "active").sort((a, b) => time(a.end_at) - time(b.end_at)),
    upcoming: list
      .filter((e) => e.status === "upcoming")
      .sort((a, b) => time(a.start_at) - time(b.start_at)),
    finished: list
      .filter((e) => e.status === "finished")
      .sort((a, b) => time(b.end_at) - time(a.end_at)),
  };
}

/**
 * "Senin, 1 Desember 2026 · 07.30–09.00", atau dua tanggal bila berbeda hari.
 * Tanpa jadwal → null (CBT saat ini dibuka-tutup pengawas, tanpa jam).
 */
export function formatExamWindow(startAt, endAt) {
  if (!startAt) return null;
  if (!endAt) return `${formatDateLong(startAt)} · ${formatTime(startAt)}`;
  if (formatDateLong(startAt) === formatDateLong(endAt)) {
    return `${formatDateLong(startAt)} · ${formatTime(startAt)}–${formatTime(endAt)}`;
  }
  return `${formatDateShort(startAt)} ${formatTime(startAt)} – ${formatDateShort(endAt)} ${formatTime(endAt)}`;
}

/** Nilai ujian; null = belum ada / disembunyikan guru. */
export function formatExamScore(score) {
  if (score === null || score === undefined || score === "") return null;
  const value = Number(score);
  if (!Number.isFinite(value)) return null;
  return new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(value);
}
