// Format angka & label untuk Laporan Akademik.

export const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

const numberFormat = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 });

/** 82.5 → "82,5"; null → "–" (belum ada nilai). */
export function formatScore(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "–";
  return numberFormat.format(Number(value));
}

/** 75 → "75%"; null → "–". */
export function formatPercent(value) {
  const text = formatScore(value);
  return text === "–" ? text : `${text}%`;
}

/** { month: 10, year: 2026 } → "Oktober 2026". Tahun opsional. */
export function formatReportMonth(month, year) {
  const name = MONTH_NAMES[Number(month) - 1];
  if (!name) return "";
  return year ? `${name} ${year}` : name;
}

/**
 * Bulan sebelum/sesudah dalam daftar bulan tahun ajaran dari server.
 * @param {{ month: number }[]} months
 * @returns {{ prev: number|null, next: number|null }}
 */
export function neighborMonths(months, month) {
  const index = (months ?? []).findIndex((item) => item.month === month);
  if (index < 0) return { prev: null, next: null };
  return {
    prev: index > 0 ? months[index - 1].month : null,
    next: index < months.length - 1 ? months[index + 1].month : null,
  };
}

/** Mapel dianggap punya data bulan itu bila ada absensi atau nilai apa pun. */
export function subjectHasData(subject) {
  return (
    subject.attendance.meetings > 0 ||
    subject.attitude.average !== null ||
    subject.formative.entries.length > 0 ||
    subject.summative.entries.length > 0
  );
}
