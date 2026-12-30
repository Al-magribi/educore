// Fitur aplikasi mobile yang disediakan lms. Dibaca GET /api/mobile/app-info
// (server/router/mobile/index.js, milik main) dan dikirim di mobile.features.
// Awalan "student:" = fitur yang juga dibuka untuk siswa (mobile/docs/RANCANGAN.md §4.6);
// tanpa awalan = orang tua. Aplikasi lama mengabaikan kunci yang tidak dikenalnya.
export default [
  "attendance_push",
  "academic_report",
  "student_points",
  "student:academic_report",
  "student:student_points",
  "student:lms_schedule",
  "student:lms_subjects",
];
