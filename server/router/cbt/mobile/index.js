// /api/cbt/mobile/* untuk aplikasi Android siswa (mobile/docs/RANCANGAN.md §4.6, §4.7).
// Daftar ujian aktif kelas siswa + riwayat. Aturan kelas sama dengan
// GET /api/cbt/student-exams. Server dengan fitur student:cbt_take juga
// melayani masuk ujian dan pencatatan keluar ujian dari aplikasi; soal tetap
// dikerjakan di halaman web (WebView), jadi aturannya sama dengan website.
// Wajib kompatibel ke belakang: field hanya boleh ditambah.
import { Router } from "express";

import { authorize } from "../../../middleware/authorize.js";
import { withQuery } from "../../../utils/wrapper.js";
import {
  enterStudentExam,
  recordStudentExamAway,
  resolveStudentExamScope,
} from "../RouterExam.js";

const router = Router();

// Halaman ujian siswa di website (client: cbtMenus.jsx).
const WEB_PATH = "/siswa/jadwal-ujian";
// Halaman mengerjakan ujian (client: cbtRoutes.jsx), dibuka aplikasi di WebView.
const EXAM_WEB_PATH = "/computer-based-test/start";
const HISTORY_LIMIT = 100;

/** c_exam_attendance.status → status pengerjaan di aplikasi. */
const toAttemptStatus = (status) => {
  switch (status) {
    case "selesai":
      return "submitted";
    case "mengerjakan":
    case "izin":
    case "izinkan":
      return "in_progress";
    case "pelanggaran":
      return "blocked";
    default:
      return "not_started";
  }
};

// GET /api/cbt/mobile/exams
router.get(
  "/exams",
  authorize("student"),
  withQuery(async (req, res, db) => {
    const scope = await resolveStudentExamScope(db, req.user.id);
    const classId = scope?.class_id || null;
    const gradeId = scope?.grade_id || null;

    // Ujian aktif untuk kelas siswa + ujian lain yang pernah ia ikuti (riwayat).
    const result = await db.query(
      `SELECT e.id,
              e.name,
              e.duration_minutes,
              e.is_active,
              b.type AS bank_type,
              s.name AS subject_name,
              t.full_name AS teacher_name,
              att.status AS attendance_status,
              att.start_at AS attempt_started_at
         FROM cbt.c_exam e
         JOIN cbt.c_bank b ON b.id = e.bank_id
         LEFT JOIN public.a_subject s ON s.id = b.subject_id
         LEFT JOIN public.u_users t ON t.id = b.teacher_id
         LEFT JOIN LATERAL (
           SELECT a.status, a.start_at
             FROM cbt.c_exam_attendance a
            WHERE a.exam_id = e.id
              AND a.student_id = $3
            ORDER BY a.updated_at DESC NULLS LAST, a.id DESC
            LIMIT 1
         ) att ON true
        WHERE (
                e.is_active = true
                AND $1::int IS NOT NULL
                AND ($2::int IS NULL OR e.grade_id = $2)
                AND EXISTS (
                  SELECT 1
                    FROM cbt.c_exam_class ec
                    JOIN public.a_class c ON c.id = ec.class_id
                   WHERE ec.exam_id = e.id
                     AND ec.class_id = $1
                     AND ($2::int IS NULL OR c.grade_id = $2)
                )
              )
           OR att.status IS NOT NULL
        ORDER BY e.is_active DESC, e.created_at DESC
        LIMIT ${HISTORY_LIMIT}`,
      [classId, gradeId, req.user.id],
    );

    return res.json({
      web_path: WEB_PATH,
      exam_web_path: EXAM_WEB_PATH,
      exams: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        subject_name: row.subject_name || null,
        teacher_name: row.teacher_name || null,
        bank_type: row.bank_type || null,
        duration_minutes: Number(row.duration_minutes) || null,
        // CBT belum punya jadwal mulai/selesai; ujian dibuka-tutup lewat is_active.
        start_at: null,
        end_at: null,
        status: row.is_active ? "active" : "finished",
        attempt_status: toAttemptStatus(row.attendance_status),
        attempt_started_at: row.attempt_started_at || null,
        // Halaman web siswa tidak menampilkan nilai; aplikasi mengikuti.
        score: null,
      })),
    });
  }),
);

// POST /api/cbt/mobile/exams/:id/enter { token }
// Sama dengan POST /api/cbt/student-exams/enter (token pengawas, status ujian).
router.post(
  "/exams/:id/enter",
  authorize("student"),
  withQuery((req, res, db) =>
    enterStudentExam(req, res, db, {
      exam_id: req.params.id,
      token: req.body?.token,
    }),
  ),
);

// POST /api/cbt/mobile/exams/:id/violation
//   { action: "leave" | "return" | "expire", reason?: "hidden" | "split" | "blur" | ... }
// Dikirim aplikasi saat siswa meninggalkan atau kembali ke layar ujian. Masa
// tenggang dihitung server dari away_started_at, sama dengan pindah tab di web.
// reason opsional (aplikasi lama tidak mengirimnya → tercatat "unknown").
router.post(
  "/exams/:id/violation",
  authorize("student"),
  withQuery((req, res, db) =>
    recordStudentExamAway(req, res, db, {
      exam_id: req.params.id,
      action: req.body?.action,
      reason: req.body?.reason,
      platform: "app",
    }),
  ),
);

export default router;
