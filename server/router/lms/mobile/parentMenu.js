// Menu orang tua di aplikasi mobile: Laporan Akademik & Poin Siswa
// (mobile/docs/RANCANGAN.md §4.5, tahap 1). Angka dihitung oleh fungsi yang
// sama dengan halaman web; di sini hanya bentuk datanya yang disusun ulang.
// Wajib kompatibel ke belakang: field hanya boleh ditambah.
import { Router } from "express";

import { authorize } from "../../../middleware/authorize.js";
import { withQuery } from "../../../utils/wrapper.js";
import {
  buildSubjectReports,
  reportYearOf,
  round2,
  semesterOfMonth,
} from "../academicReport.js";
import { getStudentPointOverview } from "../RouterPoint.js";
import { loadStudents, publicStudent, todayJakarta } from "./attendanceView.js";

const router = Router();

const NO_ACCESS = "Anda tidak memiliki akses ke data siswa ini.";

/**
 * Anak milik orang tua yang terdaftar di kelas pada periode aktif satuannya.
 * Anak yang lulus/keluar → null (dibalas 403, §4.5 "Anak yang ditampilkan").
 */
const loadActiveChild = async (db, parentUserId, studentId) => {
  const result = await db.query(
    `SELECT s.user_id AS student_id,
            s.homebase_id,
            ap.id AS periode_id,
            ap.name AS periode_name,
            ce.class_id
       FROM public.u_parent_students ps
       JOIN public.u_students s ON s.user_id = ps.student_id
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
      WHERE ps.parent_user_id = $1
        AND ps.student_id = $2
        AND u.is_active IS DISTINCT FROM false
      LIMIT 1`,
    [parentUserId, studentId],
  );
  return result.rows[0] || null;
};

/** student_id dari query + cek kepemilikan. Mengembalikan { child, student } atau mengirim error. */
const resolveChild = async (req, res, db) => {
  const studentId = Number.parseInt(req.query.student_id, 10);
  if (!Number.isInteger(studentId) || studentId <= 0) {
    res.status(400).json({ message: "student_id wajib diisi." });
    return null;
  }
  const child = await loadActiveChild(db, req.user.id, studentId);
  if (!child) {
    res.status(403).json({ message: NO_ACCESS });
    return null;
  }
  const [student] = await loadStudents(db, [studentId]);
  if (!student) {
    res.status(404).json({ message: "Data siswa tidak ditemukan." });
    return null;
  }
  return { child, student: publicStudent(student) };
};

const averageOf = (values) => {
  const list = values.filter((value) => value !== null && value !== undefined);
  return list.length ? round2(list.reduce((sum, value) => sum + Number(value), 0) / list.length) : null;
};

/** Bulan rapor terakhir yang dirilis: bulan lalu, atau dua bulan lalu sebelum tanggal 10. */
const defaultReportMonth = (today) => {
  const [, month, day] = today.split("-").map(Number);
  return ((month - (day < 10 ? 2 : 1) - 1 + 12) % 12) + 1;
};

const toAppSubject = (report) => {
  const meetings = report.attendance.total_meetings;
  const summativeValues = report.summative.entries.flatMap((entry) => [
    entry.score_written,
    entry.score_skill,
  ]);
  const hasSummative = summativeValues.some((value) => value !== null && value !== undefined);
  const hasFormative = report.formative.entries.some(
    (entry) => entry.score !== null && entry.score !== undefined,
  );
  const score = report.attitude.score;

  return {
    id: report.subject_id,
    name: report.subject_name,
    code: report.subject_code || null,
    attendance: {
      meetings,
      percent: meetings ? report.attendance.percent_hadir : null,
      ...report.attendance.summary,
    },
    attitude: {
      average: score.average_score,
      kinerja: score.kinerja,
      kedisiplinan: score.kedisiplinan,
      keaktifan: score.keaktifan,
      percaya_diri: score.percaya_diri,
      note: report.attitude.teacher_note,
    },
    formative: {
      average: hasFormative ? report.formative.average_score : null,
      entries: report.formative.entries.map((entry) => ({
        chapter: entry.chapter_title,
        type: entry.type,
        score: entry.score,
      })),
    },
    summative: {
      average: hasSummative ? report.summative.average_score : null,
      entries: report.summative.entries.map((entry) => ({
        chapter: entry.chapter_title,
        type: entry.type,
        written: entry.score_written,
        skill: entry.score_skill,
        final: entry.final_score,
      })),
    },
  };
};

// GET /api/lms/mobile/academic-report?student_id=&month=1..12
router.get(
  "/academic-report",
  authorize("parent"),
  withQuery(async (req, res, db) => {
    let month;
    if (req.query.month === undefined || req.query.month === "") {
      month = defaultReportMonth(todayJakarta());
    } else {
      month = Number(req.query.month);
      if (!Number.isInteger(month) || month < 1 || month > 12) {
        return res.status(400).json({ message: "Bulan tidak valid. Gunakan 1 sampai 12." });
      }
    }

    const resolved = await resolveChild(req, res, db);
    if (!resolved) return undefined;
    const { child, student } = resolved;

    const semester = semesterOfMonth(month);
    const months = [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].map((m) => {
      const s = semesterOfMonth(m);
      return { month: m, year: reportYearOf(child.periode_name, s), semester: s };
    });

    const reports = await buildSubjectReports(db, {
      studentId: Number(child.student_id),
      classId: Number(child.class_id),
      periodeId: Number(child.periode_id),
      periodeName: child.periode_name,
      semester,
      month,
    });
    const subjects = reports.map(toAppSubject);

    return res.json({
      student,
      month,
      semester,
      year: reportYearOf(child.periode_name, semester),
      periode_name: child.periode_name,
      months,
      summary: {
        subjects: subjects.length,
        attendance_percent: averageOf(subjects.map((subject) => subject.attendance.percent)),
        attitude_average: averageOf(subjects.map((subject) => subject.attitude.average)),
        formative_average: averageOf(subjects.map((subject) => subject.formative.average)),
        summative_average: averageOf(subjects.map((subject) => subject.summative.average)),
      },
      subjects,
    });
  }),
);

const toDateOnly = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    const pad = (n) => String(n).padStart(2, "0");
    return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
  }
  return String(value).slice(0, 10);
};

const toAppRules = (groups = []) =>
  groups
    .filter((group) => group.rules?.length)
    .map((group) => ({
      category: group.name,
      rules: group.rules.map((rule) => ({
        name: rule.name,
        value: Number(rule.point_value),
        description: rule.description || null,
      })),
    }));

// GET /api/lms/mobile/points?student_id=
router.get(
  "/points",
  authorize("parent"),
  withQuery(async (req, res, db) => {
    const resolved = await resolveChild(req, res, db);
    if (!resolved) return undefined;
    const { child, student } = resolved;

    const overview = await getStudentPointOverview(db, {
      homebaseId: child.homebase_id,
      studentId: Number(child.student_id),
      periodeId: child.periode_id,
    });
    const showBalance = Boolean(overview.pointConfig?.show_balance);
    const stats = overview.student || {};

    return res.json({
      student,
      periode_name: overview.periode?.name || child.periode_name,
      show_balance: showBalance,
      summary: {
        reward_total: Number(stats.total_reward || 0),
        punishment_total: Number(stats.total_punishment || 0),
        reward_count: Number(stats.reward_entries || 0),
        punishment_count: Number(stats.punishment_entries || 0),
        balance: showBalance ? Number(stats.balance || 0) : null,
      },
      entries: overview.entries.map((entry) => ({
        id: entry.id,
        type: entry.point_type,
        value: Number(entry.point_value),
        title: entry.title_snapshot,
        description: entry.description || null,
        category: entry.category_name || null,
        date: toDateOnly(entry.entry_date),
        given_by: entry.given_by_name || null,
      })),
      rules: {
        reward: toAppRules(overview.catalog.reward),
        punishment: toAppRules(overview.catalog.punishment),
      },
    });
  }),
);

export default router;
