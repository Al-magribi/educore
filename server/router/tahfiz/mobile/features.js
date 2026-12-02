// Fitur aplikasi mobile yang disediakan tahfiz. Dibaca GET /api/mobile/app-info
// (server/router/mobile/index.js, milik main) dan dikirim di mobile.features.
// Awalan "student:" = fitur yang juga dibuka untuk siswa (mobile/docs/RANCANGAN.md §4.6);
// tanpa awalan = orang tua. Aplikasi lama mengabaikan kunci yang tidak dikenalnya.
export default ["tahfiz_report", "student:tahfiz_report"];
