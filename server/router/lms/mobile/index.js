// /api/lms/mobile/* untuk aplikasi Android siswa & orang tua (milik feature/lms).
// Kontrak: mobile/docs/RANCANGAN.md §4.4–§4.6. Wajib kompatibel ke belakang: aplikasi
// versi lama tetap dipakai, jadi field hanya boleh ditambah, tidak diubah/dihapus.
import { Router } from "express";

import { authorize } from "../../../middleware/authorize.js";
import { withQuery } from "../../../utils/wrapper.js";
import {
  isValidMonth,
  loadAttendanceItems,
  loadMonthItems,
  loadStudents,
  publicStudent,
  summarize,
  todayJakarta,
} from "./attendanceView.js";
import { startMobileAttendanceNotifier } from "./notify.js";
import parentMenu from "./parentMenu.js";
import studentMenu from "./studentMenu.js";

const router = Router();

startMobileAttendanceNotifier();

/**
 * Anak milik orang tua yang aktif dan terdaftar di kelas pada periode aktif
 * homebase-nya. Anak yang sudah lulus/keluar (tidak ada enrollment periode aktif)
 * tidak ditampilkan di aplikasi (RANCANGAN.md §4.5 "Anak yang ditampilkan").
 */
const childIdsOf = async (db, parentUserId) => {
  const result = await db.query(
    `SELECT ps.student_id
       FROM public.u_parent_students ps
       JOIN public.u_students s ON s.user_id = ps.student_id
       JOIN public.u_users u ON u.id = s.user_id
       JOIN LATERAL (
         SELECT p.id
           FROM public.a_periode p
          WHERE p.homebase_id = s.homebase_id
            AND p.is_active = true
          ORDER BY p.id DESC
          LIMIT 1
       ) ap ON true
      WHERE ps.parent_user_id = $1
        AND u.is_active IS DISTINCT FROM false
        AND EXISTS (
          SELECT 1 FROM public.u_class_enrollments ce
           WHERE ce.student_id = s.user_id AND ce.periode_id = ap.id
        )
      ORDER BY ps.student_id`,
    [parentUserId],
  );
  return result.rows.map((row) => Number(row.student_id));
};

const todayItem = async (db, student, today) =>
  (await loadAttendanceItems(db, { student, startDate: today, endDate: today }))[0];

// GET /api/lms/mobile/home
router.get(
  "/home",
  authorize("student", "parent"),
  withQuery(async (req, res, db) => {
    const today = todayJakarta();

    if (req.user.role === "student") {
      const [student] = await loadStudents(db, [req.user.id]);
      if (!student) {
        return res.status(404).json({ message: "Data siswa tidak ditemukan." });
      }
      const month = today.slice(0, 7);
      const items = await loadMonthItems(db, { student, month });
      return res.json({
        role: "student",
        date: today,
        student: publicStudent(student),
        today: items.find((item) => item.date === today) || (await todayItem(db, student, today)),
        month,
        month_summary: summarize(items),
      });
    }

    const students = await loadStudents(db, await childIdsOf(db, req.user.id));
    const children = await Promise.all(
      students.map(async (student) => ({
        student: publicStudent(student),
        today: await todayItem(db, student, today),
      })),
    );
    return res.json({ role: "parent", date: today, children });
  }),
);

// GET /api/lms/mobile/attendance?student_id=&month=YYYY-MM
router.get(
  "/attendance",
  authorize("student", "parent"),
  withQuery(async (req, res, db) => {
    const month = String(req.query.month || todayJakarta().slice(0, 7));
    if (!isValidMonth(month)) {
      return res.status(400).json({ message: "Format bulan harus YYYY-MM." });
    }

    let studentId = req.user.id; // siswa: student_id diabaikan
    if (req.user.role === "parent") {
      studentId = Number.parseInt(req.query.student_id, 10);
      if (!Number.isInteger(studentId) || studentId <= 0) {
        return res.status(400).json({ message: "student_id wajib diisi." });
      }
      if (!(await childIdsOf(db, req.user.id)).includes(studentId)) {
        return res
          .status(403)
          .json({ message: "Anda tidak memiliki akses ke data siswa ini." });
      }
    }

    const [student] = await loadStudents(db, [studentId]);
    if (!student) {
      return res.status(404).json({ message: "Data siswa tidak ditemukan." });
    }

    const items = await loadMonthItems(db, { student, month });
    return res.json({
      student: publicStudent(student),
      month,
      items,
      summary: summarize(items),
    });
  }),
);

// Laporan akademik & poin untuk orang tua (§4.5 tahap 1) dan siswa (§4.6).
router.use(parentMenu);
// Menu khusus siswa: /schedule, /subjects, /subjects/:id (§4.6).
router.use(studentMenu);

export default router;
