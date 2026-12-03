// Jenis pelanggaran ujian CBT (kolom reason di cbt.c_exam_violation_log).
// Dipakai layar ujian siswa dan laporan pengawas agar istilahnya sama.

export const VIOLATION_REASON_LABELS = {
  hidden: "Pindah tab atau aplikasi",
  closed: "Menutup atau memuat ulang halaman",
  fullscreen_exit: "Keluar dari layar penuh",
  split: "Split screen atau jendela diperkecil",
  blur: "Membuka jendela atau aplikasi lain",
  unknown: "Meninggalkan layar ujian",
};

// Label pendek untuk tag di kartu siswa.
export const VIOLATION_REASON_SHORT = {
  hidden: "Pindah tab/aplikasi",
  closed: "Tutup/muat ulang",
  fullscreen_exit: "Keluar layar penuh",
  split: "Split screen",
  blur: "Jendela lain",
  unknown: "Keluar layar",
};

// Warna preset Tag antd.
export const VIOLATION_REASON_TAG_COLORS = {
  hidden: "orange",
  closed: "default",
  fullscreen_exit: "volcano",
  split: "red",
  blur: "purple",
  unknown: "default",
};

export const VIOLATION_PLATFORM_LABELS = {
  web: "Browser",
  app: "Aplikasi",
};

export const getViolationLabel = (reason, short = false) => {
  const map = short ? VIOLATION_REASON_SHORT : VIOLATION_REASON_LABELS;
  return map[reason] || map.unknown;
};

export const getViolationTagColor = (reason) =>
  VIOLATION_REASON_TAG_COLORS[reason] || VIOLATION_REASON_TAG_COLORS.unknown;
