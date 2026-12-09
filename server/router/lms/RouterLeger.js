// Leger: nilai rapor semua siswa di satu kelas untuk semua mata pelajaran.
// Rumus nilai rapor sama dengan GET /recap/report-score (bobot formatif /
// sumatif / nilai akhir milik guru pengampu), dihitung sekaligus per mapel.
//
// Akses: admin satuan dan guru kurikulum (semua kelas di satuannya), serta wali
// kelas (hanya kelas perwaliannya pada periode yang dipilih).
import { Router } from "express";
import { withQuery } from "../../utils/wrapper.js";
import { authorize } from "../../middleware/authorize.js";
import {
  ensureClassHomeroomTable,
  getTeacherHomeroomClass,
} from "../../utils/homeroom.js";
import { canManageKurikulum } from "../../utils/staffAssignment.js";
import { MONTH_NAMES, SEMESTER_MONTHS, round2 } from "./academicReport.js";

const router = Router();

const MONTH_NAMES_EN = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

// Sama dengan monthNameToNumber di RouterRecap.js.
const monthNameToNumber = (monthName) => {
  if (!monthName) return null;
  const normalized = String(monthName).trim();
  const typeMatch = normalized.match(/M(\d{2})/i);
  if (typeMatch) return Number(typeMatch[1]);
  const yyyyMmMatch = normalized.match(/^(\d{4})-(\d{2})$/);
  if (yyyyMmMatch) return Number(yyyyMmMatch[2]);
  const dateMatch = normalized.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (dateMatch) return Number(dateMatch[2]);
  const numericMatch = normalized.match(/^(\d{1,2})$/);
  if (numericMatch) return Number(numericMatch[1]);
  const namePart = normalized.split(" ")[0]?.toLowerCase();
  const index = MONTH_NAMES.findIndex((item) => item.toLowerCase() === namePart);
  if (index >= 0) return index + 1;
  const englishIndex = MONTH_NAMES_EN.indexOf(namePart);
  if (englishIndex >= 0) return englishIndex + 1;
  return null;
};

const httpError = (message, statusCode) =>
  Object.assign(new Error(message), { statusCode });

const average = (values) =>
  values.length
    ? round2(values.reduce((sum, value) => sum + Number(value), 0) / values.length)
    : null;

// Admin satuan atau guru bertugas kurikulum: boleh membuka semua kelas.
const canViewAllClasses = (user) => canManageKurikulum(user);

const resolvePeriode = async (db, homebaseId, periodeId) => {
  const params = [homebaseId];
  let where = "homebase_id = $1 AND is_active = true";
  if (Number(periodeId) > 0) {
    params.push(Number(periodeId));
    where = "homebase_id = $1 AND id = $2";
  }
  const result = await db.query(
    `SELECT id, name, is_active
     FROM a_periode
     WHERE ${where}
     ORDER BY id DESC
     LIMIT 1`,
    params,
  );
  return result.rows[0] || null;
};

// Kelas yang boleh dibuka user pada periode tertentu.
const listAllowedClasses = async (db, user, periode) => {
  if (canViewAllClasses(user)) {
    const result = await db.query(
      `SELECT c.id, c.name, g.name AS grade_name
       FROM a_class c
       LEFT JOIN a_grade g ON g.id = c.grade_id
       WHERE c.homebase_id = $1
         AND (
           c.is_active IS DISTINCT FROM false
           OR EXISTS (
             SELECT 1 FROM u_class_enrollments e
             WHERE e.class_id = c.id AND e.periode_id = $2
           )
         )
       ORDER BY g.name ASC NULLS LAST, c.name ASC`,
      [user.homebase_id, periode.id],
    );
    return result.rows;
  }

  if (user?.role === "teacher") {
    const homeroom = await getTeacherHomeroomClass(db, {
      teacherId: user.id,
      homebaseId: user.homebase_id,
      periodeId: periode.id,
    });
    return homeroom
      ? [{ id: homeroom.id, name: homeroom.name, grade_name: homeroom.grade_name }]
      : [];
  }

  return [];
};

const ensureAccess = (user) => {
  if (canViewAllClasses(user) || user?.role === "teacher") return;
  throw httpError("Leger hanya untuk admin satuan, kurikulum, dan wali kelas.", 403);
};

router.get(
  "/leger/options",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    ensureAccess(req.user);
    const homebaseId = req.user.homebase_id;

    const periodes = await pool.query(
      `SELECT id, name, is_active
       FROM a_periode
       WHERE homebase_id = $1
       ORDER BY is_active DESC, id DESC`,
      [homebaseId],
    );

    const periode = await resolvePeriode(pool, homebaseId, req.query.periode_id);
    const classes = periode
      ? await listAllowedClasses(pool, req.user, periode)
      : [];

    return res.json({
      status: "success",
      data: {
        periode,
        periodes: periodes.rows,
        classes,
        is_homeroom_view: !canViewAllClasses(req.user),
      },
    });
  }),
);

router.get(
  "/leger",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    ensureAccess(req.user);
    const homebaseId = req.user.homebase_id;
    const classId = Number(req.query.class_id);
    const semester = Number(req.query.semester);

    if (!classId) throw httpError("Kelas wajib dipilih.", 400);
    if (![1, 2].includes(semester)) {
      throw httpError("Semester harus 1 atau 2.", 400);
    }

    const periode = await resolvePeriode(pool, homebaseId, req.query.periode_id);
    if (!periode) throw httpError("Periode aktif belum diatur.", 400);

    const allowedClasses = await listAllowedClasses(pool, req.user, periode);
    const classRow = allowedClasses.find((item) => Number(item.id) === classId);
    if (!classRow) {
      throw httpError(
        canViewAllClasses(req.user)
          ? "Kelas tidak ditemukan di satuan ini."
          : "Anda bukan wali kelas untuk kelas ini pada periode tersebut.",
        403,
      );
    }

    await ensureClassHomeroomTable();
    const homeroomResult = await pool.query(
      `SELECT u.full_name
       FROM a_class_homeroom ch
       JOIN u_users u ON u.id = ch.teacher_id
       WHERE ch.class_id = $1 AND ch.periode_id = $2
       LIMIT 1`,
      [classId, periode.id],
    );

    const studentsResult = await pool.query(
      `SELECT u.id AS student_id, u.full_name, st.nis, st.nisn
       FROM u_class_enrollments e
       JOIN u_users u ON u.id = e.student_id
       JOIN u_students st ON st.user_id = e.student_id
       WHERE e.class_id = $1 AND e.periode_id = $2
       ORDER BY u.full_name ASC`,
      [classId, periode.id],
    );

    // Mapel kelas + guru pengampu + bobotnya.
    const assignmentResult = await pool.query(
      `SELECT
         s.id AS subject_id,
         s.name AS subject_name,
         s.code AS subject_code,
         s.kkm,
         sc.name AS category_name,
         ats.teacher_id,
         tu.full_name AS teacher_name,
         w.weight_formative,
         w.weight_summative,
         w.weight_final
       FROM at_subject ats
       JOIN a_subject s ON s.id = ats.subject_id
       LEFT JOIN a_subject_category sc ON sc.id = s.category_id
       LEFT JOIN u_users tu ON tu.id = ats.teacher_id
       LEFT JOIN lms.l_score_weighting w
         ON w.teacher_id = ats.teacher_id AND w.subject_id = ats.subject_id
       WHERE ats.class_id = $1
         AND s.homebase_id = $2
       ORDER BY sc.name ASC NULLS LAST, s.name ASC, ats.teacher_id ASC`,
      [classId, homebaseId],
    );

    // Satu guru per mapel: utamakan guru yang bobotnya sudah lengkap (100).
    const subjectMap = new Map();
    for (const row of assignmentResult.rows) {
      const key = Number(row.subject_id);
      const weightFormative = Number(row.weight_formative ?? 0);
      const weightSummative = Number(row.weight_summative ?? 0);
      const weightFinal = Number(row.weight_final ?? 0);
      const configured = weightFormative + weightSummative + weightFinal === 100;
      const candidate = {
        subject_id: key,
        subject_name: row.subject_name,
        subject_code: row.subject_code,
        category_name: row.category_name,
        kkm: row.kkm === null || row.kkm === undefined ? null : Number(row.kkm),
        teacher_id: row.teacher_id ? Number(row.teacher_id) : null,
        teacher_name: row.teacher_name || null,
        weighting: {
          weight_formative: weightFormative,
          weight_summative: weightSummative,
          weight_final: weightFinal,
          configured,
        },
      };
      const current = subjectMap.get(key);
      if (!current || (!current.weighting.configured && configured)) {
        subjectMap.set(key, candidate);
      }
    }
    const subjects = [...subjectMap.values()];
    const subjectIds = subjects.map((item) => item.subject_id);
    const teacherBySubject = new Map(
      subjects.map((item) => [item.subject_id, item.teacher_id]),
    );

    const scoreParams = [classId, periode.id, semester, subjectIds];
    const [formativeResult, summativeResult, finalResult] = subjectIds.length
      ? await Promise.all([
          pool.query(
            `SELECT student_id, subject_id, teacher_id, month, type, score
             FROM lms.l_score_formative
             WHERE class_id = $1 AND periode_id = $2 AND semester = $3
               AND subject_id = ANY($4::int[])`,
            scoreParams,
          ),
          pool.query(
            `SELECT student_id, subject_id, teacher_id, month,
                    final_score, score_written, score_skill
             FROM lms.l_score_summative
             WHERE class_id = $1 AND periode_id = $2 AND semester = $3
               AND subject_id = ANY($4::int[])`,
            scoreParams,
          ),
          pool.query(
            `SELECT student_id, subject_id, teacher_id, final_grade
             FROM lms.l_score_final
             WHERE class_id = $1 AND periode_id = $2 AND semester = $3
               AND subject_id = ANY($4::int[])`,
            scoreParams,
          ),
        ])
      : [{ rows: [] }, { rows: [] }, { rows: [] }];

    const semesterMonths = SEMESTER_MONTHS[semester];
    // Nilai hanya dari guru pengampu terpilih, seperti report-score.
    const fromSubjectTeacher = (row) =>
      Number(row.teacher_id) === Number(teacherBySubject.get(Number(row.subject_id)));
    const keyOf = (row) => `${row.student_id}:${row.subject_id}`;
    const push = (map, key, value) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(Number(value));
    };

    const formativeMap = new Map();
    for (const row of formativeResult.rows) {
      if (!fromSubjectTeacher(row)) continue;
      const monthNumber = monthNameToNumber(row.month) ?? monthNameToNumber(row.type);
      if (monthNumber !== null && !semesterMonths.includes(monthNumber)) continue;
      if (row.score === null || row.score === undefined) continue;
      push(formativeMap, keyOf(row), row.score);
    }

    const summativeMap = new Map();
    for (const row of summativeResult.rows) {
      if (!fromSubjectTeacher(row)) continue;
      const monthNumber = monthNameToNumber(row.month);
      if (monthNumber !== null && !semesterMonths.includes(monthNumber)) continue;
      const value = [row.final_score, row.score_written, row.score_skill].find(
        (item) => item !== null && item !== undefined,
      );
      if (value === undefined) continue;
      push(summativeMap, keyOf(row), value);
    }

    const finalMap = new Map();
    for (const row of finalResult.rows) {
      if (!fromSubjectTeacher(row)) continue;
      if (row.final_grade === null || row.final_grade === undefined) continue;
      finalMap.set(keyOf(row), Number(row.final_grade));
    }

    const students = studentsResult.rows.map((student) => {
      const scores = {};
      const reportValues = [];
      for (const subject of subjects) {
        const key = `${student.student_id}:${subject.subject_id}`;
        const formative = average(formativeMap.get(key) || []);
        const summative = average(summativeMap.get(key) || []);
        const finalGrade = finalMap.get(key) ?? null;
        const { weighting } = subject;

        let report = null;
        if (weighting.configured) {
          let sum = 0;
          let hasComponent = false;
          if (weighting.weight_formative > 0 && formative !== null) {
            sum += (weighting.weight_formative / 100) * formative;
            hasComponent = true;
          }
          if (weighting.weight_summative > 0 && summative !== null) {
            sum += (weighting.weight_summative / 100) * summative;
            hasComponent = true;
          }
          if (weighting.weight_final > 0 && finalGrade !== null) {
            sum += (weighting.weight_final / 100) * finalGrade;
            hasComponent = true;
          }
          report = hasComponent ? round2(sum) : null;
        }

        if (report !== null) reportValues.push(report);
        scores[subject.subject_id] = {
          formative_average: formative,
          summative_average: summative,
          final_grade: finalGrade,
          report_grade: report,
        };
      }

      return {
        student_id: Number(student.student_id),
        nis: student.nis || null,
        nisn: student.nisn || null,
        full_name: student.full_name,
        scores,
        total: reportValues.length
          ? round2(reportValues.reduce((sum, value) => sum + value, 0))
          : null,
        average: average(reportValues),
        graded_subjects: reportValues.length,
        rank: null,
      };
    });

    // Peringkat berdasarkan rata-rata nilai rapor (nilai sama = peringkat sama).
    const ranked = students
      .filter((item) => item.average !== null)
      .sort((a, b) => b.average - a.average);
    ranked.forEach((item, index) => {
      const previous = ranked[index - 1];
      item.rank =
        previous && previous.average === item.average ? previous.rank : index + 1;
    });

    const subjectSummary = subjects.map((subject) => {
      const values = students
        .map((item) => item.scores[subject.subject_id]?.report_grade)
        .filter((value) => value !== null && value !== undefined);
      return {
        ...subject,
        average: average(values),
        min: values.length ? Math.min(...values) : null,
        max: values.length ? Math.max(...values) : null,
        graded_students: values.length,
      };
    });

    return res.json({
      status: "success",
      data: {
        meta: {
          class_id: classId,
          class_name: classRow.name,
          grade_name: classRow.grade_name || null,
          homeroom_teacher: homeroomResult.rows[0]?.full_name || null,
          periode_id: periode.id,
          periode_name: periode.name,
          semester,
          total_students: students.length,
          total_subjects: subjects.length,
          class_average: average(
            students.map((item) => item.average).filter((v) => v !== null),
          ),
        },
        subjects: subjectSummary,
        students,
      },
    });
  }),
);

export default router;
