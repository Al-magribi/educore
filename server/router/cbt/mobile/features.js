// Fitur aplikasi mobile yang disediakan cbt. Dibaca GET /api/mobile/app-info
// (server/router/mobile/index.js) dan dikirim di mobile.features.
// Awalan "student:" = fitur untuk siswa (mobile/docs/RANCANGAN.md §4.6).
// student:cbt_take = ujian dikerjakan di aplikasi (WebView + penjaga, §4.7).
export default ["student:cbt_exams", "student:cbt_take"];
