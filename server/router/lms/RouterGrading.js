import { Router } from "express";
import { withQuery, withTransaction } from "../../utils/wrapper.js";
import { authorize } from "../../middleware/authorize.js";
import { computeExamScoresForStudents } from "../../services/cbt/examScores.js";

const router = Router();

const normalizeScore = (value) => {
  const numberValue = Number(value);
  if (Number.isNaN(numberValue)) return 0;
  return Math.round(numberValue);
};

const normalizeScoreNullable = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const numberValue = Number(value);
  if (Number.isNaN(numberValue)) return null;
  return Math.round(numberValue);
};

const MONTHS_ID = [
  "januari",
  "februari",
  "maret",
  "april",
  "mei",
  "juni",
  "juli",
  "agustus",
  "september",
  "oktober",
  "november",
  "desember",
];

const MONTHS_EN = [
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

const getMonthNumber = (month) => {
  if (!month) return null;
  const normalized = String(month).trim();
  const yyyyMmMatch = normalized.match(/^(\d{4})-(\d{2})$/);
  if (yyyyMmMatch) {
    return Number(yyyyMmMatch[2]);
  }
  const numericMatch = normalized.match(/^(\d{1,2})$/);
  if (numericMatch) {
    return Number(numericMatch[1]);
  }
  const namePart = normalized.split(" ")[0]?.toLowerCase();
  const index = MONTHS_ID.indexOf(namePart);
  if (index >= 0) return index + 1;
  const englishIndex = MONTHS_EN.indexOf(namePart);
  if (englishIndex >= 0) return englishIndex + 1;
  return null;
};

const normalizeMonthLabel = (month) => {
  const monthNumber = getMonthNumber(month);
  if (!monthNumber) return String(month || "").trim();
  const base = MONTHS_ID[monthNumber - 1] || String(month || "").trim();
  return base.charAt(0).toUpperCase() + base.slice(1);
};

const getMonthAliases = (month) => {
  const monthNumber = getMonthNumber(month);
  if (!monthNumber) {
    const raw = String(month || "").trim().toLowerCase();
    return raw ? [raw] : [];
  }
  return Array.from(
    new Set([
      MONTHS_ID[monthNumber - 1],
      MONTHS_EN[monthNumber - 1],
      String(monthNumber),
      String(monthNumber).padStart(2, "0"),
    ]),
  ).filter(Boolean);
};

const isSameMonthValue = (storedMonth, targetMonth) => {
  const storedNum = getMonthNumber(storedMonth);
  const targetNum = getMonthNumber(targetMonth);
  if (storedNum != null && targetNum != null) {
    return Number(storedNum) === Number(targetNum);
  }
  return (
    String(storedMonth || "").trim().toLowerCase() ===
    String(targetMonth || "").trim().toLowerCase()
  );
};

const buildFormativeType = (month, chapterId, subchapterId) => {
  const monthNum = getMonthNumber(month);
  const monthPart = monthNum
    ? `M${String(monthNum).padStart(2, "0")}`
    : "M00";
  const chapterPart = `B${chapterId}`;
  const subPart = subchapterId ? `-S${subchapterId}` : "";
  return `${monthPart}-${chapterPart}${subPart}`;
};

const buildSummativeType = (month, chapterId, subchapterId) => {
  const monthNum = getMonthNumber(month);
  const monthPart = monthNum
    ? `M${String(monthNum).padStart(2, "0")}`
    : "M00";
  const normalizedChapterId =
    chapterId === null || chapterId === undefined || chapterId === ""
      ? 0
      : Number(chapterId) || 0;
  const chapterPart = `B${normalizedChapterId}`;
  const subPart = subchapterId ? `-S${subchapterId}` : "";
  return `${monthPart}-${chapterPart}${subPart}`;
};

const buildSummativeLegacyType = (month, chapterId) => {
  const monthNum = getMonthNumber(month);
  const monthPart = monthNum
    ? `M${String(monthNum).padStart(2, "0")}`
    : "M00";
  const normalizedChapterId =
    chapterId === null || chapterId === undefined || chapterId === ""
      ? 0
      : Number(chapterId) || 0;
  const chapterPart = `B${normalizedChapterId}`;
  return `${monthPart}-${chapterPart}`;
};

const normalizeOptionalChapterId = (chapterId) => {
  if (chapterId === null || chapterId === undefined || chapterId === "") {
    return null;
  }
  const numeric = Number(chapterId);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return numeric;
};

const deriveSemesterFromMonthValue = (month, fallbackSemester = null) => {
  const monthNumber = getMonthNumber(month);
  if (monthNumber != null) {
    return monthNumber >= 7 ? 1 : 2;
  }
  const normalizedFallback = Number(fallbackSemester);
  return [1, 2].includes(normalizedFallback) ? normalizedFallback : null;
};

const extractSubchapterFromType = (typeValue) => {
  const raw = String(typeValue || "");
  const match = raw.match(/-S(\d+)/);
  if (match) return Number(match[1]);
  // Legacy type: Mxx-B{chapter} (no subchapter suffix)
  const legacyMatch = raw.match(/^M\d{2}-B\d+$/);
  if (legacyMatch) return 1;
  return null;
};

const normalizeFinalScore = (scoreWritten, scoreSkill) => {
  const written =
    scoreWritten === null || scoreWritten === undefined
      ? null
      : Number(scoreWritten);
  const skill =
    scoreSkill === null || scoreSkill === undefined ? null : Number(scoreSkill);
  const values = [written, skill].filter(
    (value) => value !== null && !Number.isNaN(value),
  );
  if (!values.length) return null;
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  return Number(average.toFixed(2));
};

const formatScoreDateLabel = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
};

const buildScoreColumnTitle = ({
  examName,
  createdAt,
  month,
  chapterTitle,
  labelIndex,
}) => {
  if (examName) {
    return `Dari: ${examName}`;
  }
  const dateLabel = formatScoreDateLabel(createdAt);
  if (dateLabel) {
    return dateLabel;
  }
  const parts = [];
  if (month) parts.push(String(month));
  if (chapterTitle) parts.push(String(chapterTitle));
  parts.push(`Nilai ${labelIndex || 1}`);
  return parts.join(" · ");
};

const ensureActivePeriode = async (pool, homebaseId) => {
  const periodeResult = await pool.query(
    `SELECT id, name
     FROM a_periode
     WHERE homebase_id = $1 AND is_active = true
     ORDER BY id DESC
     LIMIT 1`,
    [homebaseId],
  );
  return periodeResult.rows[0] || null;
};

const resolveEffectiveTeacherId = async ({
  pool,
  role,
  userId,
  teacherId,
  subjectId,
  classId,
  homebaseId,
}) => {
  if (role === "teacher") return Number(userId) || null;

  const explicitTeacherId = Number(teacherId || 0) || null;
  if (explicitTeacherId) return explicitTeacherId;

  const params = [subjectId, classId];
  const conditions = ["subject_id = $1", "class_id = $2"];
  if (homebaseId) {
    params.push(homebaseId);
    conditions.push(
      `teacher_id IN (
         SELECT user_id
         FROM u_teachers
         WHERE homebase_id = $${params.length}
       )`,
    );
  }

  const assignmentResult = await pool.query(
    `SELECT DISTINCT teacher_id
     FROM at_subject
     WHERE ${conditions.join("\n       AND ")}
       AND teacher_id IS NOT NULL
     ORDER BY teacher_id ASC`,
    params,
  );

  if (assignmentResult.rowCount === 1) {
    return Number(assignmentResult.rows[0].teacher_id) || null;
  }

  return null;
};

const resolveReadableTeacherId = async (params) => {
  const { role, userId, teacherId } = params;
  if (role === "teacher") return Number(userId) || null;

  const explicitTeacherId = Number(teacherId || 0) || null;
  if (explicitTeacherId) return explicitTeacherId;

  return resolveEffectiveTeacherId(params);
};

const parseTypeSubchapterNumber = (typeValue) => {
  const raw = String(typeValue || "");
  const match = raw.match(/-S(\d+)/i);
  if (match) return Number(match[1]);
  if (/^M\d{2}-B\d+$/i.test(raw)) return 1;
  return null;
};

const getClassHomebaseId = async (pool, classId) => {
  if (!classId) return null;
  const result = await pool.query(
    `SELECT homebase_id
     FROM a_class
     WHERE id = $1
     LIMIT 1`,
    [classId],
  );
  return result.rows[0]?.homebase_id || null;
};

// ==========================================
// GET Grading Meta (Homebase  Active Periode)
// ==========================================
router.get(
  "/grading/meta",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { homebase_id } = req.user;

    if (!homebase_id) {
      return res.status(400).json({
        status: "error",
        message: "Homebase guru tidak ditemukan.",
      });
    }

    const homebaseResult = await pool.query(
      `SELECT id, name, level
       FROM a_homebase
       WHERE id = $1
       LIMIT 1`,
      [homebase_id],
    );

    const activePeriode = await ensureActivePeriode(pool, homebase_id);

    return res.json({
      status: "success",
      data: {
        homebase: homebaseResult.rows[0] || null,
        activePeriode,
      },
    });
  }),
);

// ==========================================
// GET Classes for Grading (Role-based)
// ==========================================
router.get(
  "/grading/classes",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id } = req.query;

    if (!subject_id) {
      return res.status(400).json({
        status: "error",
        message: "subject_id wajib diisi.",
      });
    }

    if (role === "teacher") {
      const result = await pool.query(
        `SELECT DISTINCT cl.id, cl.name, cl.grade_id
         FROM at_subject ats
         JOIN a_class cl ON ats.class_id = cl.id
         WHERE ats.teacher_id = $1
           AND ats.subject_id = $2
           AND cl.homebase_id = $3
         ORDER BY cl.name ASC`,
        [userId, subject_id, homebase_id],
      );
      return res.json({ status: "success", data: result.rows });
    }

    const result = await pool.query(
      `SELECT DISTINCT cl.id, cl.name, cl.grade_id
       FROM at_subject ats
       JOIN a_class cl ON ats.class_id = cl.id
       WHERE ats.subject_id = $1
         AND cl.homebase_id = $2
       ORDER BY cl.name ASC`,
      [subject_id, homebase_id],
    );
    return res.json({ status: "success", data: result.rows });
  }),
);

// ==========================================
// GET Students for Grading (Role-based)
// ==========================================
router.get(
  "/grading/students",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id } = req.query;

    if (!subject_id || !class_id) {
      return res.status(400).json({
        status: "error",
        message: "subject_id dan class_id wajib diisi.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(pool, homebase_id);
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const classResult = await pool.query(
      `SELECT id, name
       FROM a_class
       WHERE id = $1
       LIMIT 1`,
      [class_id],
    );

    const studentResult = await pool.query(
      `SELECT
         u.id AS student_id,
         u.full_name,
         u.gender,
         st.nis,
         st.nisn,
         c.id AS class_id,
         c.name AS class_name
       FROM u_class_enrollments e
       JOIN u_users u ON e.student_id = u.id
       JOIN u_students st ON e.student_id = st.user_id
       JOIN a_class c ON e.class_id = c.id
       WHERE e.class_id = $1
         AND e.periode_id = $2
       ORDER BY u.full_name ASC`,
      [class_id, activePeriode.id],
    );

    return res.json({
      status: "success",
      data: {
        meta: {
          class_id: parseInt(class_id, 10),
          class_name: classResult.rows[0]?.name || "-",
          periode_id: activePeriode.id,
          periode_name: activePeriode.name,
          total_students: studentResult.rows.length,
        },
        students: studentResult.rows,
      },
    });
  }),
);

// ==========================================
// GET Attitude Scores (Role-based)
// ==========================================
router.get(
  "/grading/attitude",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id, month, semester, teacher_id } = req.query;

    if (!subject_id || !class_id || !month || !semester) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, month, dan semester wajib diisi.",
      });
    }

    const semesterValue = deriveSemesterFromMonthValue(month, semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const effectiveTeacherId = await resolveReadableTeacherId({
      pool,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });

    const classHomebaseId = await getClassHomebaseId(pool, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const targetMonthAliases = getMonthAliases(month);

    const attitudeTeacherJoin =
      effectiveTeacherId != null ? "\n        AND a.teacher_id = $5" : "";
    const studentResult = await pool.query(
      `SELECT
         u.id AS student_id,
         u.full_name,
         st.nis,
         a.month,
         a.semester,
         a.kinerja,
         a.kedisiplinan,
         a.keaktifan,
         a.percaya_diri,
         a.teacher_note,
         a.average_score
       FROM u_class_enrollments e
       JOIN u_users u ON e.student_id = u.id
       JOIN u_students st ON e.student_id = st.user_id
       LEFT JOIN lms.l_score_attitude a
         ON a.student_id = e.student_id
        AND a.subject_id = $1
        AND a.periode_id = $3
        AND a.semester = $4
        AND a.class_id = $2
        ${attitudeTeacherJoin}
       WHERE e.class_id = $2
         AND e.periode_id = $3
       ORDER BY u.full_name ASC, a.id DESC`,
      effectiveTeacherId != null
        ? [
            subject_id,
            class_id,
            activePeriode.id,
            semesterValue,
            effectiveTeacherId,
          ]
        : [subject_id, class_id, activePeriode.id, semesterValue],
    );

    const studentsMap = new Map();
    for (const row of studentResult.rows) {
      const studentId = String(row.student_id);
      if (!studentsMap.has(studentId)) {
        studentsMap.set(studentId, {
          student_id: row.student_id,
          full_name: row.full_name,
          nis: row.nis,
          month: null,
          semester: semesterValue,
          kinerja: 0,
          kedisiplinan: 0,
          keaktifan: 0,
          percaya_diri: 0,
          teacher_note: "",
          average_score: 0,
          has_record: false,
          _matched: false,
        });
      }
      const entry = studentsMap.get(studentId);
      if (!row.month || entry._matched) continue;
      if (targetMonthAliases.length && !isSameMonthValue(row.month, month)) {
        continue;
      }
      entry.month = row.month;
      entry.kinerja = row.kinerja ?? 0;
      entry.kedisiplinan = row.kedisiplinan ?? 0;
      entry.keaktifan = row.keaktifan ?? 0;
      entry.percaya_diri = row.percaya_diri ?? 0;
      entry.teacher_note = row.teacher_note || "";
      entry.average_score = row.average_score ?? 0;
      entry.has_record = true;
      entry._matched = true;
    }

    const students = Array.from(studentsMap.values()).map((item) => {
      const { _matched, ...rest } = item;
      return rest;
    });

    return res.json({
      status: "success",
      data: {
        periode_id: activePeriode.id,
        periode_name: activePeriode.name,
        month,
        semester: semesterValue,
        students,
      },
    });
  }),
);

// ==========================================
// GET Formative Scores (Role-based)
// ==========================================
router.get(
  "/grading/formative",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      subject_id,
      class_id,
      month,
      semester,
      chapter_id,
      teacher_id,
    } = req.query;

    if (!subject_id || !class_id) {
      return res.status(400).json({
        status: "error",
        message: "subject_id dan class_id wajib diisi.",
      });
    }

    const semesterValue = deriveSemesterFromMonthValue(month, semester);

    const effectiveTeacherId = await resolveReadableTeacherId({
      pool,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });

    const classHomebaseId = await getClassHomebaseId(pool, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const joinConditions = [
      "f.student_id = e.student_id",
      "f.subject_id = $1",
      "f.periode_id = $3",
      "f.class_id = $2",
    ];
    const joinParams = [
      subject_id,
      class_id,
      activePeriode.id,
    ];
    let paramIndex = 4;
    if (!month && semesterValue) {
      joinConditions.push(`f.semester = $${paramIndex}`);
      joinParams.push(semesterValue);
      paramIndex += 1;
    }
    if (effectiveTeacherId != null) {
      joinConditions.push(`f.teacher_id = $${paramIndex}`);
      joinParams.push(effectiveTeacherId);
      paramIndex += 1;
    }
    if (chapter_id) {
      joinConditions.push(`f.chapter_id = $${paramIndex}`);
      joinParams.push(chapter_id);
    }

    const studentResult = await pool.query(
      `SELECT
         u.id AS student_id,
         u.full_name,
         st.nis,
         f.id AS score_id,
         f.month,
         f.chapter_id,
         f.type,
         f.score,
         f.exam_id,
         f.created_at,
         ch.title AS chapter_title,
         ex.name AS exam_name
       FROM u_class_enrollments e
       JOIN u_users u ON e.student_id = u.id
       JOIN u_students st ON e.student_id = st.user_id
       LEFT JOIN lms.l_score_formative f
         ON ${joinConditions.join("\n        AND ")}
       LEFT JOIN lms.l_chapter ch ON ch.id = f.chapter_id
       LEFT JOIN cbt.c_exam ex ON ex.id = f.exam_id
       WHERE e.class_id = $2
         AND e.periode_id = $3
       ORDER BY u.full_name ASC, f.chapter_id ASC, f.type ASC, f.id ASC`,
      joinParams,
    );

    const studentsMap = new Map();
    const slotRegistry = new Map();
    for (const row of studentResult.rows) {
      const studentId = String(row.student_id);
      if (!studentsMap.has(studentId)) {
        studentsMap.set(studentId, {
          student_id: row.student_id,
          full_name: row.full_name,
          nis: row.nis,
          score: null,
          scores: [],
          _typeSet: new Set(),
        });
      }
      const entry = studentsMap.get(studentId);
      if (!row.type) continue;
      if (month && !isSameMonthValue(row.month, month)) continue;
      const slotKey =
        row.type && String(row.type).trim().length
          ? String(row.type).trim()
          : `c${row.chapter_id || 0}-f${row.score_id || 0}`;
      const parsedSubchapter = parseTypeSubchapterNumber(row.type);
      const subchapterId = parsedSubchapter ?? null;
      const chapterTitle = row.chapter_title || `Bab ${row.chapter_id || "-"}`;
      if (entry._typeSet.has(slotKey)) continue;
      entry._typeSet.add(slotKey);
      if (!slotRegistry.has(slotKey)) {
        slotRegistry.set(slotKey, {
          slot_key: slotKey,
          chapter_id: row.chapter_id ?? null,
          chapter_title: chapterTitle,
          type: row.type || null,
          subchapter_id: subchapterId,
          subchapter_number: parsedSubchapter,
          month: row.month || null,
          exam_id: row.exam_id ? Number(row.exam_id) : null,
          exam_name: row.exam_name || null,
          created_at: row.created_at || null,
        });
      } else {
        const existing = slotRegistry.get(slotKey);
        if (!existing.exam_id && row.exam_id) {
          existing.exam_id = Number(row.exam_id);
          existing.exam_name = row.exam_name || null;
        }
        if (!existing.created_at && row.created_at) {
          existing.created_at = row.created_at;
        }
      }
      entry.scores.push({
        id: row.score_id ?? null,
        slot_key: slotKey,
        type: row.type,
        month: row.month,
        chapter_id: row.chapter_id,
        chapter_title: chapterTitle,
        subchapter_id: subchapterId,
        score: row.score ?? 0,
        exam_id: row.exam_id ? Number(row.exam_id) : null,
        exam_name: row.exam_name || null,
        created_at: row.created_at || null,
      });
      if (month && chapter_id && entry.score == null) {
        entry.score = row.score ?? 0;
      }
    }

    const students = Array.from(studentsMap.values()).map((item) => {
      const { _typeSet, ...rest } = item;
      return rest;
    });
    const slots = Array.from(slotRegistry.values())
      .sort((a, b) => {
        const chapterA = Number(a.chapter_id || 0);
        const chapterB = Number(b.chapter_id || 0);
        if (chapterA !== chapterB) return chapterA - chapterB;

        const subA =
          a.subchapter_number === null || a.subchapter_number === undefined
            ? Number.MAX_SAFE_INTEGER
            : Number(a.subchapter_number);
        const subB =
          b.subchapter_number === null || b.subchapter_number === undefined
            ? Number.MAX_SAFE_INTEGER
            : Number(b.subchapter_number);
        if (subA !== subB) return subA - subB;

        return String(a.slot_key).localeCompare(String(b.slot_key));
      })
      .map((slot, index) => {
        const labelIndex = index + 1;
        return {
          ...slot,
          label_index: labelIndex,
          title: buildScoreColumnTitle({
            examName: slot.exam_name,
            createdAt: slot.created_at,
            month: slot.month,
            chapterTitle: slot.chapter_title,
            labelIndex,
          }),
        };
      });

    return res.json({
      status: "success",
      data: {
        periode_id: activePeriode.id,
        periode_name: activePeriode.name,
        month: month || null,
        semester: semesterValue,
        chapter_id: chapter_id ? Number(chapter_id) : null,
        slots,
        students,
      },
    });
  }),
);

// ==========================================
// GET Summative Scores (Role-based)
// ==========================================
router.get(
  "/grading/summative",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      subject_id,
      class_id,
      month,
      semester,
      chapter_id,
      teacher_id,
    } = req.query;

    if (!subject_id || !class_id) {
      return res.status(400).json({
        status: "error",
        message: "subject_id dan class_id wajib diisi.",
      });
    }

    const semesterValue = deriveSemesterFromMonthValue(month, semester);

    const effectiveTeacherId = await resolveReadableTeacherId({
      pool,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });

    const classHomebaseId = await getClassHomebaseId(pool, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const joinConditions = [
      "s.student_id = e.student_id",
      "s.subject_id = $1",
      "s.periode_id = $3",
      "s.class_id = $2",
    ];
    const joinParams = [
      subject_id,
      class_id,
      activePeriode.id,
    ];
    let paramIndex = 4;
    if (!month && semesterValue) {
      joinConditions.push(`s.semester = $${paramIndex}`);
      joinParams.push(semesterValue);
      paramIndex += 1;
    }
    if (effectiveTeacherId != null) {
      joinConditions.push(`s.teacher_id = $${paramIndex}`);
      joinParams.push(effectiveTeacherId);
      paramIndex += 1;
    }
    if (chapter_id) {
      joinConditions.push(`s.chapter_id = $${paramIndex}`);
      joinParams.push(chapter_id);
      paramIndex += 1;
    } else if (month) {
      // Mode tanpa bab (UTS/sync umum): hanya nilai chapter_id NULL
      joinConditions.push("s.chapter_id IS NULL");
    }

    const studentResult = await pool.query(
      `SELECT
         u.id AS student_id,
         u.full_name,
         st.nis,
         s.id AS score_id,
         s.month,
         s.chapter_id,
         s.type,
         s.score_written,
         s.score_skill,
         s.final_score,
         s.exam_id,
         s.created_at,
         ch.title AS chapter_title,
         ex.name AS exam_name
       FROM u_class_enrollments e
       JOIN u_users u ON e.student_id = u.id
       JOIN u_students st ON e.student_id = st.user_id
       LEFT JOIN lms.l_score_summative s
         ON ${joinConditions.join("\n        AND ")}
       LEFT JOIN lms.l_chapter ch ON ch.id = s.chapter_id
       LEFT JOIN cbt.c_exam ex ON ex.id = s.exam_id
       WHERE e.class_id = $2
         AND e.periode_id = $3
       ORDER BY u.full_name ASC, s.id DESC`,
      joinParams,
    );

    const studentsMap = new Map();
    const slotRegistry = new Map();
    for (const row of studentResult.rows) {
      const studentId = String(row.student_id);
      if (!studentsMap.has(studentId)) {
        studentsMap.set(studentId, {
          student_id: row.student_id,
          full_name: row.full_name,
          nis: row.nis,
          score: null,
          scores: [],
          _typeSet: new Set(),
        });
      }
      const entry = studentsMap.get(studentId);
      if (!row.type) continue;
      if (month && !isSameMonthValue(row.month, month)) continue;
      const slotKey =
        row.type && String(row.type).trim().length
          ? String(row.type).trim()
          : `c${row.chapter_id || 0}-s${row.score_id || 0}`;
      const parsedSubchapter = extractSubchapterFromType(row.type);
      const subchapterId = parsedSubchapter ?? 1;
      if (entry._typeSet.has(slotKey)) continue;
      entry._typeSet.add(slotKey);
      const chapterTitle =
        row.chapter_id == null
          ? "Tanpa bab"
          : row.chapter_title || `Bab ${row.chapter_id || "-"}`;
      if (!slotRegistry.has(slotKey)) {
        slotRegistry.set(slotKey, {
          slot_key: slotKey,
          chapter_id: row.chapter_id ?? null,
          chapter_title: chapterTitle,
          type: row.type || null,
          subchapter_id: subchapterId,
          subchapter_number: parsedSubchapter,
          month: row.month || null,
          exam_id: row.exam_id ? Number(row.exam_id) : null,
          exam_name: row.exam_name || null,
          created_at: row.created_at || null,
        });
      } else {
        const existing = slotRegistry.get(slotKey);
        if (!existing.exam_id && row.exam_id) {
          existing.exam_id = Number(row.exam_id);
          existing.exam_name = row.exam_name || null;
        }
        if (!existing.created_at && row.created_at) {
          existing.created_at = row.created_at;
        }
      }
      entry.scores.push({
        type: row.type,
        slot_key: slotKey,
        month: row.month,
        chapter_id: row.chapter_id,
        chapter_title: chapterTitle,
        subchapter_id: subchapterId,
        score_written:
          row.score_written === null || row.score_written === undefined
            ? null
            : Number(row.score_written),
        score_skill:
          row.score_skill === null || row.score_skill === undefined
            ? null
            : Number(row.score_skill),
        final_score:
          row.final_score === null || row.final_score === undefined
            ? null
            : Number(row.final_score),
        exam_id: row.exam_id ? Number(row.exam_id) : null,
        exam_name: row.exam_name || null,
        created_at: row.created_at || null,
      });
      if (month && chapter_id) {
        const values = entry.scores
          .map((item) => Number(item.final_score))
          .filter((value) => !Number.isNaN(value));
        if (values.length) {
          entry.score = values.reduce((sum, value) => sum + value, 0) / values.length;
        }
      }
    }

    const students = Array.from(studentsMap.values()).map((item) => {
      const { _typeSet, ...rest } = item;
      return rest;
    });
    const slots = Array.from(slotRegistry.values())
      .sort((a, b) => {
        const monthA = String(a.month || "");
        const monthB = String(b.month || "");
        if (monthA !== monthB) return monthA.localeCompare(monthB);
        const chapterA = Number(a.chapter_id || 0);
        const chapterB = Number(b.chapter_id || 0);
        if (chapterA !== chapterB) return chapterA - chapterB;
        const subA =
          a.subchapter_number === null || a.subchapter_number === undefined
            ? Number.MAX_SAFE_INTEGER
            : Number(a.subchapter_number);
        const subB =
          b.subchapter_number === null || b.subchapter_number === undefined
            ? Number.MAX_SAFE_INTEGER
            : Number(b.subchapter_number);
        if (subA !== subB) return subA - subB;
        return String(a.slot_key).localeCompare(String(b.slot_key));
      })
      .map((slot, index) => {
        const labelIndex = index + 1;
        return {
          ...slot,
          label_index: labelIndex,
          title: buildScoreColumnTitle({
            examName: slot.exam_name,
            createdAt: slot.created_at,
            month: slot.month,
            chapterTitle: slot.chapter_title,
            labelIndex,
          }),
        };
      });

    return res.json({
      status: "success",
      data: {
        periode_id: activePeriode.id,
        periode_name: activePeriode.name,
        month: month || null,
        semester: semesterValue,
        chapter_id: chapter_id ? Number(chapter_id) : null,
        slots,
        students,
      },
    });
  }),
);

// ==========================================
// SUBMIT Attitude Scores (Role-based)
// ==========================================
router.post(
  "/grading/attitude/submit",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id, month, semester, teacher_id, items } =
      req.body;

    if (!subject_id || !class_id || !month || !semester) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, month, dan semester wajib diisi.",
      });
    }

    const semesterValue = deriveSemesterFromMonthValue(month, semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Data sikap siswa belum ada.",
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const classHomebaseId = await getClassHomebaseId(client, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await client.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await client.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      client,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const normalizedMonth = normalizeMonthLabel(month);
    const monthAliases = getMonthAliases(month);

    const studentIds = items.map((item) => item.student_id).filter(Boolean);
    if (studentIds.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "student_id wajib diisi.",
      });
    }

    await client.query(
      `DELETE FROM lms.l_score_attitude
       WHERE subject_id = $1
         AND periode_id = $2
         AND LOWER(TRIM(month)) = ANY($3::text[])
         AND semester = $4
         AND class_id = $5
         AND teacher_id = $6
         AND student_id = ANY($7::int[])`,
      [
        subject_id,
        activePeriode.id,
        monthAliases,
        semesterValue,
        class_id,
        effectiveTeacherId,
        studentIds,
      ],
    );

    const isBlankAttitude = (item) =>
      ["kinerja", "kedisiplinan", "keaktifan", "percaya_diri"].every(
        (key) => normalizeScoreNullable(item[key]) == null,
      ) && !String(item.teacher_note || "").trim();

    for (const item of items) {
      // Baris yang dikosongkan guru cukup dihapus, jangan disimpan sebagai 0.
      if (!item.student_id || isBlankAttitude(item)) continue;
      const aspects = ["kinerja", "kedisiplinan", "keaktifan", "percaya_diri"];
      if (
        aspects.some((key) => {
          const value = normalizeScoreNullable(item[key]);
          return value != null && (value < 0 || value > 100);
        })
      ) {
        throw Object.assign(new Error("Nilai sikap harus 0 sampai 100."), {
          statusCode: 400,
        });
      }
      await client.query(
        `INSERT INTO lms.l_score_attitude (
           student_id,
           class_id,
           subject_id,
           teacher_id,
           periode_id,
           semester,
           month,
           kinerja,
           kedisiplinan,
           keaktifan,
           percaya_diri,
           teacher_note
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          item.student_id,
          class_id,
          subject_id,
          effectiveTeacherId,
          activePeriode.id,
          semesterValue,
          normalizedMonth,
          normalizeScore(item.kinerja),
          normalizeScore(item.kedisiplinan),
          normalizeScore(item.keaktifan),
          normalizeScore(item.percaya_diri),
          item.teacher_note || null,
        ],
      );
    }

    return res.json({
      status: "success",
      message: "Nilai sikap berhasil disimpan.",
    });
  }),
);

// ==========================================
// SUBMIT Formative Scores (Role-based)
// ==========================================
router.post(
  "/grading/formative/submit",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      subject_id,
      class_id,
      month,
      semester,
      chapter_id,
      subchapter_id,
      teacher_id,
      recorded_at,
      items,
    } = req.body;

    if (!subject_id || !class_id || !month || !semester || !chapter_id) {
      return res.status(400).json({
        status: "error",
        message:
          "subject_id, class_id, month, semester, dan chapter_id wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Data formatif siswa belum ada.",
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const classHomebaseId = await getClassHomebaseId(client, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await client.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await client.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      client,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const normalizedMonth = normalizeMonthLabel(month);
    const recordedAtValue = recorded_at ? new Date(recorded_at) : null;
    const createdAt =
      recordedAtValue instanceof Date && !Number.isNaN(recordedAtValue.getTime())
        ? recordedAtValue
        : new Date();

    const normalizedItemsMap = new Map();
    for (const item of items) {
      const studentId = Number(item.student_id || 0);
      if (!studentId) continue;
      const itemSubchapterId =
        item.subchapter_id ?? subchapter_id ?? null;
      if (!itemSubchapterId) {
        return res.status(400).json({
          status: "error",
          message: "subchapter_id wajib diisi.",
        });
      }
      const subchapterValue = Number(itemSubchapterId);
      if (!subchapterValue) {
        return res.status(400).json({
          status: "error",
          message: "subchapter_id tidak valid.",
        });
      }
      const key = `${studentId}:${subchapterValue}`;
      const normalizedScore = normalizeScoreNullable(item.score);
      normalizedItemsMap.set(key, {
        student_id: studentId,
        subchapter_id: subchapterValue,
        score: normalizedScore,
      });
    }

    const normalizedItems = Array.from(normalizedItemsMap.values());
    const studentIds = normalizedItems.map((item) => item.student_id);
    if (studentIds.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "student_id wajib diisi.",
      });
    }

    const typeKeys = Array.from(
      new Set(
        normalizedItems.map((item) =>
          buildFormativeType(month, chapter_id, item.subchapter_id),
        ),
      ),
    );

    await client.query(
      `DELETE FROM lms.l_score_formative
       WHERE subject_id = $1
         AND periode_id = $2
         AND class_id = $3
         AND chapter_id = $4
         AND teacher_id = $5
         AND type = ANY($6::text[])
         AND student_id = ANY($7::int[])`,
      [
        subject_id,
        activePeriode.id,
        class_id,
        chapter_id,
        effectiveTeacherId,
        typeKeys,
        studentIds,
      ],
    );

    for (const item of normalizedItems) {
      if (item.score == null) {
        continue;
      }
      const typeKey = buildFormativeType(
        month,
        chapter_id,
        item.subchapter_id,
      );
      await client.query(
        `INSERT INTO lms.l_score_formative (
           periode_id,
           semester,
           month,
           class_id,
           student_id,
           teacher_id,
           subject_id,
           chapter_id,
           type,
           score,
           created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
        [
          activePeriode.id,
          semesterValue,
          normalizedMonth,
          class_id,
          item.student_id,
          effectiveTeacherId,
          subject_id,
          chapter_id,
          typeKey,
          normalizeScore(item.score),
          createdAt,
        ],
      );
    }

    return res.json({
      status: "success",
      message: "Nilai formatif berhasil disimpan.",
    });
  }),
);

// ==========================================
// DELETE Formatif Column (bulk by type)
// ==========================================
router.delete(
  "/grading/formative/column",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id, type, teacher_id } = req.body || {};
    const typeKey = String(type || "").trim();

    if (!subject_id || !class_id || !typeKey) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, dan type wajib diisi.",
      });
    }

    const access = await assertGradingClassAccess({
      pool: client,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      client,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const deleteResult = await client.query(
      `DELETE FROM lms.l_score_formative
       WHERE subject_id = $1
         AND class_id = $2
         AND periode_id = $3
         AND teacher_id = $4
         AND type = $5`,
      [
        subject_id,
        class_id,
        activePeriode.id,
        effectiveTeacherId,
        typeKey,
      ],
    );

    return res.json({
      status: "success",
      message: "Kolom formatif berhasil dihapus.",
      data: {
        type: typeKey,
        deleted_count: deleteResult.rowCount || 0,
      },
    });
  }),
);

// ==========================================
// SUBMIT Summative Scores (Role-based)
// ==========================================
router.post(
  "/grading/summative/submit",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      subject_id,
      class_id,
      month,
      semester,
      chapter_id,
      subchapter_id,
      teacher_id,
      recorded_at,
      items,
    } = req.body;

    if (!subject_id || !class_id || !month || !semester) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, month, dan semester wajib diisi.",
      });
    }

    const effectiveChapterId = normalizeOptionalChapterId(chapter_id);

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Data sumatif siswa belum ada.",
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const classHomebaseId = await getClassHomebaseId(client, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await client.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await client.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      client,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const normalizedMonth = normalizeMonthLabel(month);
    const recordedAtValue = recorded_at ? new Date(recorded_at) : null;
    const createdAt =
      recordedAtValue instanceof Date && !Number.isNaN(recordedAtValue.getTime())
        ? recordedAtValue
        : new Date();

    const normalizedItemsMap = new Map();
    for (const item of items) {
      const studentId = Number(item.student_id || 0);
      if (!studentId) continue;
      const itemSubchapterId = item.subchapter_id ?? subchapter_id ?? null;
      if (!itemSubchapterId) {
        return res.status(400).json({
          status: "error",
          message: "subchapter_id wajib diisi.",
        });
      }
      const subchapterValue = Number(itemSubchapterId);
      if (!subchapterValue) {
        return res.status(400).json({
          status: "error",
          message: "subchapter_id tidak valid.",
        });
      }
      const key = `${studentId}:${subchapterValue}`;
      const scoreWritten = normalizeScoreNullable(item.score_written);
      const scoreSkill = normalizeScoreNullable(item.score_skill);
      const finalScore = normalizeFinalScore(scoreWritten, scoreSkill);
      normalizedItemsMap.set(key, {
        student_id: studentId,
        subchapter_id: subchapterValue,
        score_written: scoreWritten,
        score_skill: scoreSkill,
        final_score: finalScore,
      });
    }

    const normalizedItems = Array.from(normalizedItemsMap.values());
    const studentIds = normalizedItems.map((item) => item.student_id);
    if (studentIds.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "student_id wajib diisi.",
      });
    }

    const typeKeys = Array.from(
      new Set(
        normalizedItems.flatMap((item) => {
          const nextTypes = [
            buildSummativeType(month, effectiveChapterId, item.subchapter_id),
          ];
          if (Number(item.subchapter_id) === 1) {
            // Backward compatibility for old rows saved without -S suffix.
            nextTypes.push(buildSummativeLegacyType(month, effectiveChapterId));
          }
          return nextTypes;
        }),
      ),
    );

    await client.query(
      `DELETE FROM lms.l_score_summative
       WHERE subject_id = $1
         AND periode_id = $2
         AND class_id = $3
         AND teacher_id = $4
         AND type = ANY($5::text[])
         AND student_id = ANY($6::int[])
         AND (
           ($7::int IS NULL AND chapter_id IS NULL)
           OR chapter_id = $7
         )`,
      [
        subject_id,
        activePeriode.id,
        class_id,
        effectiveTeacherId,
        typeKeys,
        studentIds,
        effectiveChapterId,
      ],
    );

    for (const item of normalizedItems) {
      if (item.score_written == null && item.score_skill == null) {
        continue;
      }
      const typeKey = buildSummativeType(
        month,
        effectiveChapterId,
        item.subchapter_id,
      );
      await client.query(
        `INSERT INTO lms.l_score_summative (
           periode_id,
           semester,
           month,
           class_id,
           student_id,
           teacher_id,
           subject_id,
           chapter_id,
           type,
           score_written,
           score_skill,
           final_score,
           created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
        [
          activePeriode.id,
          semesterValue,
          normalizedMonth,
          class_id,
          item.student_id,
          effectiveTeacherId,
          subject_id,
          effectiveChapterId,
          typeKey,
          item.score_written,
          item.score_skill,
          item.final_score,
          createdAt,
        ],
      );
    }

    return res.json({
      status: "success",
      message: "Nilai sumatif berhasil disimpan.",
    });
  }),
);

// ==========================================
// DELETE Sumatif Column (bulk by type)
// ==========================================
router.delete(
  "/grading/summative/column",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id, type, teacher_id } = req.body || {};
    const typeKey = String(type || "").trim();

    if (!subject_id || !class_id || !typeKey) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, dan type wajib diisi.",
      });
    }

    const access = await assertGradingClassAccess({
      pool: client,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      client,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const deleteResult = await client.query(
      `DELETE FROM lms.l_score_summative
       WHERE subject_id = $1
         AND class_id = $2
         AND periode_id = $3
         AND teacher_id = $4
         AND type = $5`,
      [
        subject_id,
        class_id,
        activePeriode.id,
        effectiveTeacherId,
        typeKey,
      ],
    );

    return res.json({
      status: "success",
      message: "Kolom sumatif berhasil dihapus.",
      data: {
        type: typeKey,
        deleted_count: deleteResult.rowCount || 0,
      },
    });
  }),
);

// ==========================================
// GET Final Exam Scores (Role-based)
// ==========================================
router.get(
  "/grading/final",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id, semester, teacher_id } = req.query;

    if (!subject_id || !class_id || !semester) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, dan semester wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const effectiveTeacherId = await resolveReadableTeacherId({
      pool,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });

    const classHomebaseId = await getClassHomebaseId(pool, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await pool.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const finalTeacherJoin =
      effectiveTeacherId != null ? "\n        AND f.teacher_id = $5" : "";
    const studentResult = await pool.query(
      `SELECT
         u.id AS student_id,
         u.full_name,
         st.nis,
         f.id AS score_id,
         f.final_grade
       FROM u_class_enrollments e
       JOIN u_users u ON e.student_id = u.id
       JOIN u_students st ON e.student_id = st.user_id
       LEFT JOIN lms.l_score_final f
         ON f.student_id = e.student_id
        AND f.subject_id = $1
        AND f.class_id = $2
        AND f.periode_id = $3
        AND f.semester = $4
        ${finalTeacherJoin}
       WHERE e.class_id = $2
         AND e.periode_id = $3
       ORDER BY u.full_name ASC, f.id DESC`,
      effectiveTeacherId != null
        ? [subject_id, class_id, activePeriode.id, semesterValue, effectiveTeacherId]
        : [subject_id, class_id, activePeriode.id, semesterValue],
    );

    const studentMap = new Map();
    for (const row of studentResult.rows) {
      const studentId = String(row.student_id);
      if (studentMap.has(studentId)) continue;
      studentMap.set(studentId, {
        student_id: row.student_id,
        full_name: row.full_name,
        nis: row.nis,
        final_grade:
          row.final_grade === null || row.final_grade === undefined
            ? null
            : Number(row.final_grade),
      });
    }

    return res.json({
      status: "success",
      data: {
        periode_id: activePeriode.id,
        periode_name: activePeriode.name,
        semester: semesterValue,
        students: Array.from(studentMap.values()),
      },
    });
  }),
);

// ==========================================
// SUBMIT Final Exam Scores (Role-based)
// ==========================================
router.post(
  "/grading/final/submit",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id, semester, teacher_id, items } = req.body;

    if (!subject_id || !class_id || !semester) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, dan semester wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Data ujian akhir siswa belum ada.",
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const classHomebaseId = await getClassHomebaseId(client, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await client.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await client.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      client,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const normalizedItemsMap = new Map();
    for (const item of items) {
      const studentId = Number(item.student_id || 0);
      if (!studentId) continue;
      normalizedItemsMap.set(studentId, {
        student_id: studentId,
        final_grade: normalizeScoreNullable(item.final_grade),
      });
    }

    const normalizedItems = Array.from(normalizedItemsMap.values());
    const studentIds = normalizedItems.map((item) => item.student_id);
    if (!studentIds.length) {
      return res.status(400).json({
        status: "error",
        message: "student_id wajib diisi.",
      });
    }

    await client.query(
      `DELETE FROM lms.l_score_final
       WHERE subject_id = $1
         AND periode_id = $2
         AND semester = $3
         AND class_id = $4
         AND teacher_id = $5
         AND student_id = ANY($6::int[])`,
      [
        subject_id,
        activePeriode.id,
        semesterValue,
        class_id,
        effectiveTeacherId,
        studentIds,
      ],
    );

    for (const item of normalizedItems) {
      if (item.final_grade == null) continue;
      await client.query(
        `INSERT INTO lms.l_score_final (
           periode_id,
           semester,
           class_id,
           student_id,
           teacher_id,
           subject_id,
           final_grade
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          activePeriode.id,
          semesterValue,
          class_id,
          item.student_id,
          effectiveTeacherId,
          subject_id,
          normalizeScore(item.final_grade),
        ],
      );
    }

    return res.json({
      status: "success",
      message: "Nilai ujian akhir berhasil disimpan.",
    });
  }),
);

// ==========================================
// DELETE Final Exam Scores (Role-based)
// ==========================================
router.delete(
  "/grading/final",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id, semester, teacher_id } = req.body || {};

    if (!subject_id || !class_id || !semester) {
      return res.status(400).json({
        status: "error",
        message: "subject_id, class_id, dan semester wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const classHomebaseId = await getClassHomebaseId(client, class_id);
    if (!classHomebaseId) {
      return res.status(404).json({
        status: "error",
        message: "Kelas tidak ditemukan.",
      });
    }
    if (homebase_id && Number(classHomebaseId) !== Number(homebase_id)) {
      return res.status(403).json({
        status: "error",
        message: "Kelas tidak berada di homebase yang sama.",
      });
    }

    if (role === "teacher") {
      const accessCheck = await client.query(
        `SELECT 1
         FROM at_subject
         WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
         LIMIT 1`,
        [userId, subject_id, class_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    } else {
      const accessCheck = await client.query(
        `SELECT 1
         FROM a_subject s
         JOIN a_class c ON c.id = $2
         WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
         LIMIT 1`,
        [subject_id, class_id, homebase_id],
      );
      if (accessCheck.rowCount === 0) {
        return res.status(403).json({ status: "error", message: "Forbidden" });
      }
    }

    const activePeriode = await ensureActivePeriode(
      client,
      classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const deleteResult = await client.query(
      `DELETE FROM lms.l_score_final
       WHERE subject_id = $1
         AND periode_id = $2
         AND semester = $3
         AND class_id = $4
         AND teacher_id = $5`,
      [subject_id, activePeriode.id, semesterValue, class_id, effectiveTeacherId],
    );

    return res.json({
      status: "success",
      message: "Nilai ujian akhir berhasil dihapus.",
      data: {
        deleted_count: deleteResult.rowCount || 0,
      },
    });
  }),
);

const assertGradingClassAccess = async ({
  pool,
  role,
  userId,
  homebaseId,
  subjectId,
  classId,
}) => {
  const classHomebaseId = await getClassHomebaseId(pool, classId);
  if (!classHomebaseId) {
    return {
      ok: false,
      status: 404,
      message: "Kelas tidak ditemukan.",
    };
  }
  if (homebaseId && Number(classHomebaseId) !== Number(homebaseId)) {
    return {
      ok: false,
      status: 403,
      message: "Kelas tidak berada di homebase yang sama.",
    };
  }

  if (role === "teacher") {
    const accessCheck = await pool.query(
      `SELECT 1
       FROM at_subject
       WHERE teacher_id = $1 AND subject_id = $2 AND class_id = $3
       LIMIT 1`,
      [userId, subjectId, classId],
    );
    if (accessCheck.rowCount === 0) {
      return { ok: false, status: 403, message: "Forbidden" };
    }
  } else {
    const accessCheck = await pool.query(
      `SELECT 1
       FROM a_subject s
       JOIN a_class c ON c.id = $2
       WHERE s.id = $1 AND s.homebase_id = $3 AND c.homebase_id = $3
       LIMIT 1`,
      [subjectId, classId, homebaseId],
    );
    if (accessCheck.rowCount === 0) {
      return { ok: false, status: 403, message: "Forbidden" };
    }
  }

  return { ok: true, classHomebaseId };
};

const resolveNextFormativeSubchapterId = async ({
  pool,
  subjectId,
  classId,
  chapterId,
  teacherId,
  periodeId,
  month,
}) => {
  const result = await pool.query(
    `SELECT type, month
     FROM lms.l_score_formative
     WHERE subject_id = $1
       AND class_id = $2
       AND chapter_id = $3
       AND teacher_id = $4
       AND periode_id = $5`,
    [subjectId, classId, chapterId, teacherId, periodeId],
  );

  let maxSubId = 0;
  for (const row of result.rows) {
    if (month && !isSameMonthValue(row.month, month)) continue;
    const subId = parseTypeSubchapterNumber(row.type);
    if (subId != null && subId > maxSubId) maxSubId = subId;
  }

  return maxSubId + 1;
};

const resolveNextSummativeSubchapterId = async ({
  pool,
  subjectId,
  classId,
  chapterId,
  teacherId,
  periodeId,
  month,
}) => {
  const normalizedChapterId = normalizeOptionalChapterId(chapterId);
  const result =
    normalizedChapterId == null
      ? await pool.query(
          `SELECT type, month
           FROM lms.l_score_summative
           WHERE subject_id = $1
             AND class_id = $2
             AND chapter_id IS NULL
             AND teacher_id = $3
             AND periode_id = $4`,
          [subjectId, classId, teacherId, periodeId],
        )
      : await pool.query(
          `SELECT type, month
           FROM lms.l_score_summative
           WHERE subject_id = $1
             AND class_id = $2
             AND chapter_id = $3
             AND teacher_id = $4
             AND periode_id = $5`,
          [subjectId, classId, normalizedChapterId, teacherId, periodeId],
        );

  let maxSubId = 0;
  for (const row of result.rows) {
    if (month && !isSameMonthValue(row.month, month)) continue;
    const subId = parseTypeSubchapterNumber(row.type);
    if (subId != null && subId > maxSubId) maxSubId = subId;
  }

  return maxSubId + 1;
};

const loadExamScoresForClass = async ({ pool, examId, classId, periodeId }) => {
  const examResult = await pool.query(
    `SELECT
       e.id,
       e.name,
       e.is_active,
       e.created_at,
       b.id AS bank_id,
       b.title AS bank_title,
       b.subject_id,
       b.teacher_id,
       s.name AS subject_name
     FROM cbt.c_exam e
     JOIN cbt.c_bank b ON e.bank_id = b.id
     LEFT JOIN a_subject s ON s.id = b.subject_id
     JOIN cbt.c_exam_class ec ON ec.exam_id = e.id AND ec.class_id = $2
     WHERE e.id = $1
     LIMIT 1`,
    [examId, classId],
  );

  if (examResult.rowCount === 0) {
    return {
      ok: false,
      status: 404,
      message: "Jadwal ujian tidak ditemukan untuk kelas ini.",
    };
  }

  const exam = examResult.rows[0];

  const studentsResult = await pool.query(
    `SELECT
       u.id AS student_id,
       u.full_name,
       st.nis
     FROM u_class_enrollments e
     JOIN u_users u ON u.id = e.student_id
     JOIN u_students st ON st.user_id = e.student_id
     WHERE e.class_id = $1
       AND e.periode_id = $2
     ORDER BY u.full_name ASC`,
    [classId, periodeId],
  );

  const studentIds = studentsResult.rows.map((row) => row.student_id);
  const scoreByStudent =
    studentIds.length > 0
      ? await computeExamScoresForStudents(pool, {
          examId,
          studentIds,
        })
      : new Map();

  const students = studentsResult.rows.map((row) => {
    const scored = scoreByStudent.get(Number(row.student_id));
    return {
      student_id: row.student_id,
      full_name: row.full_name,
      nis: row.nis,
      score: scored?.has_score ? scored.score : null,
      score_precise: scored?.has_score ? scored.score_precise : null,
      has_score: Boolean(scored?.has_score),
    };
  });

  const scoredStudents = students.filter((item) => item.has_score);

  return {
    ok: true,
    exam: {
      id: exam.id,
      name: exam.name,
      is_active: exam.is_active,
      created_at: exam.created_at,
      bank_id: exam.bank_id,
      bank_title: exam.bank_title,
      subject_id: exam.subject_id,
      subject_name: exam.subject_name,
      teacher_id: exam.teacher_id,
    },
    students,
    scored_count: scoredStudents.length,
    total_students: students.length,
  };
};

// ==========================================
// GET Sync Exam Candidates (Formatif)
// ==========================================
router.get(
  "/grading/sync/exams",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { subject_id, class_id } = req.query;

    if (!subject_id || !class_id) {
      return res.status(400).json({
        status: "error",
        message: "subject_id dan class_id wajib diisi.",
      });
    }

    const access = await assertGradingClassAccess({
      pool,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const result = await pool.query(
      `SELECT
         e.id,
         e.name,
         e.is_active,
         e.created_at,
         b.id AS bank_id,
         b.title AS bank_title,
         b.subject_id,
         s.name AS subject_name,
         (
           SELECT COUNT(DISTINCT sa.student_id)::int
           FROM cbt.c_student_answer sa
           JOIN u_class_enrollments en
             ON en.student_id = sa.student_id
            AND en.class_id = $2
            AND en.periode_id = $3
           WHERE sa.exam_id = e.id
         ) AS scored_count
       FROM cbt.c_exam e
       JOIN cbt.c_bank b ON e.bank_id = b.id
       LEFT JOIN a_subject s ON s.id = b.subject_id
       JOIN cbt.c_exam_class ec ON ec.exam_id = e.id AND ec.class_id = $2
       WHERE b.subject_id = $1
       ORDER BY e.created_at DESC NULLS LAST, e.id DESC
       LIMIT 100`,
      [subject_id, class_id, activePeriode.id],
    );

    return res.json({
      status: "success",
      data: {
        periode_id: activePeriode.id,
        exams: result.rows.map((row) => ({
          id: row.id,
          name: row.name,
          is_active: row.is_active,
          created_at: row.created_at,
          bank_id: row.bank_id,
          bank_title: row.bank_title,
          subject_id: row.subject_id,
          subject_name: row.subject_name,
          scored_count: Number(row.scored_count) || 0,
        })),
      },
    });
  }),
);

// ==========================================
// GET Sync Formatif Preview
// ==========================================
router.get(
  "/grading/sync/formative/preview",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      exam_id,
      subject_id,
      class_id,
      month,
      semester,
      chapter_id,
      teacher_id,
    } = req.query;

    if (!exam_id || !subject_id || !class_id || !month || !semester || !chapter_id) {
      return res.status(400).json({
        status: "error",
        message:
          "exam_id, subject_id, class_id, month, semester, dan chapter_id wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const access = await assertGradingClassAccess({
      pool,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const scorePayload = await loadExamScoresForClass({
      pool,
      examId: Number(exam_id),
      classId: Number(class_id),
      periodeId: activePeriode.id,
    });
    if (!scorePayload.ok) {
      return res.status(scorePayload.status).json({
        status: "error",
        message: scorePayload.message,
      });
    }

    if (Number(scorePayload.exam.subject_id) !== Number(subject_id)) {
      return res.status(400).json({
        status: "error",
        message: "Jadwal ujian tidak sesuai mata pelajaran.",
      });
    }

    const nextSubchapterId = await resolveNextFormativeSubchapterId({
      pool,
      subjectId: subject_id,
      classId: class_id,
      chapterId: chapter_id,
      teacherId: effectiveTeacherId,
      periodeId: activePeriode.id,
      month,
    });

    return res.json({
      status: "success",
      data: {
        exam: scorePayload.exam,
        next_subchapter_id: nextSubchapterId,
        next_column_label: `Nilai ${nextSubchapterId}`,
        scored_count: scorePayload.scored_count,
        total_students: scorePayload.total_students,
        students: scorePayload.students,
      },
    });
  }),
);

// ==========================================
// POST Sync Formatif from Exam (always new column)
// ==========================================
router.post(
  "/grading/sync/formative",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      exam_id,
      subject_id,
      class_id,
      month,
      semester,
      chapter_id,
      teacher_id,
      recorded_at,
    } = req.body;

    if (!exam_id || !subject_id || !class_id || !month || !semester || !chapter_id) {
      return res.status(400).json({
        status: "error",
        message:
          "exam_id, subject_id, class_id, month, semester, dan chapter_id wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const access = await assertGradingClassAccess({
      pool: client,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      client,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const scorePayload = await loadExamScoresForClass({
      pool: client,
      examId: Number(exam_id),
      classId: Number(class_id),
      periodeId: activePeriode.id,
    });
    if (!scorePayload.ok) {
      return res.status(scorePayload.status).json({
        status: "error",
        message: scorePayload.message,
      });
    }

    if (Number(scorePayload.exam.subject_id) !== Number(subject_id)) {
      return res.status(400).json({
        status: "error",
        message: "Jadwal ujian tidak sesuai mata pelajaran.",
      });
    }

    const scoredItems = scorePayload.students.filter((item) => item.has_score);
    if (!scoredItems.length) {
      return res.status(400).json({
        status: "error",
        message: "Belum ada hasil ujian siswa yang dapat di-sync.",
      });
    }

    const nextSubchapterId = await resolveNextFormativeSubchapterId({
      pool: client,
      subjectId: subject_id,
      classId: class_id,
      chapterId: chapter_id,
      teacherId: effectiveTeacherId,
      periodeId: activePeriode.id,
      month,
    });

    const typeKey = buildFormativeType(month, chapter_id, nextSubchapterId);
    const normalizedMonth = normalizeMonthLabel(month);
    const recordedAtValue = recorded_at
      ? new Date(recorded_at)
      : new Date();
    const createdAt =
      recordedAtValue instanceof Date && !Number.isNaN(recordedAtValue.getTime())
        ? recordedAtValue
        : new Date();

    let insertedCount = 0;
    for (const item of scoredItems) {
      await client.query(
        `INSERT INTO lms.l_score_formative (
           periode_id,
           semester,
           month,
           class_id,
           student_id,
           teacher_id,
           subject_id,
           chapter_id,
           type,
           score,
           exam_id,
           created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
        [
          activePeriode.id,
          semesterValue,
          normalizedMonth,
          class_id,
          item.student_id,
          effectiveTeacherId,
          subject_id,
          chapter_id,
          typeKey,
          normalizeScore(item.score),
          Number(exam_id),
          createdAt,
        ],
      );
      insertedCount += 1;
    }

    return res.json({
      status: "success",
      message: `Berhasil sync ${insertedCount} nilai ke kolom ${`Nilai ${nextSubchapterId}`}.`,
      data: {
        exam_id: Number(exam_id),
        exam_name: scorePayload.exam.name,
        subchapter_id: nextSubchapterId,
        column_label: `Nilai ${nextSubchapterId}`,
        type: typeKey,
        synced_count: insertedCount,
        skipped_count: scorePayload.total_students - insertedCount,
      },
    });
  }),
);

// ==========================================
// GET Sync Sumatif Preview
// ==========================================
router.get(
  "/grading/sync/summative/preview",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      exam_id,
      subject_id,
      class_id,
      month,
      semester,
      teacher_id,
    } = req.query;

    if (!exam_id || !subject_id || !class_id || !month || !semester) {
      return res.status(400).json({
        status: "error",
        message:
          "exam_id, subject_id, class_id, month, dan semester wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const access = await assertGradingClassAccess({
      pool,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const scorePayload = await loadExamScoresForClass({
      pool,
      examId: Number(exam_id),
      classId: Number(class_id),
      periodeId: activePeriode.id,
    });
    if (!scorePayload.ok) {
      return res.status(scorePayload.status).json({
        status: "error",
        message: scorePayload.message,
      });
    }

    if (Number(scorePayload.exam.subject_id) !== Number(subject_id)) {
      return res.status(400).json({
        status: "error",
        message: "Jadwal ujian tidak sesuai mata pelajaran.",
      });
    }

    // Sync sumatif selalu tanpa bab (mis. UTS)
    const nextSubchapterId = await resolveNextSummativeSubchapterId({
      pool,
      subjectId: subject_id,
      classId: class_id,
      chapterId: null,
      teacherId: effectiveTeacherId,
      periodeId: activePeriode.id,
      month,
    });

    return res.json({
      status: "success",
      data: {
        exam: scorePayload.exam,
        next_subchapter_id: nextSubchapterId,
        next_column_label: `Nilai ${nextSubchapterId}`,
        scored_count: scorePayload.scored_count,
        total_students: scorePayload.total_students,
        students: scorePayload.students,
      },
    });
  }),
);

// ==========================================
// POST Sync Sumatif from Exam (always new column, written only, no chapter)
// ==========================================
router.post(
  "/grading/sync/summative",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const {
      exam_id,
      subject_id,
      class_id,
      month,
      semester,
      teacher_id,
      recorded_at,
    } = req.body;

    if (!exam_id || !subject_id || !class_id || !month || !semester) {
      return res.status(400).json({
        status: "error",
        message:
          "exam_id, subject_id, class_id, month, dan semester wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const access = await assertGradingClassAccess({
      pool: client,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      client,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const scorePayload = await loadExamScoresForClass({
      pool: client,
      examId: Number(exam_id),
      classId: Number(class_id),
      periodeId: activePeriode.id,
    });
    if (!scorePayload.ok) {
      return res.status(scorePayload.status).json({
        status: "error",
        message: scorePayload.message,
      });
    }

    if (Number(scorePayload.exam.subject_id) !== Number(subject_id)) {
      return res.status(400).json({
        status: "error",
        message: "Jadwal ujian tidak sesuai mata pelajaran.",
      });
    }

    const scoredItems = scorePayload.students.filter((item) => item.has_score);
    if (!scoredItems.length) {
      return res.status(400).json({
        status: "error",
        message: "Belum ada hasil ujian siswa yang dapat di-sync.",
      });
    }

    const nextSubchapterId = await resolveNextSummativeSubchapterId({
      pool: client,
      subjectId: subject_id,
      classId: class_id,
      chapterId: null,
      teacherId: effectiveTeacherId,
      periodeId: activePeriode.id,
      month,
    });

    const typeKey = buildSummativeType(month, null, nextSubchapterId);
    const normalizedMonth = normalizeMonthLabel(month);
    const recordedAtValue = recorded_at
      ? new Date(recorded_at)
      : new Date();
    const createdAt =
      recordedAtValue instanceof Date && !Number.isNaN(recordedAtValue.getTime())
        ? recordedAtValue
        : new Date();

    let insertedCount = 0;
    for (const item of scoredItems) {
      const scoreWritten = normalizeScore(item.score);
      await client.query(
        `INSERT INTO lms.l_score_summative (
           periode_id,
           semester,
           month,
           class_id,
           student_id,
           teacher_id,
           subject_id,
           chapter_id,
           type,
           score_written,
           score_skill,
           final_score,
           exam_id,
           created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)`,
        [
          activePeriode.id,
          semesterValue,
          normalizedMonth,
          class_id,
          item.student_id,
          effectiveTeacherId,
          subject_id,
          null,
          typeKey,
          scoreWritten,
          null,
          normalizeFinalScore(scoreWritten, null),
          Number(exam_id),
          createdAt,
        ],
      );
      insertedCount += 1;
    }

    return res.json({
      status: "success",
      message: `Berhasil sync ${insertedCount} nilai ke kolom ${`Nilai ${nextSubchapterId}`}.`,
      data: {
        exam_id: Number(exam_id),
        exam_name: scorePayload.exam.name,
        subchapter_id: nextSubchapterId,
        column_label: `Nilai ${nextSubchapterId}`,
        type: typeKey,
        synced_count: insertedCount,
        skipped_count: scorePayload.total_students - insertedCount,
      },
    });
  }),
);

// ==========================================
// GET Sync Ujian Akhir Preview
// ==========================================
router.get(
  "/grading/sync/final/preview",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { exam_id, subject_id, class_id, semester, teacher_id } = req.query;

    if (!exam_id || !subject_id || !class_id || !semester) {
      return res.status(400).json({
        status: "error",
        message: "exam_id, subject_id, class_id, dan semester wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const access = await assertGradingClassAccess({
      pool,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      pool,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const scorePayload = await loadExamScoresForClass({
      pool,
      examId: Number(exam_id),
      classId: Number(class_id),
      periodeId: activePeriode.id,
    });
    if (!scorePayload.ok) {
      return res.status(scorePayload.status).json({
        status: "error",
        message: scorePayload.message,
      });
    }

    if (Number(scorePayload.exam.subject_id) !== Number(subject_id)) {
      return res.status(400).json({
        status: "error",
        message: "Jadwal ujian tidak sesuai mata pelajaran.",
      });
    }

    return res.json({
      status: "success",
      data: {
        exam: scorePayload.exam,
        next_column_label: "Nilai Ujian Akhir",
        scored_count: scorePayload.scored_count,
        total_students: scorePayload.total_students,
        students: scorePayload.students,
      },
    });
  }),
);

// ==========================================
// POST Sync Ujian Akhir from Exam
// ==========================================
router.post(
  "/grading/sync/final",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const { exam_id, subject_id, class_id, semester, teacher_id } = req.body;

    if (!exam_id || !subject_id || !class_id || !semester) {
      return res.status(400).json({
        status: "error",
        message: "exam_id, subject_id, class_id, dan semester wajib diisi.",
      });
    }

    const semesterValue = Number(semester);
    if (![1, 2].includes(semesterValue)) {
      return res.status(400).json({
        status: "error",
        message: "semester harus 1 atau 2.",
      });
    }

    const access = await assertGradingClassAccess({
      pool: client,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      return res.status(access.status).json({
        status: "error",
        message: access.message,
      });
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      return res.status(400).json({
        status: "error",
        message: "teacher_id wajib diisi.",
      });
    }

    const activePeriode = await ensureActivePeriode(
      client,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif belum diatur.",
      });
    }

    const scorePayload = await loadExamScoresForClass({
      pool: client,
      examId: Number(exam_id),
      classId: Number(class_id),
      periodeId: activePeriode.id,
    });
    if (!scorePayload.ok) {
      return res.status(scorePayload.status).json({
        status: "error",
        message: scorePayload.message,
      });
    }

    if (Number(scorePayload.exam.subject_id) !== Number(subject_id)) {
      return res.status(400).json({
        status: "error",
        message: "Jadwal ujian tidak sesuai mata pelajaran.",
      });
    }

    const scoredItems = scorePayload.students.filter((item) => item.has_score);
    if (!scoredItems.length) {
      return res.status(400).json({
        status: "error",
        message: "Belum ada hasil ujian siswa yang dapat di-sync.",
      });
    }

    const studentIds = scoredItems.map((item) => item.student_id);
    await client.query(
      `DELETE FROM lms.l_score_final
       WHERE subject_id = $1
         AND periode_id = $2
         AND semester = $3
         AND class_id = $4
         AND teacher_id = $5
         AND student_id = ANY($6::int[])`,
      [
        subject_id,
        activePeriode.id,
        semesterValue,
        class_id,
        effectiveTeacherId,
        studentIds,
      ],
    );

    let insertedCount = 0;
    for (const item of scoredItems) {
      await client.query(
        `INSERT INTO lms.l_score_final (
           periode_id,
           semester,
           class_id,
           student_id,
           teacher_id,
           subject_id,
           final_grade
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [
          activePeriode.id,
          semesterValue,
          class_id,
          item.student_id,
          effectiveTeacherId,
          subject_id,
          normalizeScore(item.score),
        ],
      );
      insertedCount += 1;
    }

    return res.json({
      status: "success",
      message: `Berhasil sync ${insertedCount} nilai ke Ujian Akhir.`,
      data: {
        exam_id: Number(exam_id),
        exam_name: scorePayload.exam.name,
        column_label: "Nilai Ujian Akhir",
        synced_count: insertedCount,
        skipped_count: scorePayload.total_students - insertedCount,
      },
    });
  }),
);

// ==========================================
// SAVE Formatif / Sumatif (satu transaksi)
// ------------------------------------------
// Dipakai input manual dan impor Excel. Kolom lama dikenali dari `type`;
// bulan, bab, sumber ujian, dan tanggalnya dipertahankan apa adanya, jadi
// kolom yang babnya sudah dihapus tetap bisa diubah. Kolom baru cukup
// membawa `date` (YYYY-MM-DD) dan `chapter_id`; kode kolomnya dibuat server.
// score null = hapus nilai siswa itu di kolom tersebut.
// ==========================================
const SCORE_KINDS = {
  formative: {
    table: "lms.l_score_formative",
    label: "formatif",
    requireChapter: true,
  },
  summative: {
    table: "lms.l_score_summative",
    label: "sumatif",
    requireChapter: false,
  },
};

const gradingError = (message, statusCode = 400) =>
  Object.assign(new Error(message), { statusCode });

const parseScoreInput = (value) => {
  if (value === null || value === undefined || value === "") return null;
  const numberValue = Number(value);
  if (!Number.isFinite(numberValue) || numberValue < 0 || numberValue > 100) {
    throw gradingError("Nilai harus berupa angka 0 sampai 100.");
  }
  return Math.round(numberValue);
};

router.post(
  "/grading/scores/save",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id: userId, role, homebase_id } = req.user;
    const { kind, subject_id, class_id, teacher_id, columns } = req.body || {};
    const config = SCORE_KINDS[kind];

    if (!config) throw gradingError("Jenis nilai tidak dikenal.");
    if (!subject_id || !class_id) {
      throw gradingError("Mata pelajaran dan kelas wajib dipilih.");
    }
    if (!Array.isArray(columns) || columns.length === 0) {
      throw gradingError("Belum ada nilai yang perlu disimpan.");
    }

    const access = await assertGradingClassAccess({
      pool: client,
      role,
      userId,
      homebaseId: homebase_id,
      subjectId: subject_id,
      classId: class_id,
    });
    if (!access.ok) {
      throw gradingError(
        access.message === "Forbidden"
          ? "Anda tidak tercatat mengampu mapel ini di kelas tersebut."
          : access.message,
        access.status,
      );
    }

    const effectiveTeacherId = await resolveEffectiveTeacherId({
      pool: client,
      role,
      userId,
      teacherId: teacher_id,
      subjectId: subject_id,
      classId: class_id,
      homebaseId: homebase_id,
    });
    if (!effectiveTeacherId) {
      throw gradingError("Guru pengampu kelas ini belum dapat ditentukan.");
    }

    const activePeriode = await ensureActivePeriode(
      client,
      access.classHomebaseId || homebase_id,
    );
    if (!activePeriode) throw gradingError("Periode aktif belum diatur.");

    const enrolledResult = await client.query(
      `SELECT student_id
       FROM u_class_enrollments
       WHERE class_id = $1 AND periode_id = $2`,
      [class_id, activePeriode.id],
    );
    const enrolledIds = new Set(
      enrolledResult.rows.map((row) => Number(row.student_id)),
    );

    const isFormative = kind === "formative";
    const scopeParams = [
      subject_id,
      class_id,
      activePeriode.id,
      effectiveTeacherId,
    ];
    let savedCount = 0;
    let removedCount = 0;
    const created = [];

    for (const [columnIndex, column] of columns.entries()) {
      const scoreMap = new Map();
      for (const item of Array.isArray(column?.scores) ? column.scores : []) {
        const studentId = Number(item?.student_id);
        if (!enrolledIds.has(studentId)) continue;
        scoreMap.set(studentId, parseScoreInput(item?.score));
      }
      if (!scoreMap.size) continue;

      const existingType = String(column?.type || "").trim();
      let slot;

      if (existingType) {
        const metaResult = await client.query(
          `SELECT month, semester, chapter_id, exam_id, created_at
           FROM ${config.table}
           WHERE subject_id = $1
             AND class_id = $2
             AND periode_id = $3
             AND teacher_id = $4
             AND type = $5
           ORDER BY (created_at IS NULL), id ASC
           LIMIT 1`,
          [...scopeParams, existingType],
        );
        if (!metaResult.rowCount) {
          throw gradingError(
            `Kolom nilai ${config.label} sudah dihapus. Muat ulang halaman lalu coba lagi.`,
            409,
          );
        }
        slot = { ...metaResult.rows[0], type: existingType };

        const deleteResult = await client.query(
          `DELETE FROM ${config.table}
           WHERE subject_id = $1
             AND class_id = $2
             AND periode_id = $3
             AND teacher_id = $4
             AND type = $5
             AND student_id = ANY($6::int[])`,
          [...scopeParams, existingType, Array.from(scoreMap.keys())],
        );
        removedCount += deleteResult.rowCount || 0;
      } else {
        const hasScore = Array.from(scoreMap.values()).some(
          (value) => value != null,
        );
        if (!hasScore) continue;

        const dateValue = String(column?.date || "").trim();
        const dateMatch = dateValue.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (!dateMatch) {
          throw gradingError("Tanggal penilaian baru wajib diisi.");
        }
        const monthNumber = Number(dateMatch[2]);
        const monthName = normalizeMonthLabel(String(monthNumber));

        const chapterId = normalizeOptionalChapterId(column?.chapter_id);
        if (config.requireChapter && !chapterId) {
          throw gradingError("Bab wajib dipilih untuk nilai formatif baru.");
        }
        if (chapterId) {
          const chapterResult = await client.query(
            `SELECT 1 FROM lms.l_chapter WHERE id = $1 AND subject_id = $2`,
            [chapterId, subject_id],
          );
          if (!chapterResult.rowCount) {
            throw gradingError("Bab yang dipilih tidak ditemukan pada mapel ini.");
          }
        }

        const resolveNext = isFormative
          ? resolveNextFormativeSubchapterId
          : resolveNextSummativeSubchapterId;
        const nextSubId = await resolveNext({
          pool: client,
          subjectId: subject_id,
          classId: class_id,
          chapterId,
          teacherId: effectiveTeacherId,
          periodeId: activePeriode.id,
          month: monthName,
        });
        const type = isFormative
          ? buildFormativeType(monthName, chapterId, nextSubId)
          : buildSummativeType(monthName, chapterId, nextSubId);

        slot = {
          month: monthName,
          semester: monthNumber >= 7 ? 1 : 2,
          chapter_id: chapterId,
          exam_id: null,
          created_at: `${dateValue} 00:00:00`,
          type,
        };
        created.push({ index: columnIndex, type });
      }

      for (const [studentId, score] of scoreMap) {
        if (score == null) continue;
        if (isFormative) {
          await client.query(
            `INSERT INTO lms.l_score_formative (
               periode_id, semester, month, class_id, student_id, teacher_id,
               subject_id, chapter_id, type, score, exam_id, created_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)`,
            [
              activePeriode.id,
              slot.semester,
              slot.month,
              class_id,
              studentId,
              effectiveTeacherId,
              subject_id,
              slot.chapter_id,
              slot.type,
              score,
              slot.exam_id,
              slot.created_at,
            ],
          );
        } else {
          await client.query(
            `INSERT INTO lms.l_score_summative (
               periode_id, semester, month, class_id, student_id, teacher_id,
               subject_id, chapter_id, type, score_written, score_skill,
               final_score, exam_id, created_at
             )
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NULL, $11, $12, $13)`,
            [
              activePeriode.id,
              slot.semester,
              slot.month,
              class_id,
              studentId,
              effectiveTeacherId,
              subject_id,
              slot.chapter_id,
              slot.type,
              score,
              score,
              slot.exam_id,
              slot.created_at,
            ],
          );
        }
        savedCount += 1;
      }
    }

    return res.json({
      status: "success",
      message: `Nilai ${config.label} berhasil disimpan.`,
      data: {
        saved_count: savedCount,
        removed_count: removedCount,
        created,
      },
    });
  }),
);

export default router;
