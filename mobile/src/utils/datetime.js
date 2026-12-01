// Format tanggal & jam untuk UI: id-ID, 24 jam, selalu zona Asia/Jakarta.
// Lihat mobile/CLAUDE.md §5 ("Waktu").
//
// Asia/Jakarta tetap UTC+7 tanpa DST, jadi cukup utcOffset(+7) dan tidak
// bergantung pada data zona waktu Intl di perangkat.
import dayjs from "dayjs";
import "dayjs/locale/id";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);

const JAKARTA_OFFSET_MINUTES = 7 * 60;
const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_ONLY = /^\d{4}-\d{2}$/;
const EMPTY = "–";

// Tanggal tanpa jam ("2026-11-28") adalah tanggal kalender sekolah: jangan
// digeser zona waktu. Timestamp lengkap dikonversi ke WIB.
const toJakarta = (value) => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && DATE_ONLY.test(value)) {
    const d = dayjs.utc(value).utcOffset(0).locale("id");
    return d.isValid() ? d : null;
  }
  const d = dayjs(value).utcOffset(JAKARTA_OFFSET_MINUTES).locale("id");
  return d.isValid() ? d : null;
};

/** "06.52" */
export function formatTime(value) {
  const d = toJakarta(value);
  return d ? d.format("HH.mm") : EMPTY;
}

/** "Jumat, 28 November 2026" */
export function formatDateLong(value) {
  const d = toJakarta(value);
  return d ? d.format("dddd, D MMMM YYYY") : EMPTY;
}

/** "Jumat, 28 November" */
export function formatDateShort(value) {
  const d = toJakarta(value);
  return d ? d.format("dddd, D MMMM") : EMPTY;
}

/** "28 Nov" */
export function formatDayMonth(value) {
  const d = toJakarta(value);
  return d ? d.format("D MMM") : EMPTY;
}

/** "2026-11" → "November 2026" */
export function formatMonth(month) {
  if (typeof month !== "string" || !MONTH_ONLY.test(month)) return EMPTY;
  return toJakarta(`${month}-01`).format("MMMM YYYY");
}

/** Tanggal hari ini di Jakarta, "YYYY-MM-DD". */
export function todayJakarta(now = new Date()) {
  return dayjs(now).utcOffset(JAKARTA_OFFSET_MINUTES).format("YYYY-MM-DD");
}

/** Bulan berjalan di Jakarta, "YYYY-MM". */
export function currentMonthJakarta(now = new Date()) {
  return dayjs(now).utcOffset(JAKARTA_OFFSET_MINUTES).format("YYYY-MM");
}

/**
 * Waktu notifikasi: "Baru saja", "5 menit lalu", "Hari ini, 06.52",
 * "Kemarin, 06.52", lalu "28 Nov, 06.52" (tahun ditambahkan bila berbeda).
 */
export function formatRelativeTime(value, now = new Date()) {
  const d = toJakarta(value);
  if (!d) return EMPTY;
  const current = dayjs(now).utcOffset(JAKARTA_OFFSET_MINUTES).locale("id");
  const diffMinutes = current.diff(d, "minute");

  if (diffMinutes >= 0 && diffMinutes < 1) return "Baru saja";
  if (diffMinutes >= 1 && diffMinutes < 60) return `${diffMinutes} menit lalu`;

  const time = d.format("HH.mm");
  const day = d.format("YYYY-MM-DD");
  if (day === current.format("YYYY-MM-DD")) return `Hari ini, ${time}`;
  if (day === current.subtract(1, "day").format("YYYY-MM-DD")) return `Kemarin, ${time}`;
  if (d.year() === current.year()) return `${d.format("D MMM")}, ${time}`;
  return `${d.format("D MMM YYYY")}, ${time}`;
}

/** Geser bulan "YYYY-MM" sebanyak `delta` (boleh negatif). */
export function shiftMonth(month, delta) {
  return dayjs.utc(`${month}-01`).add(delta, "month").format("YYYY-MM");
}
