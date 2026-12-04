// Konteks siswa di periode aktif satuannya: kelas, tingkat, periode. Dipakai
// menu mobile untuk siswa (RANCANGAN.md §4.6) dan orang tua (§4.5). Siswa yang
// tidak terdaftar di kelas pada periode aktif → null.

const CONTEXT_SELECT = `
  SELECT s.user_id AS student_id,
         s.homebase_id,
         ap.id AS periode_id,
         ap.name AS periode_name,
         ce.class_id,
         c.name AS class_name,
         c.grade_id
    FROM public.u_students s
    JOIN public.u_users u ON u.id = s.user_id
    JOIN LATERAL (
      SELECT p.id, p.name
        FROM public.a_periode p
       WHERE p.homebase_id = s.homebase_id
         AND p.is_active = true
       ORDER BY p.id DESC
       LIMIT 1
    ) ap ON true
    JOIN public.u_class_enrollments ce
      ON ce.student_id = s.user_id
     AND ce.periode_id = ap.id
    JOIN public.a_class c ON c.id = ce.class_id`;

/** Siswa aktif (dirinya sendiri). */
export const loadActiveStudent = async (db, studentId) => {
  const result = await db.query(
    `${CONTEXT_SELECT}
      WHERE s.user_id = $1
        AND u.is_active IS DISTINCT FROM false
      LIMIT 1`,
    [studentId],
  );
  return result.rows[0] || null;
};

/** Anak milik orang tua yang aktif di periode aktif (u_parent_students). */
export const loadActiveChild = async (db, parentUserId, studentId) => {
  const result = await db.query(
    `${CONTEXT_SELECT}
      JOIN public.u_parent_students ps ON ps.student_id = s.user_id
      WHERE ps.parent_user_id = $1
        AND s.user_id = $2
        AND u.is_active IS DISTINCT FROM false
      LIMIT 1`,
    [parentUserId, studentId],
  );
  return result.rows[0] || null;
};

export const NO_ACTIVE_CLASS =
  "Kamu belum terdaftar di kelas pada tahun ajaran aktif. Hubungi wali kelas atau tata usaha.";
