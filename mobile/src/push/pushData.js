// Isi `data` notifikasi dari server (docs/RANCANGAN.md §5.2):
//   { type: "attendance", event, student_id, date, notification_id }
// Fungsi di sini murni (tanpa modul native) agar mudah dites.

export const ATTENDANCE_CHANNEL_ID = "absensi";
export const ATTENDANCE_CHANNEL_NAME = "Absensi datang & pulang";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const positiveInt = (value) => {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : null;
};

/** Data notifikasi dari objek NotificationResponse expo-notifications. */
export function dataOfResponse(response) {
  const data = response?.notification?.request?.content?.data;
  return data && typeof data === "object" ? data : {};
}

/** id inbox (u_mobile_notifications) untuk ditandai dibaca, atau null. */
export const notificationIdOf = (data) => positiveInt(data?.notification_id);

/**
 * Tujuan saat notifikasi diketuk. Absensi → layar Absensi (tab Menu) pada anak & tanggal
 * terkait; jenis lain (atau data rusak) → tab Notifikasi.
 * @returns {{ pathname: string, params?: Record<string, string> }}
 */
export function routeForNotification(data) {
  if (data?.type === "attendance") {
    const params = {};
    const studentId = positiveInt(data.student_id);
    if (studentId) params.student_id = String(studentId);
    if (typeof data.date === "string" && DATE_PATTERN.test(data.date)) params.date = data.date;
    return { pathname: "/menu/attendance", params };
  }
  return { pathname: "/notifications" };
}

/** Kunci unik respons agar satu ketukan tidak diproses dua kali. */
export const responseKey = (response) =>
  response?.notification?.request?.identifier
    ? `${response.notification.request.identifier}:${response.actionIdentifier ?? ""}`
    : null;
