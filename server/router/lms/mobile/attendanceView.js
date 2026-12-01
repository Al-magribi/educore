// Bentuk data absensi harian untuk aplikasi mobile (mobile/docs/RANCANGAN.md §4.4).
// Status server (attendance.daily_attendance) dipetakan ke status aplikasi:
//   hadir · terlambat · izin · sakit · alpa · libur · belum_absen
import { toJakartaDateString } from "../../../services/attendance/rfidDailyAttendance.js";
import {
  getCalendarConfig,
  isWeekendHoliday,
} from "../../../services/attendance/holidayCalendar.js";

export const APP_STATUSES = [
  "hadir",
  "terlambat",
  "izin",
  "sakit",
  "alpa",
  "libur",
  "belum_absen",
];

export const STATUS_LABELS = {
  hadir: "Hadir",
  terlambat: "Terlambat",
  izin: "Izin",
  sakit: "Sakit",
  alpa: "Alpa",
  libur: "Libur",
  belum_absen: "Belum absen",
};

const MONTH_PATTERN = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isValidMonth = (value) => MONTH_PATTERN.test(String(value || ""));

export const todayJakarta = () => toJakartaDateString(new Date());

/** Status server -> status aplikasi. */
export const toAppStatus = (row) => {
  const status = String(row?.attendance_status || "");
  const late = Number(row?.late_minutes || 0) > 0;
  switch (status) {
    case "present":
      return "hadir";
    case "late":
      return "terlambat";
    case "sick":
      return "sakit";
    case "permit":
    case "excused":
      return "izin";
    case "absent":
      return "alpa";
    case "not_scheduled":
      return "libur";
    case "incomplete":
    case "insufficient_hours":
      // Sudah datang, tetapi belum/kurang jam pulang: tetap tercatat hadir.
      return late ? "terlambat" : "hadir";
    default:
      // pending / status baru: hadir bila sudah scan masuk.
      if (row?.checkin_at) return late ? "terlambat" : "hadir";
      return "belum_absen";
  }
};

// Jam dikirim dalam zona Asia/Jakarta, mis. 2026-11-28T06:52:10+07:00.
const jakartaIsoSql = (column) =>
  `CASE WHEN ${column} IS NULL THEN NULL ELSE
     to_char(${column} AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD"T"HH24:MI:SS"+07:00"') END`;

const emptyItem = (date, status, note = null) => ({
  date,
  checkin_at: null,
  checkout_at: null,
  status,
  late_minutes: 0,
  note,
});

const toItem = (row) => ({
  date: row.date,
  checkin_at: row.checkin_at,
  checkout_at: row.checkout_at,
  status: toAppStatus(row),
  late_minutes: Number(row.late_minutes || 0),
  note: row.notes || null,
});

const listDates = (startDate, endDate) => {
  const dates = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= end) {
    dates.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return dates;
};

const monthRange = (month) => {
  const [year, mon] = month.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, mon, 0)).getUTCDate();
  return { startDate: `${month}-01`, endDate: `${month}-${String(lastDay).padStart(2, "0")}` };
};

/**
 * Item absensi per tanggal untuk satu siswa, dari startDate sampai endDate
 * (maksimal hari ini), terbaru dulu. Tanggal tanpa data: libur bila akhir
 * pekan/hari libur siswa, selain itu belum_absen.
 */
export const loadAttendanceItems = async (db, { student, startDate, endDate }) => {
  const today = todayJakarta();
  const lastDate = endDate > today ? today : endDate;
  if (startDate > lastDate) return [];

  const [rowsRes, holidaysRes, calendar] = await Promise.all([
    db.query(
      `SELECT to_char(attendance_date, 'YYYY-MM-DD') AS date,
              attendance_status, late_minutes, notes,
              ${jakartaIsoSql("checkin_at")} AS checkin_at,
              ${jakartaIsoSql("checkout_at")} AS checkout_at
         FROM attendance.daily_attendance
        WHERE user_id = $1
          AND target_role = 'student'
          AND attendance_date BETWEEN $2::date AND $3::date`,
      [student.id, startDate, lastDate],
    ),
    student.homebase_id
      ? db.query(
          `SELECT to_char(holiday_date, 'YYYY-MM-DD') AS date, name
             FROM attendance.attendance_holiday
            WHERE homebase_id = $1
              AND is_active = true
              AND applies_to_role IN ('all', 'student')
              AND holiday_date BETWEEN $2::date AND $3::date`,
          [student.homebase_id, startDate, lastDate],
        )
      : Promise.resolve({ rows: [] }),
    student.homebase_id ? getCalendarConfig(db, student.homebase_id) : null,
  ]);

  const rowsByDate = new Map(rowsRes.rows.map((row) => [row.date, row]));
  const holidaysByDate = new Map(holidaysRes.rows.map((row) => [row.date, row.name]));

  return listDates(startDate, lastDate)
    .reverse()
    .map((date) => {
      const row = rowsByDate.get(date);
      if (row && (row.checkin_at || !["pending", "not_scheduled"].includes(row.attendance_status))) {
        return toItem({ ...row, date });
      }
      if (holidaysByDate.has(date)) return emptyItem(date, "libur", holidaysByDate.get(date));
      if (isWeekendHoliday(date, calendar)) return emptyItem(date, "libur", "Akhir pekan");
      if (row?.attendance_status === "not_scheduled") return emptyItem(date, "libur");
      return emptyItem(date, "belum_absen");
    });
};

export const loadMonthItems = (db, { student, month }) =>
  loadAttendanceItems(db, { student, ...monthRange(month) });

export const summarize = (items) => {
  const summary = Object.fromEntries(APP_STATUSES.map((status) => [status, 0]));
  items.forEach((item) => {
    summary[item.status] = (summary[item.status] || 0) + 1;
  });
  summary.school_days = items.filter((item) => item.status !== "libur").length;
  return summary;
};

/** Profil singkat siswa yang dipakai aplikasi. */
export const loadStudents = async (db, studentIds) => {
  if (studentIds.length === 0) return [];
  const result = await db.query(
    `SELECT u.id, u.full_name, s.nis, c.name AS class_name, u.gender, u.img_url,
            s.homebase_id
       FROM public.u_users u
       JOIN public.u_students s ON s.user_id = u.id
       LEFT JOIN public.a_class c ON c.id = s.current_class_id
      WHERE u.id = ANY($1::int[])
      ORDER BY u.full_name ASC`,
    [studentIds],
  );
  return result.rows;
};

export const publicStudent = ({ homebase_id: _homebaseId, ...student }) => student;
