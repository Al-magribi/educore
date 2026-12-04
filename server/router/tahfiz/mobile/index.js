// /api/tahfiz/mobile/* untuk aplikasi Android siswa & orang tua (milik feature/tahfiz).
// Kontrak: mobile/docs/RANCANGAN.md §4.5 tahap 3 (orang tua) dan §4.6 (siswa). Angka dihitung oleh
// buildPersonalReportResponse (sama dengan halaman web); di sini hanya bentuk
// datanya yang disusun ulang. Wajib kompatibel ke belakang: field hanya boleh ditambah.
import { Router } from "express";

import { authorize } from "../../../middleware/authorize.js";
import { withQuery } from "../../../utils/wrapper.js";
import { buildPersonalReportResponse, hasTable } from "../RouterReport.js";

const router = Router();

const NO_ACCESS = "Anda tidak memiliki akses ke data siswa ini.";
const NO_DATA_NOTICE = "Belum ada data tahfiz siswa di periode aktif.";

/** Anak milik orang tua yang terdaftar di kelas pada periode aktif (§4.5 "Anak yang ditampilkan"). */
const isActiveChild = async (db, parentUserId, studentId) => {
  const result = await db.query(
    `SELECT 1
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
       JOIN public.u_class_enrollments ce
         ON ce.student_id = s.user_id
        AND ce.periode_id = ap.id
      WHERE ps.parent_user_id = $1
        AND ps.student_id = $2
        AND u.is_active IS DISTINCT FROM false
      LIMIT 1`,
    [parentUserId, studentId],
  );
  return result.rowCount > 0;
};

/** Siswa sendiri terdaftar di kelas pada periode aktif. */
const isActiveStudent = async (db, studentId) => {
  const result = await db.query(
    `SELECT 1
       FROM public.u_students s
       JOIN public.u_users u ON u.id = s.user_id
       JOIN LATERAL (
         SELECT p.id
           FROM public.a_periode p
          WHERE p.homebase_id = s.homebase_id
            AND p.is_active = true
          ORDER BY p.id DESC
          LIMIT 1
       ) ap ON true
       JOIN public.u_class_enrollments ce
         ON ce.student_id = s.user_id
        AND ce.periode_id = ap.id
      WHERE s.user_id = $1
        AND u.is_active IS DISTINCT FROM false
      LIMIT 1`,
    [studentId],
  );
  return result.rowCount > 0;
};

const toJakartaDate = (value) => {
  if (!value) return null;
  const text = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
  return new Date(value).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
};

const targetItemLabel = (item) => {
  if (item.target_type === "juz" || (!item.surah_number && item.juz_number)) {
    return `Juz ${item.juz_number}`;
  }
  const surah = `${item.surah_number}. ${item.surah_name_latin || "Surah"}`;
  if (item.start_ayat && item.end_ayat) return `${surah} ayat ${item.start_ayat}-${item.end_ayat}`;
  return surah;
};

const recordRange = (record) => {
  const start = `${record.start_surah_number}. ${record.start_surah_name}`;
  if (!record.end_surah_number || record.end_surah_number === record.start_surah_number) {
    return `${start} ayat ${record.start_ayat}-${record.end_ayat}`;
  }
  const end = `${record.end_surah_number}. ${record.end_surah_name}`;
  return `${start} ayat ${record.start_ayat} – ${end} ayat ${record.end_ayat}`;
};

const emptySummary = () => ({
  target_ayahs: 0,
  achieved_ayahs: 0,
  completion_percent: 0,
  active_plans: 0,
  completed_plans: 0,
  total_records: 0,
  ziyadah_records: 0,
  last_record_date: null,
});

const emptyReport = () => ({
  periode_name: null,
  summary: emptySummary(),
  targets: [],
  records: [],
  notice: NO_DATA_NOTICE,
});

// GET /api/tahfiz/mobile/report?student_id= (siswa: tanpa student_id, datanya sendiri)
router.get(
  "/report",
  authorize("student", "parent"),
  withQuery(async (req, res, db) => {
    let studentId = req.user.id;
    if (req.user.role === "student") {
      if (!(await isActiveStudent(db, studentId))) return res.json(emptyReport());
    } else {
      studentId = Number.parseInt(req.query.student_id, 10);
      if (!Number.isInteger(studentId) || studentId <= 0) {
        return res.status(400).json({ message: "student_id wajib diisi." });
      }
      if (!(await isActiveChild(db, req.user.id, studentId))) {
        return res.status(403).json({ message: NO_ACCESS });
      }
    }

    if (!(await hasTable(db, "tahfiz", "t_ayah"))) {
      return res.json({
        periode_name: null,
        summary: emptySummary(),
        targets: [],
        records: [],
        notice: NO_DATA_NOTICE,
      });
    }

    const { students } = await buildPersonalReportResponse(db, [studentId]);
    const report = students[0];
    if (!report) {
      return res.json({
        periode_name: null,
        summary: emptySummary(),
        targets: [],
        records: [],
        notice: NO_DATA_NOTICE,
      });
    }

    const { overview } = report;
    const rowsByPlan = new Map(report.student_rows.map((row) => [Number(row.plan_id), row]));

    return res.json({
      periode_name: report.student.periode_name || null,
      summary: {
        target_ayahs: Number(overview.total_target_ayahs || 0),
        achieved_ayahs: Number(overview.total_achieved_ayahs || 0),
        completion_percent: Number(overview.average_completion_percentage || 0),
        active_plans: Number(overview.active_plan_count || 0),
        completed_plans: Number(overview.completed_plans || 0),
        total_records: Number(overview.total_records || 0),
        ziyadah_records: Number(overview.ziyadah_records || 0),
        last_record_date: toJakartaDate(overview.last_record_date),
      },
      targets: report.plans.map((plan) => {
        const row = rowsByPlan.get(Number(plan.plan_id));
        return {
          id: plan.plan_id,
          title: plan.title,
          target_ayahs: Number(plan.target_total_ayahs || 0),
          achieved_ayahs: Number(row?.achieved_ayahs || 0),
          percent: Number(row?.completion_percentage || 0),
          completed: Boolean(row?.is_completed),
          items: (plan.items || []).map(targetItemLabel),
          notes: plan.notes || null,
        };
      }),
      records: report.recent_records.map((record) => ({
        id: record.id,
        date: toJakartaDate(record.date),
        activity: record.activity_name,
        range: recordRange(record),
        fluency: record.fluency_grade || null,
        tajweed: record.tajweed_grade || null,
        note: record.note || null,
        recorded_by: record.recorded_by_name || null,
      })),
      ...(report.student?.student_id ? {} : { notice: NO_DATA_NOTICE }),
    });
  }),
);

export default router;
