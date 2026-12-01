// Cek apakah tabel aplikasi mobile sudah ada (database/patches/20261201_mobile_app.sql).
// Server sekolah bisa jalan dengan kode terbaru sebelum patch dijalankan; selama
// itu fitur mobile dianggap mati, bukan error.

const MOBILE_TABLES = [
  "public.u_mobile_sessions",
  "public.u_mobile_devices",
  "public.u_mobile_notifications",
];

// Hasil "siap" disimpan selamanya; "belum siap" dicek ulang tiap 60 detik
// agar patch yang baru dijalankan langsung terbaca tanpa restart.
const RECHECK_MS = 60 * 1000;
let ready = false;
let checkedAt = 0;

export const mobileSchemaReady = async (db) => {
  if (ready) return true;
  if (Date.now() - checkedAt < RECHECK_MS) return false;

  const result = await db.query(
    `SELECT bool_and(to_regclass(name) IS NOT NULL) AS ok
       FROM unnest($1::text[]) AS name`,
    [MOBILE_TABLES],
  );
  checkedAt = Date.now();
  ready = result.rows[0]?.ok === true;
  return ready;
};
