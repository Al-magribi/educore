import crypto from "crypto";
import { Router } from "express";
import { isIP } from "node:net";
import pool from "../../config/connection.js";
import { withTransaction, withQuery } from "../../utils/wrapper.js";
import { authorize } from "../../middleware/authorize.js";
import { getActivePeriode } from "../../utils/helper.js";
import { getActivePeriodeId } from "../../utils/homeroom.js";
import { computeItemAnalysis } from "../../utils/itemAnalysis.js";
import {
  annotateQuestionGroups,
  groupQuestionsIntoBlocks,
  parseSavedQuestionOrder,
  restoreQuestionOrder,
} from "../../services/cbt/questionGroup.js";
import {
  hasStatementAnswer,
  isStatementTrueFalse,
  readStatementAnswers,
  sanitizeStatementAnswer,
  scoreStatementAnswer,
} from "./trueFalse.js";

const router = Router();

// Kelas tiap siswa untuk roster laporan ujian. $2 = periode aktif homebase.
// Hanya siswa yang terdaftar di periode itu yang masuk, supaya kelas dari
// periode lama (mis. kelas 8 tahun lalu) tidak membuat siswa tampil dua kali.
// Tanpa periode aktif, pakai kelas terakhir siswa seperti sebelumnya.
const STUDENT_CLASS_CTE = `student_class AS (
          SELECT
            s.user_id,
            s.nis,
            u.full_name,
            CASE
              WHEN $2::int IS NULL
                THEN COALESCE(s.current_class_id, latest_enrollment.class_id)
              ELSE COALESCE(
                periode_enrollment.class_id,
                CASE
                  WHEN s.current_periode_id = $2::int THEN s.current_class_id
                END
              )
            END AS class_id
          FROM u_students s
          JOIN u_users u ON u.id = s.user_id
          LEFT JOIN u_class_enrollments periode_enrollment
            ON periode_enrollment.student_id = s.user_id
           AND periode_enrollment.periode_id = $2::int
          LEFT JOIN LATERAL (
            SELECT class_id
            FROM u_class_enrollments
            WHERE student_id = s.user_id
            ORDER BY id DESC
            LIMIT 1
          ) AS latest_enrollment ON $2::int IS NULL
        )`;

const BLOOM_LEVEL_LABELS = {
  1: "Remembering",
  2: "Understanding",
  3: "Applying",
  4: "Analyzing",
  5: "Evaluating",
  6: "Creating",
};

const shuffleArray = (items) => {
  if (!Array.isArray(items)) return [];
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
};

const generateToken = (length = 6) => {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < length; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
};

const normalizeIdArray = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .map((id) => parseInt(id, 10))
    .filter((id) => Number.isInteger(id));
};

const toNumber = (value) => {
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : 0;
};

const normalizeIdList = (value) => {
  if (!Array.isArray(value)) return [];
  return value
    .map((id) => parseInt(id, 10))
    .filter((id) => Number.isInteger(id));
};

// Tipe soal yang dijawab dengan teks (3 esai, 4 isian singkat). Opsinya berisi
// jawaban yang diterima, jadi tidak dikirim ke siswa.
const STUDENT_TEXT_ANSWER_TYPES = [3, 4];

export const resolveStudentExamScope = async (pool, studentId) => {
  const studentResult = await pool.query(
    `SELECT current_class_id, current_periode_id, homebase_id
     FROM u_students
     WHERE user_id = $1
     LIMIT 1`,
    [studentId],
  );

  if (studentResult.rowCount === 0) {
    return null;
  }

  const student = studentResult.rows[0];
  let activePeriodeId = student.current_periode_id || null;

  if (!activePeriodeId && student.homebase_id) {
    try {
      activePeriodeId = await getActivePeriode(pool, student.homebase_id);
    } catch {
      activePeriodeId = null;
    }
  }

  const currentClassResult =
    student.current_class_id && activePeriodeId
      ? await pool.query(
          `SELECT c.id AS class_id, c.name AS class_name, c.grade_id
           FROM a_class c
           JOIN u_class_enrollments e ON e.class_id = c.id
           WHERE e.student_id = $1
             AND e.class_id = $2
             AND e.periode_id = $3
           ORDER BY e.id DESC
           LIMIT 1`,
          [studentId, student.current_class_id, activePeriodeId],
        )
      : { rowCount: 0, rows: [] };

  if (currentClassResult.rowCount > 0) {
    return currentClassResult.rows[0];
  }

  const enrollmentResult = await pool.query(
    `SELECT c.id AS class_id, c.name AS class_name, c.grade_id
     FROM u_class_enrollments e
     JOIN a_class c ON e.class_id = c.id
     WHERE e.student_id = $1
       AND ($2::int IS NULL OR e.periode_id = $2)
     ORDER BY
       CASE WHEN $2::int IS NOT NULL AND e.periode_id = $2 THEN 0 ELSE 1 END,
       e.id DESC
     LIMIT 1`,
    [studentId, activePeriodeId],
  );

  if (enrollmentResult.rowCount > 0) {
    return enrollmentResult.rows[0];
  }

  if (!student.current_class_id) {
    return null;
  }

  const fallbackClassResult = await pool.query(
    `SELECT id AS class_id, name AS class_name, grade_id
     FROM a_class
     WHERE id = $1
     LIMIT 1`,
    [student.current_class_id],
  );

  return fallbackClassResult.rows[0] || null;
};

const extractScalarAnswerId = (value) => {
  if (value === null || value === undefined) return null;

  if (Array.isArray(value)) {
    const firstId = value
      .map((item) => extractScalarAnswerId(item))
      .find((item) => Number.isInteger(item));
    return Number.isInteger(firstId) ? firstId : null;
  }

  if (typeof value === "object") {
    const candidateKeys = [
      "selectedOptionId",
      "selected_option_id",
      "optionId",
      "option_id",
      "selected",
      "value",
      "answer",
      "id",
    ];

    for (const key of candidateKeys) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const parsed = extractScalarAnswerId(value[key]);
        if (Number.isInteger(parsed)) return parsed;
      }
    }

    return null;
  }

  const parsed = parseInt(value, 10);
  return Number.isInteger(parsed) ? parsed : null;
};

const extractAnswerIdList = (value) => {
  if (value === null || value === undefined) return [];

  if (Array.isArray(value)) {
    return value
      .flatMap((item) => {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const nestedId = extractScalarAnswerId(item);
          return Number.isInteger(nestedId) ? [nestedId] : [];
        }
        const parsed = parseInt(item, 10);
        return Number.isInteger(parsed) ? [parsed] : [];
      })
      .filter((id, index, array) => array.indexOf(id) === index);
  }

  if (typeof value === "object") {
    const candidateKeys = [
      "selectedOptionIds",
      "selected_option_ids",
      "selected",
      "values",
      "answers",
      "answer",
      "ids",
      "options",
    ];

    for (const key of candidateKeys) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const parsed = extractAnswerIdList(value[key]);
        if (parsed.length > 0) return parsed;
      }
    }

    const scalar = extractScalarAnswerId(value);
    return Number.isInteger(scalar) ? [scalar] : [];
  }

  if (typeof value === "string" && value.includes(",")) {
    return value
      .split(",")
      .map((item) => parseInt(item.trim(), 10))
      .filter((item, index, array) => Number.isInteger(item) && array.indexOf(item) === index);
  }

  const scalar = extractScalarAnswerId(value);
  return Number.isInteger(scalar) ? [scalar] : [];
};

const parseMatchPairId = (pair, key) => {
  const rawValue =
    pair?.[`${key}Id`] ??
    pair?.[`${key}_id`] ??
    pair?.[key];
  const parsed = parseInt(rawValue, 10);
  return Number.isInteger(parsed) ? parsed : null;
};

const extractMatchPairs = (value) => {
  if (!value) return [];

  if (Array.isArray(value)) {
    return value
      .map((pair) => {
        const leftId = parseMatchPairId(pair, "left");
        const rightId = parseMatchPairId(pair, "right");
        if (!Number.isInteger(leftId) || !Number.isInteger(rightId)) {
          return null;
        }
        return { leftId, rightId };
      })
      .filter(Boolean);
  }

  if (typeof value === "object") {
    const candidateKeys = ["pairs", "matches", "answer", "answers", "selected"];
    for (const key of candidateKeys) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const parsed = extractMatchPairs(value[key]);
        if (parsed.length > 0) return parsed;
      }
    }

    return Object.entries(value)
      .map(([leftId, rightId]) => {
        const parsedLeft = parseInt(leftId, 10);
        const parsedRight = parseInt(rightId, 10);
        if (!Number.isInteger(parsedLeft) || !Number.isInteger(parsedRight)) {
          return null;
        }
        return { leftId: parsedLeft, rightId: parsedRight };
      })
      .filter(Boolean);
  }

  return [];
};

const normalizeAnswerText = (value) =>
  String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const getOptionComparisonValues = (option) => {
  const baseValues = [
    option?.id,
    option?.label,
    option?.content,
    option?.marker,
    option?.label_text,
    option?.text,
    option?.full,
  ]
    .map((value) => normalizeAnswerText(value))
    .filter(Boolean);

  const contentValue = normalizeAnswerText(option?.content ?? option?.text);
  if (contentValue === "benar") {
    baseValues.push("true");
  }
  if (contentValue === "salah") {
    baseValues.push("false");
  }

  return [...new Set(baseValues)];
};

const findOptionByAnswerValue = (questionOptions = [], answerValue) => {
  const selectedId = extractScalarAnswerId(answerValue);
  if (Number.isInteger(selectedId)) {
    const byId = questionOptions.find((option) => option.id === selectedId);
    if (byId) return byId;
  }

  const normalizedAnswer = normalizeAnswerText(answerValue);
  if (!normalizedAnswer) return null;

  return (
    questionOptions.find((option) =>
      getOptionComparisonValues(option).includes(normalizedAnswer),
    ) || null
  );
};

const findOptionsByAnswerValues = (questionOptions = [], answerValue) => {
  const selectedIds = extractAnswerIdList(answerValue);
  if (selectedIds.length > 0) {
    const byIds = questionOptions.filter((option) =>
      selectedIds.includes(option.id),
    );
    if (byIds.length > 0) return byIds;
  }

  const rawValues = Array.isArray(answerValue)
    ? answerValue
    : typeof answerValue === "object" && answerValue !== null
      ? (
          answerValue.selected ??
          answerValue.values ??
          answerValue.answers ??
          answerValue.answer ??
          answerValue.options ??
          []
        )
      : typeof answerValue === "string" && answerValue.includes(",")
        ? answerValue.split(",")
        : [answerValue];

  const normalizedValues = rawValues
    .map((value) => normalizeAnswerText(value))
    .filter(Boolean);

  if (normalizedValues.length === 0) return [];

  return questionOptions.filter((option) => {
    const comparable = getOptionComparisonValues(option);
    return normalizedValues.some((value) => comparable.includes(value));
  });
};

const normalizeAnswerValueWithOptionAliases = (value, optionIdAliasMap) => {
  if (!optionIdAliasMap || optionIdAliasMap.size === 0) return value;
  if (value === null || value === undefined) return value;

  if (Array.isArray(value)) {
    return value.map((item) =>
      normalizeAnswerValueWithOptionAliases(item, optionIdAliasMap),
    );
  }

  if (typeof value === "object") {
    return Object.entries(value).reduce((acc, [key, itemValue]) => {
      acc[key] = normalizeAnswerValueWithOptionAliases(
        itemValue,
        optionIdAliasMap,
      );
      return acc;
    }, {});
  }

  const parsed = parseInt(value, 10);
  if (!Number.isInteger(parsed)) return value;
  return optionIdAliasMap.get(parsed) ?? value;
};

const buildOptionAliasesByQuestion = ({
  questions = [],
  optionsByQuestion = {},
  answerRows = [],
}) => {
  const answersByQuestion = answerRows.reduce((acc, row) => {
    if (!row?.question_id) return acc;
    if (!acc.has(row.question_id)) acc.set(row.question_id, []);
    acc.get(row.question_id).push(row.answer_json);
    return acc;
  }, new Map());

  const questionMeta = questions.map((question) => {
    const questionOptions = optionsByQuestion[question.id] || [];
    const currentIds = questionOptions.map((option) => option.id);
    const currentIdSet = new Set(currentIds);
    const answerValues = answersByQuestion.get(question.id) || [];
    const legacyIds = new Set();

    answerValues.forEach((answerValue) => {
      if (question.q_type === 6) {
        extractMatchPairs(answerValue).forEach((pair) => {
          if (Number.isInteger(pair.leftId)) legacyIds.add(pair.leftId);
          if (Number.isInteger(pair.rightId)) legacyIds.add(pair.rightId);
        });
        return;
      }

      if ([1, 2, 5].includes(question.q_type)) {
        extractAnswerIdList(answerValue).forEach((id) => legacyIds.add(id));
      }
    });

    return {
      question,
      currentIds,
      legacyIds: [...legacyIds]
      .filter((id) => !currentIdSet.has(id))
        .sort((a, b) => a - b),
    };
  });

  const startsByQuestion = new Map();
  questionMeta.forEach((meta) => {
    if (
      meta.currentIds.length > 0 &&
      meta.legacyIds.length === meta.currentIds.length
    ) {
      startsByQuestion.set(meta.question.id, meta.legacyIds[0]);
    }
  });

  questionMeta.forEach((meta, index) => {
    if (startsByQuestion.has(meta.question.id) || meta.currentIds.length === 0) {
      return;
    }

    const previous = [...questionMeta]
      .slice(0, index)
      .reverse()
      .find((item) => startsByQuestion.has(item.question.id));
    const next = questionMeta
      .slice(index + 1)
      .find((item) => startsByQuestion.has(item.question.id));

    const startFromPrevious =
      previous &&
      startsByQuestion.get(previous.question.id) +
        questionMeta
          .slice(
            questionMeta.findIndex((item) => item.question.id === previous.question.id),
            index,
          )
          .reduce((sum, item) => sum + item.currentIds.length, 0);

    const startFromNext =
      next &&
      startsByQuestion.get(next.question.id) -
        questionMeta
          .slice(
            index,
            questionMeta.findIndex((item) => item.question.id === next.question.id),
          )
          .reduce((sum, item) => sum + item.currentIds.length, 0);

    const candidateStart = startFromPrevious || startFromNext;
    if (!Number.isInteger(candidateStart)) return;

    const candidateEnd = candidateStart + meta.currentIds.length - 1;
    const idsFitRange =
      meta.legacyIds.length > 0 &&
      meta.legacyIds.every(
        (id) => id >= candidateStart && id <= candidateEnd,
      );
    if (idsFitRange) {
      startsByQuestion.set(meta.question.id, candidateStart);
    }
  });

  return questionMeta.reduce((acc, meta) => {
    const legacyStart = startsByQuestion.get(meta.question.id);
    if (!Number.isInteger(legacyStart) || meta.currentIds.length === 0) {
      return acc;
    }

    acc[meta.question.id] = new Map(
      meta.currentIds.map((currentId, index) => [
        legacyStart + index,
        currentId,
      ]),
    );
    return acc;
  }, {});
};

const isShortAnswerCorrect = (questionOptions = [], answerValue) => {
  const normalizedAnswer = normalizeAnswerText(answerValue);
  if (!normalizedAnswer) return false;

  const correctOptions = questionOptions.filter((option) => option.is_correct);
  if (correctOptions.length === 0) return false;

  return correctOptions.some((option) =>
    getOptionComparisonValues(option).includes(normalizedAnswer),
  );
};

// ---------------------------------------------------------------------------
// Soal menjodohkan (q_type 6) untuk siswa.
// Jawaban benar bila leftId === rightId (keduanya id c_question_options), jadi id
// kanan yang asli tidak boleh sampai ke siswa. Siswa menerima id samaran per
// siswa; server menerjemahkannya saat menyimpan dan saat mengirim jawaban
// tersimpan. answer_json di database tetap memakai id asli.
// ---------------------------------------------------------------------------
const MATCH_TOKEN_PREFIX = "m";

const studentMatchToken = (examId, studentId, optionId) =>
  MATCH_TOKEN_PREFIX +
  crypto
    .createHmac("sha256", `${process.env.JWT}:cbt-match`)
    .update(`${examId}:${studentId}:${optionId}`)
    .digest("hex")
    .slice(0, 16);

const readRawMatchPairs = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value.map((pair) => ({
      left: pair?.leftId ?? pair?.left_id ?? pair?.left,
      right: pair?.rightId ?? pair?.right_id ?? pair?.right,
    }));
  }
  if (typeof value === "object") {
    for (const key of ["pairs", "matches", "answer", "answers", "selected"]) {
      if (Object.prototype.hasOwnProperty.call(value, key)) {
        const nested = readRawMatchPairs(value[key]);
        if (nested.length > 0) return nested;
      }
    }
    return Object.entries(value).map(([left, right]) => ({ left, right }));
  }
  return [];
};

/** Jawaban dari siswa (id kanan samaran) → pasangan id asli. Pasangan lain dibuang. */
const resolveStudentMatchAnswer = ({ answer, optionIds, examId, studentId }) => {
  const validIds = new Set(optionIds.map((id) => Number(id)));
  const tokenToId = new Map(
    optionIds.map((id) => [studentMatchToken(examId, studentId, id), Number(id)]),
  );
  const usedLeft = new Set();
  return readRawMatchPairs(answer).reduce((pairs, { left, right }) => {
    const leftId = parseInt(left, 10);
    const rightId = tokenToId.get(String(right ?? ""));
    if (!validIds.has(leftId) || !rightId || usedLeft.has(leftId)) return pairs;
    usedLeft.add(leftId);
    pairs.push({ leftId, rightId });
    return pairs;
  }, []);
};

/** Jawaban tersimpan (id asli) → bentuk yang dikirim ke siswa (id kanan samaran). */
const presentStudentMatchAnswer = ({ answer, examId, studentId }) =>
  extractMatchPairs(answer).map(({ leftId, rightId }) => ({
    leftId,
    rightId: studentMatchToken(examId, studentId, rightId),
  }));

// totalItems: jumlah premis soal. Tanpa itu, nilai dibagi jumlah pasangan yang
// dikirim (perilaku lama untuk laporan); saat siswa menyimpan, pembaginya
// jumlah premis agar mengirim sebagian pasangan tidak bernilai penuh.
const getMatchAutoScore = ({ answerValue, maxPoints, totalItems = 0 }) => {
  const pairs = extractMatchPairs(answerValue);
  const totalPairs = Math.max(pairs.length, Number(totalItems) || 0);
  if (totalPairs < 1) {
    return {
      totalPairs: 0,
      correctCount: 0,
      score: 0,
    };
  }

  const correctCount = pairs.filter((pair) => {
    if (!Number.isInteger(pair?.leftId) || !Number.isInteger(pair?.rightId)) {
      return false;
    }
    return String(pair.leftId) === String(pair.rightId);
  }).length;

  const rawScore = (correctCount / totalPairs) * toNumber(maxPoints);
  return {
    totalPairs,
    correctCount,
    score: Number(rawScore.toFixed(2)),
  };
};

const serializeRawAnswer = (value) => {
  if (value === null || value === undefined) return "-";
  if (typeof value === "string") return value;

  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
};

const normalizeAttendanceStatus = (value) => {
  if (value === "izin") return "izinkan";
  return value;
};

const extractIpValue = (value) => {
  if (!value) return null;

  let candidate = String(value).trim();
  if (!candidate) return null;

  candidate = candidate.split(",")[0]?.trim() || "";
  candidate = candidate.split(";")[0]?.trim() || "";
  if (!candidate || candidate.toLowerCase() === "unknown") return null;

  if (candidate.toLowerCase().startsWith("for=")) {
    candidate = candidate.slice(4).trim();
  }

  candidate = candidate.replace(/^"|"$/g, "");

  if (candidate.startsWith("[") && candidate.includes("]")) {
    const closingIndex = candidate.indexOf("]");
    candidate = candidate.slice(1, closingIndex);
  }

  if (candidate.startsWith("::ffff:")) {
    const mapped = candidate.slice(7);
    if (isIP(mapped)) return mapped;
  }

  if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(candidate)) {
    candidate = candidate.split(":")[0];
  }

  return isIP(candidate) ? candidate : null;
};

const resolveStudentIpAddress = (req, reportedIp) => {
  const candidates = [
    req.headers["cf-connecting-ip"],
    req.headers["x-real-ip"],
    req.headers["x-forwarded-for"],
    req.headers.forwarded,
    reportedIp,
    req.socket?.remoteAddress,
    req.ip,
  ];

  for (const candidate of candidates) {
    const validIp = extractIpValue(candidate);
    if (validIp) return validIp;
  }

  return req.ip || "-";
};

const getAllowAttendanceStatus = async (db) => {
  const constraintResult = await db.query(
    `
      SELECT pg_get_constraintdef(con.oid) AS def
      FROM pg_constraint con
      JOIN pg_class rel ON rel.oid = con.conrelid
      JOIN pg_namespace nsp ON nsp.oid = rel.relnamespace
      WHERE con.conname = 'c_exam_attendance_status_check'
        AND nsp.nspname = 'cbt'
        AND rel.relname = 'c_exam_attendance'
      LIMIT 1
    `,
  );

  const def = String(constraintResult.rows[0]?.def || "").toLowerCase();
  if (def.includes("'izinkan'")) {
    return "izinkan";
  }
  if (def.includes("'izin'")) {
    return "izin";
  }
  return "izinkan";
};

const VIOLATION_TOLERANCE_DEFAULT = 3;
const VIOLATION_DURATION_DEFAULT = 5;

// Jenis keluar dari layar ujian yang dikirim klien pada aksi "leave".
// Klien lama (aplikasi versi lama) tidak mengirim reason → "unknown".
const VIOLATION_REASONS = new Set([
  "hidden", // pindah tab / aplikasi
  "closed", // menutup atau memuat ulang halaman
  "fullscreen_exit", // keluar dari layar penuh
  "split", // split screen / jendela diperkecil / jendela mengambang
  "blur", // fokus pindah ke jendela atau aplikasi lain
]);
const VIOLATION_PLATFORMS = new Set(["web", "app"]);

const normalizeViolationReason = (value) => {
  const reason = String(value || "").trim().toLowerCase();
  return VIOLATION_REASONS.has(reason) ? reason : "unknown";
};

const normalizeViolationPlatform = (value) => {
  const platform = String(value || "").trim().toLowerCase();
  return VIOLATION_PLATFORMS.has(platform) ? platform : "web";
};

// Sama dengan database/patches/20261203_exam_violation_log.sql.
const EXAM_VIOLATION_LOG_DDL = `
  CREATE TABLE IF NOT EXISTS cbt.c_exam_violation_log (
    id bigserial PRIMARY KEY,
    exam_id integer NOT NULL REFERENCES cbt.c_exam(id) ON DELETE CASCADE,
    student_id integer NOT NULL REFERENCES public.u_students(user_id) ON DELETE CASCADE,
    reason varchar(32) NOT NULL DEFAULT 'unknown',
    platform varchar(16) NOT NULL DEFAULT 'web',
    user_agent text,
    started_at timestamptz NOT NULL DEFAULT NOW(),
    ended_at timestamptz,
    counted boolean NOT NULL DEFAULT false
  );
  CREATE INDEX IF NOT EXISTS idx_exam_violation_log_student
    ON cbt.c_exam_violation_log (exam_id, student_id, started_at DESC);
  CREATE UNIQUE INDEX IF NOT EXISTS uq_exam_violation_log_open
    ON cbt.c_exam_violation_log (exam_id, student_id)
    WHERE ended_at IS NULL;
`;

// Sama dengan database/patches/20261206_cbt_answer_sync.sql.
// Jawaban susulan: tiba setelah waktu ujian (+ masa tenggang) habis atau
// setelah ujian ditutup, atau diimpor pengawas dari file cadangan siswa.
// Tidak langsung dinilai; pengawas/guru memutuskan terima atau tolak.
const STUDENT_ANSWER_LATE_DDL = `
  CREATE TABLE IF NOT EXISTS cbt.c_student_answer_late (
    id bigserial PRIMARY KEY,
    exam_id integer NOT NULL REFERENCES cbt.c_exam(id) ON DELETE CASCADE,
    student_id integer NOT NULL REFERENCES public.u_students(user_id) ON DELETE CASCADE,
    question_id integer NOT NULL REFERENCES cbt.c_question(id) ON DELETE CASCADE,
    attempt_id integer,
    answer_json jsonb,
    score_obtained numeric(6,2),
    client_seq bigint NOT NULL DEFAULT 0,
    answered_at timestamptz,
    source varchar(16) NOT NULL DEFAULT 'late',
    received_at timestamptz NOT NULL DEFAULT NOW(),
    decision varchar(16),
    decided_by integer REFERENCES public.u_users(id) ON DELETE SET NULL,
    decided_at timestamptz
  );
  CREATE UNIQUE INDEX IF NOT EXISTS uq_student_answer_late
    ON cbt.c_student_answer_late (exam_id, student_id, question_id, client_seq);
  CREATE INDEX IF NOT EXISTS idx_student_answer_late_pending
    ON cbt.c_student_answer_late (exam_id, student_id)
    WHERE decision IS NULL;
`;

let examSecurityReady = null;

const ensureExamSecuritySchema = () => {
  if (examSecurityReady) return examSecurityReady;

  examSecurityReady = (async () => {
    const requiredColumns = [
      ["c_exam", "violation_tolerance", "integer NOT NULL DEFAULT 3"],
      ["c_exam", "violation_duration_seconds", "integer NOT NULL DEFAULT 5"],
      ["c_exam_attendance", "violation_count", "integer NOT NULL DEFAULT 0"],
      ["c_exam_attendance", "violation_baseline", "integer NOT NULL DEFAULT 0"],
      ["c_exam_attendance", "away_started_at", "timestamptz"],
      ["c_exam_attendance", "away_counted", "boolean NOT NULL DEFAULT false"],
      ["c_exam_attendance", "away_reason", "varchar(32)"],
      // Kualitas koneksi terakhir yang dilaporkan halaman ujian siswa.
      ["c_exam_attendance", "net_rtt_ms", "integer"],
      ["c_exam_attendance", "net_quality", "varchar(16)"],
      ["c_exam_attendance", "net_updated_at", "timestamptz"],
      // Jumlah jawaban yang masih tertunda di perangkat siswa (dilaporkan
      // bersama ping koneksi).
      ["c_exam_attendance", "net_pending_answers", "integer"],
      // Nomor urut perubahan jawaban dari perangkat: jawaban yang lebih lama
      // tidak menimpa yang lebih baru (kirim ulang, dua tab, pindah perangkat).
      ["c_student_answer", "client_seq", "bigint"],
    ];

    // ALTER TABLE needs table ownership and an exclusive lock even when the
    // column already exists, so only run it for columns that are missing.
    const existing = await pool.query(
      `
        SELECT table_name, column_name
        FROM information_schema.columns
        WHERE table_schema = 'cbt'
          AND table_name IN ('c_exam', 'c_exam_attendance', 'c_student_answer')
      `,
    );
    const existingColumns = new Set(
      existing.rows.map((row) => `${row.table_name}.${row.column_name}`),
    );

    for (const [table, column, definition] of requiredColumns) {
      if (existingColumns.has(`${table}.${column}`)) continue;
      try {
        await pool.query(
          `ALTER TABLE cbt.${table} ADD COLUMN IF NOT EXISTS ${column} ${definition}`,
        );
      } catch (error) {
        error.message = `Kolom cbt.${table}.${column} belum ada dan gagal ditambahkan (jalankan database/patches/20261020_exam_violation_rules.sql, 20261203_exam_violation_log.sql, 20261204_cbt_statements_network.sql, dan 20261206_cbt_answer_sync.sql): ${error.message}`;
        throw error;
      }
    }

    const logTable = await pool.query(
      `SELECT to_regclass('cbt.c_exam_violation_log') AS name`,
    );
    if (!logTable.rows[0]?.name) {
      try {
        await pool.query(EXAM_VIOLATION_LOG_DDL);
      } catch (error) {
        error.message = `Tabel cbt.c_exam_violation_log belum ada dan gagal dibuat (jalankan database/patches/20261203_exam_violation_log.sql): ${error.message}`;
        throw error;
      }
    }

    const lateTable = await pool.query(
      `SELECT to_regclass('cbt.c_student_answer_late') AS name`,
    );
    if (!lateTable.rows[0]?.name) {
      try {
        await pool.query(STUDENT_ANSWER_LATE_DDL);
      } catch (error) {
        error.message = `Tabel cbt.c_student_answer_late belum ada dan gagal dibuat (jalankan database/patches/20261206_cbt_answer_sync.sql): ${error.message}`;
        throw error;
      }
    }
  })().catch((error) => {
    examSecurityReady = null;
    throw error;
  });

  return examSecurityReady;
};

const parseViolationSetting = (value, label) => {
  const parsed = parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return { error: `${label} minimal 1` };
  }
  return { value: parsed };
};

const readViolationState = async (db, examId, studentId) => {
  const result = await db.query(
    `
      SELECT
        a.status,
        COALESCE(a.violation_count, 0) AS violation_count,
        COALESCE(a.violation_baseline, 0) AS violation_baseline,
        a.away_started_at,
        COALESCE(a.away_counted, false) AS away_counted,
        COALESCE(e.violation_tolerance, $3) AS violation_tolerance,
        COALESCE(e.violation_duration_seconds, $4) AS violation_duration_seconds
      FROM cbt.c_exam_attendance a
      JOIN cbt.c_exam e ON e.id = a.exam_id
      WHERE a.exam_id = $1 AND a.student_id = $2
      LIMIT 1
    `,
    [
      examId,
      studentId,
      VIOLATION_TOLERANCE_DEFAULT,
      VIOLATION_DURATION_DEFAULT,
    ],
  );

  return result.rows[0] || null;
};

const presentViolationState = (row, recorded = false) => {
  const violationCount = Number(row?.violation_count) || 0;
  const baseline = Number(row?.violation_baseline) || 0;
  const tolerance = Number(row?.violation_tolerance) || VIOLATION_TOLERANCE_DEFAULT;
  const durationSeconds =
    Number(row?.violation_duration_seconds) || VIOLATION_DURATION_DEFAULT;
  const status = normalizeAttendanceStatus(row?.status);

  return {
    status,
    violation_count: violationCount,
    violation_baseline: baseline,
    strike_count: Math.max(0, violationCount - baseline),
    violation_tolerance: tolerance,
    violation_duration_seconds: durationSeconds,
    recorded: Boolean(recorded),
    kicked: status === "pelanggaran",
  };
};

const recordAwayViolationIfDue = async (db, examId, studentId) => {
  const updated = await db.query(
    `
      UPDATE cbt.c_exam_attendance AS attendance
      SET
        violation_count = attendance.violation_count + 1,
        away_counted = true,
        status = CASE
          WHEN (
            attendance.violation_count + 1 - COALESCE(attendance.violation_baseline, 0)
          ) >= COALESCE(exam.violation_tolerance, $3)
            THEN 'pelanggaran'
          ELSE attendance.status
        END,
        updated_at = NOW()
      FROM cbt.c_exam AS exam
      WHERE exam.id = attendance.exam_id
        AND attendance.exam_id = $1
        AND attendance.student_id = $2
        AND attendance.status = 'mengerjakan'
        AND attendance.away_started_at IS NOT NULL
        AND COALESCE(attendance.away_counted, false) = false
        AND EXTRACT(EPOCH FROM (NOW() - attendance.away_started_at))
            >= COALESCE(exam.violation_duration_seconds, $4)
      RETURNING attendance.id, attendance.status
    `,
    [
      examId,
      studentId,
      VIOLATION_TOLERANCE_DEFAULT,
      VIOLATION_DURATION_DEFAULT,
    ],
  );

  if (updated.rowCount === 0) return false;

  // Kejadian yang sedang terbuka kini dihitung. Bila siswa dikeluarkan, ia
  // tidak akan mengirim "return" lagi, jadi kejadiannya ditutup di sini.
  const kicked = updated.rows[0]?.status === "pelanggaran";
  await db.query(
    `
      UPDATE cbt.c_exam_violation_log
      SET counted = true,
          ended_at = CASE WHEN $3 THEN NOW() ELSE ended_at END
      WHERE exam_id = $1
        AND student_id = $2
        AND ended_at IS NULL
    `,
    [examId, studentId, kicked],
  );

  return true;
};

const closeOpenAwayLog = async (db, examId, studentId) => {
  await db.query(
    `
      UPDATE cbt.c_exam_violation_log
      SET ended_at = NOW()
      WHERE exam_id = $1
        AND student_id = $2
        AND ended_at IS NULL
    `,
    [examId, studentId],
  );
};

const clearAwayMark = async (db, examId, studentId) => {
  await db.query(
    `
      UPDATE cbt.c_exam_attendance
      SET away_started_at = NULL,
          away_counted = false,
          away_reason = NULL,
          updated_at = NOW()
      WHERE exam_id = $1
        AND student_id = $2
        AND (away_started_at IS NOT NULL OR away_counted = true)
    `,
    [examId, studentId],
  );
  await closeOpenAwayLog(db, examId, studentId);
};

const markAwayStart = async (db, examId, studentId, meta = {}) => {
  const reason = normalizeViolationReason(meta.reason);
  const platform = normalizeViolationPlatform(meta.platform);
  const userAgent = meta.userAgent ? String(meta.userAgent).slice(0, 500) : null;

  await db.query(
    `
      UPDATE cbt.c_exam_attendance
      SET
        away_started_at = COALESCE(away_started_at, NOW()),
        away_counted = CASE
          WHEN away_started_at IS NULL THEN false
          ELSE away_counted
        END,
        away_reason = CASE
          WHEN away_started_at IS NULL THEN $3
          ELSE away_reason
        END,
        updated_at = NOW()
      WHERE exam_id = $1
        AND student_id = $2
        AND status = 'mengerjakan'
    `,
    [examId, studentId, reason],
  );

  // Satu baris per kejadian keluar. Index unik parsial (ended_at IS NULL)
  // menjaga "leave" ganda (visibilitychange + pagehide) tidak membuat baris baru.
  await db.query(
    `
      INSERT INTO cbt.c_exam_violation_log
        (exam_id, student_id, reason, platform, user_agent, started_at)
      SELECT a.exam_id, a.student_id, $3, $4, $5, a.away_started_at
      FROM cbt.c_exam_attendance a
      WHERE a.exam_id = $1
        AND a.student_id = $2
        AND a.status = 'mengerjakan'
        AND a.away_started_at IS NOT NULL
      ON CONFLICT (exam_id, student_id) WHERE ended_at IS NULL DO NOTHING
    `,
    [examId, studentId, reason, platform, userAgent],
  );
};

const settleStudentAway = async (db, examId, studentId, action, meta = {}) => {
  await ensureExamSecuritySchema();
  const before = await readViolationState(db, examId, studentId);
  if (!before) return null;

  if (action === "leave") {
    await markAwayStart(db, examId, studentId, meta);
    const afterLeave = await readViolationState(db, examId, studentId);
    return presentViolationState(afterLeave, false);
  }

  // "return" yang tertunda karena koneksi: halaman ujian mengirim lama keluar
  // yang ia ukur sendiri (away_seconds). Bila di bawah masa tenggang, tidak
  // dihitung walau permintaannya baru sampai setelah masa tenggang lewat.
  // Sinyal keluar memang berasal dari halaman ujian, jadi ukuran ini sama
  // tepercayanya dengan "leave" itu sendiri.
  const clientAwaySeconds = Number(meta.clientAwaySeconds);
  const returnedInTime =
    action === "return" &&
    Number.isFinite(clientAwaySeconds) &&
    clientAwaySeconds >= 0 &&
    clientAwaySeconds <
      (Number(before.violation_duration_seconds) || VIOLATION_DURATION_DEFAULT);
  const incremented = returnedInTime
    ? false
    : await recordAwayViolationIfDue(db, examId, studentId);
  const recorded = incremented || Boolean(before.away_counted);
  if (action === "return") {
    await clearAwayMark(db, examId, studentId);
  }
  const after = await readViolationState(db, examId, studentId);
  return presentViolationState(after, recorded && (incremented || before.away_counted));
};

const normalizeBloomLevel = (value) => {
  const parsed = parseInt(value, 10);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 6) {
    return null;
  }

  return parsed;
};

const getBloomLevelLabel = (value) => {
  const level = normalizeBloomLevel(value);
  if (!level) return "Tanpa Level";
  return `C${level} ${BLOOM_LEVEL_LABELS[level]}`;
};

const hasAnswerForQuestion = ({ question, answerRow }) => {
  if (!answerRow) return false;

  const answerValue = answerRow.answer_json;
  const hasScore = answerRow.score_obtained !== null && answerRow.score_obtained !== undefined;

  if (question.q_type === 5 && hasStatementAnswer(answerValue)) return true;

  if (question.q_type === 1 || question.q_type === 5) {
    return Number.isInteger(extractScalarAnswerId(answerValue));
  }

  if (question.q_type === 2) {
    return extractAnswerIdList(answerValue).length > 0;
  }

  if (question.q_type === 3) {
    if (typeof answerValue === "string" && answerValue.trim() !== "") return true;
    return hasScore;
  }

  if (question.q_type === 4) {
    return typeof answerValue === "string" && answerValue.trim() !== "";
  }

  if (question.q_type === 6) {
    if (extractMatchPairs(answerValue).length > 0) return true;
    return hasScore;
  }

  return false;
};

const getQuestionAnswerStatus = ({
  question,
  answerRow,
  questionOptions = [],
  optionIdAliasMap,
}) => {
  const answered = hasAnswerForQuestion({ question, answerRow });
  if (!answered) return "unanswered";

  const answerValue = normalizeAnswerValueWithOptionAliases(
    answerRow?.answer_json,
    optionIdAliasMap,
  );

  if (isStatementTrueFalse(question, questionOptions)) {
    const result = scoreStatementAnswer(questionOptions, answerValue);
    return result.maxScore > 0 && result.score >= result.maxScore
      ? "correct"
      : "incorrect";
  }

  if (question.q_type === 1 || question.q_type === 5) {
    const correctOptions = questionOptions.filter((opt) => opt.is_correct);
    const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
    const isCorrect = correctOptions.some((opt) => opt.id === selectedOption?.id);
    return isCorrect ? "correct" : "incorrect";
  }

  if (question.q_type === 2) {
    const selectedIds = findOptionsByAnswerValues(questionOptions, answerValue).map(
      (option) => option.id,
    );
    const correctIds = questionOptions
      .filter((opt) => opt.is_correct)
      .map((opt) => opt.id);
    const correctSet = new Set(correctIds);
    const isCorrect =
      selectedIds.length > 0 &&
      selectedIds.every((id) => correctSet.has(id)) &&
      selectedIds.length === correctSet.size;
    return isCorrect ? "correct" : "incorrect";
  }

  if (question.q_type === 3) {
    if (answerRow?.score_obtained === null || answerRow?.score_obtained === undefined) {
      return "pending_review";
    }

    return toNumber(answerRow.score_obtained) >= toNumber(question.score_point)
      ? "correct"
      : "incorrect";
  }

  if (question.q_type === 6) {
    const score =
      answerRow?.score_obtained !== null && answerRow?.score_obtained !== undefined
        ? toNumber(answerRow.score_obtained)
        : getMatchAutoScore({
            answerValue,
            maxPoints: question.score_point,
          }).score;

    return score >= toNumber(question.score_point) ? "correct" : "incorrect";
  }

  if (question.q_type === 4) {
    if (answerRow?.score_obtained !== null && answerRow?.score_obtained !== undefined) {
      return toNumber(answerRow.score_obtained) >= toNumber(question.score_point)
        ? "correct"
        : "incorrect";
    }

    return isShortAnswerCorrect(questionOptions, answerValue)
      ? "correct"
      : "pending_review";
  }

  return "incorrect";
};

const computeStudentScore = ({
  questions,
  optionsByQuestion,
  answersByQuestion,
  optionAliasesByQuestion = {},
}) => {
  let total = 0;

  questions.forEach((question) => {
    const answerRow = answersByQuestion.get(question.id);
    const answerValue = normalizeAnswerValueWithOptionAliases(
      answerRow?.answer_json,
      optionAliasesByQuestion[question.id],
    );
    const maxPoints = toNumber(question.score_point);

    if (question.q_type === 1) {
      const questionOptions = optionsByQuestion[question.id] || [];
      const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
      const correctOptions = questionOptions.filter((opt) => opt.is_correct);
      const isCorrect = correctOptions.some((opt) => opt.id === selectedOption?.id);
      if (isCorrect) total += maxPoints;
      return;
    }

    if (question.q_type === 2) {
      const questionOptions = optionsByQuestion[question.id] || [];
      const selectedIds = findOptionsByAnswerValues(questionOptions, answerValue).map(
        (option) => option.id,
      );
      const correctIds = questionOptions
        .filter((opt) => opt.is_correct)
        .map((opt) => opt.id);
      const correctSet = new Set(correctIds);
      const isCorrect =
        selectedIds.length > 0 &&
        selectedIds.every((id) => correctSet.has(id)) &&
        selectedIds.length === correctSet.size;
      if (isCorrect) total += maxPoints;
      return;
    }

    if (question.q_type === 5) {
      const questionOptions = optionsByQuestion[question.id] || [];
      if (isStatementTrueFalse(question, questionOptions)) {
        total += scoreStatementAnswer(questionOptions, answerValue).score;
        return;
      }
      const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
      const correctOptions = questionOptions.filter((opt) => opt.is_correct);
      const isCorrect = correctOptions.some((opt) => opt.id === selectedOption?.id);
      if (isCorrect) total += maxPoints;
      return;
    }

    if (question.q_type === 4) {
      if (answerRow?.score_obtained !== null && answerRow?.score_obtained !== undefined) {
        total += toNumber(answerRow.score_obtained);
        return;
      }

      const questionOptions = optionsByQuestion[question.id] || [];
      if (isShortAnswerCorrect(questionOptions, answerValue)) {
        total += maxPoints;
      }
      return;
    }

    if (question.q_type === 3) {
      total += toNumber(answerRow?.score_obtained);
      return;
    }

    if (question.q_type === 6) {
      const score =
        answerRow?.score_obtained !== null && answerRow?.score_obtained !== undefined
          ? toNumber(answerRow.score_obtained)
          : getMatchAutoScore({
              answerValue,
              maxPoints,
            }).score;
      total += score;
    }
  });

  return Math.min(total, 100);
};

const getQuestionScore = ({
  question,
  answerRow,
  questionOptions = [],
  optionIdAliasMap,
}) => {
  const answerValue = normalizeAnswerValueWithOptionAliases(
    answerRow?.answer_json,
    optionIdAliasMap,
  );
  const maxPoints = toNumber(question.score_point);

  if (question.q_type === 1) {
    const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
    const correctOptions = questionOptions.filter((opt) => opt.is_correct);
    const isCorrect = correctOptions.some((opt) => opt.id === selectedOption?.id);
    return isCorrect ? maxPoints : 0;
  }

  if (question.q_type === 2) {
    const selectedIds = findOptionsByAnswerValues(questionOptions, answerValue).map(
      (option) => option.id,
    );
    const correctIds = questionOptions
      .filter((opt) => opt.is_correct)
      .map((opt) => opt.id);
    const correctSet = new Set(correctIds);
    const isCorrect =
      selectedIds.length > 0 &&
      selectedIds.every((id) => correctSet.has(id)) &&
      selectedIds.length === correctSet.size;
    return isCorrect ? maxPoints : 0;
  }

  if (question.q_type === 5) {
    if (isStatementTrueFalse(question, questionOptions)) {
      return scoreStatementAnswer(questionOptions, answerValue).score;
    }
    const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
    const correctOptions = questionOptions.filter((opt) => opt.is_correct);
    const isCorrect = correctOptions.some((opt) => opt.id === selectedOption?.id);
    return isCorrect ? maxPoints : 0;
  }

  if (question.q_type === 4) {
    if (answerRow?.score_obtained !== null && answerRow?.score_obtained !== undefined) {
      return toNumber(answerRow.score_obtained);
    }
    return isShortAnswerCorrect(questionOptions, answerValue) ? maxPoints : 0;
  }

  if (question.q_type === 3) {
    return toNumber(answerRow?.score_obtained);
  }

  if (question.q_type === 6) {
    if (answerRow?.score_obtained !== null && answerRow?.score_obtained !== undefined) {
      return toNumber(answerRow.score_obtained);
    }
    return getMatchAutoScore({
      answerValue,
      maxPoints,
    }).score;
  }

  return 0;
};

const ensureTeacherScope = async ({ pool, user, teacherId }) => {
  if (user.role === "admin") {
    if (!teacherId) {
      return { ok: false, status: 400, message: "Admin wajib memilih guru" };
    }

    const checkTeacher = await pool.query(
      `
        SELECT 1
        FROM u_teachers 
        WHERE user_id = $1 AND homebase_id = $2
        LIMIT 1
      `,
      [teacherId, user.homebase_id],
    );

    if (checkTeacher.rowCount === 0) {
      return { ok: false, status: 403, message: "Guru tidak sesuai homebase" };
    }

    return { ok: true, teacherId };
  }

  return { ok: true, teacherId: user.id };
};

const validateBankOwnership = async ({ pool, bankId, teacherId, user }) => {
  const bankCheck = await pool.query(
    `
      SELECT b.id
      FROM cbt.c_bank b
      LEFT JOIN u_teachers t ON b.teacher_id = t.user_id
      WHERE b.id = $1 AND b.teacher_id = $2
        AND ($3::text = 'teacher' OR t.homebase_id = $4)
      LIMIT 1
    `,
    [bankId, teacherId, user.role, user.homebase_id],
  );

  if (bankCheck.rowCount === 0) {
    return { ok: false, status: 403, message: "Bank soal tidak valid" };
  }

  return { ok: true };
};

const resolveClassIds = async ({
  pool,
  classIds,
  gradeId,
  homebaseId,
}) => {
  if (!gradeId) {
    return { ok: false, status: 400, message: "Grade wajib dipilih" };
  }

  const gradeCheck = await pool.query(
    `SELECT 1 FROM a_grade WHERE id = $1 AND homebase_id = $2 LIMIT 1`,
    [gradeId, homebaseId],
  );

  if (gradeCheck.rowCount === 0) {
    return { ok: false, status: 403, message: "Grade tidak sesuai homebase" };
  }

  const finalClassIds = [...new Set(classIds)];

  if (finalClassIds.length === 0) {
    return {
      ok: false,
      status: 400,
      message: "Pilih minimal 1 kelas untuk jadwal ujian",
    };
  }

  const classCheck = await pool.query(
    `
      SELECT id
      FROM a_class
      WHERE id = ANY($1::int[]) AND grade_id = $2 AND homebase_id = $3
    `,
    [finalClassIds, gradeId, homebaseId],
  );

  if (classCheck.rowCount !== finalClassIds.length) {
    return { ok: false, status: 400, message: "Kelas harus sesuai dengan grade" };
  }

  return { ok: true, classIds: finalClassIds };
};

// 1. GET List Jadwal Ujian
router.get(
  "/get-exams",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    await ensureExamSecuritySchema();
    const { page = 1, limit = 10, search = "" } = req.query;
    const { id: userId, role, homebase_id } = req.user;
    const normalizedSearch = String(search || "").trim();

    const offset = (page - 1) * limit;
    const params = [];
    const conditions = [];
    let paramIndex = 1;

    if (normalizedSearch) {
      params.push(`%${normalizedSearch}%`);
      conditions.push(`(
        e.name ILIKE $${paramIndex}
        OR b.title ILIKE $${paramIndex}
        OR s.name ILIKE $${paramIndex}
        OR t.full_name ILIKE $${paramIndex}
      )`);
      paramIndex++;
    }

    if (role === "teacher") {
      conditions.push(`b.teacher_id = $${paramIndex}`);
      params.push(userId);
      paramIndex++;
    } else if (role === "admin" && homebase_id) {
      conditions.push(`ut.homebase_id = $${paramIndex}`);
      params.push(homebase_id);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const sql = `
      SELECT 
        e.id,
        e.name,
        e.duration_minutes,
        e.token,
        e.is_active,
        e.is_shuffle,
        e.grade_id,
        COALESCE(e.violation_tolerance, 3) AS violation_tolerance,
        COALESCE(e.violation_duration_seconds, 5) AS violation_duration_seconds,
        g.name as grade_name,
        e.created_at,
        b.id as bank_id,
        b.title as bank_title,
        b.type as bank_type,
        b.teacher_id as teacher_id,
        s.name as subject_name,
        s.code as subject_code,
        t.full_name as teacher_name,
        COALESCE(
          json_agg(
            DISTINCT jsonb_build_object('id', c.id, 'name', c.name)
          ) FILTER (WHERE c.id IS NOT NULL),
          '[]'
        ) as classes,
        COUNT(c.id) FILTER (WHERE c.id IS NOT NULL) as class_count
      FROM cbt.c_exam e
      JOIN cbt.c_bank b ON e.bank_id = b.id
      LEFT JOIN a_subject s ON b.subject_id = s.id
      LEFT JOIN u_users t ON b.teacher_id = t.id
      LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
      LEFT JOIN a_grade g ON e.grade_id = g.id
      LEFT JOIN cbt.c_exam_class ec ON ec.exam_id = e.id
      LEFT JOIN a_class c ON ec.class_id = c.id
      ${whereClause}
      GROUP BY e.id, b.id, s.name, s.code, t.full_name, g.name
      ORDER BY e.id DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;

    const countSql = `
      SELECT COUNT(*) as total
      FROM cbt.c_exam e
      JOIN cbt.c_bank b ON e.bank_id = b.id
      LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
      LEFT JOIN a_subject s ON b.subject_id = s.id
      LEFT JOIN u_users t ON b.teacher_id = t.id
      ${whereClause}
    `;

    const queryParams = [...params, limit, offset];
    const countParams = [...params];

    const resultData = await pool.query(sql, queryParams);
    const data = resultData.rows;

    const resultCount = await pool.query(countSql, countParams);
    const total = parseInt(resultCount.rows[0]?.total || 0, 10);
    const hasMore = offset + data.length < total;

    res.json({
      data,
      page: parseInt(page, 10),
      total,
      hasMore,
    });
  }),
);

// 2. GET Banks for Jadwal Ujian (Filtered by Teacher)
router.get(
  "/get-banks-for-exam",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { teacher_id } = req.query;

    let finalTeacherId = userId;

    if (role === "admin") {
      if (!teacher_id) {
        return res
          .status(400)
          .json({ message: "Admin wajib memilih guru" });
      }
      finalTeacherId = parseInt(teacher_id, 10);

      const checkTeacher = await pool.query(
        `
          SELECT 1
          FROM u_teachers 
          WHERE user_id = $1 AND homebase_id = $2
          LIMIT 1
        `,
        [finalTeacherId, homebase_id],
      );

      if (checkTeacher.rowCount === 0) {
        return res
          .status(403)
          .json({ message: "Guru tidak sesuai homebase" });
      }
    }

    const sql = `
      SELECT 
        b.id,
        b.title,
        b.type,
        b.subject_id,
        b.created_at,
        s.name as subject_name,
        s.code as subject_code
      FROM cbt.c_bank b
      LEFT JOIN a_subject s ON b.subject_id = s.id
      WHERE b.teacher_id = $1
      ORDER BY b.created_at DESC
    `;

    const result = await pool.query(sql, [finalTeacherId]);
    res.json(result.rows);
  }),
);

// 2.5 GET Exams for Student by Class
router.get(
  "/student-exams",
  authorize("student"),
  withQuery(async (req, res, pool) => {
    const userId = req.user.id;
    const studentScope = await resolveStudentExamScope(pool, userId);
    const classId = studentScope?.class_id || null;
    const gradeId = studentScope?.grade_id || null;

    if (!classId) {
      return res.json({ data: [] });
    }

    const result = await pool.query(
      `
        SELECT
          e.id,
          e.name,
          e.duration_minutes,
          e.is_active,
          e.created_at,
          b.title as bank_title,
          b.type as bank_type,
          s.name as subject_name,
          s.code as subject_code,
          t.full_name as teacher_name,
          g.name as grade_name,
          c.name as class_name,
          att.status as attendance_status
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN a_subject s ON b.subject_id = s.id
        LEFT JOIN u_users t ON b.teacher_id = t.id
        LEFT JOIN a_grade g ON e.grade_id = g.id
        JOIN cbt.c_exam_class ec ON ec.exam_id = e.id
        JOIN a_class c ON ec.class_id = c.id
        LEFT JOIN cbt.c_exam_attendance att
          ON att.exam_id = e.id AND att.student_id = $3
        WHERE ec.class_id = $1
          AND e.is_active = true
          AND ($2::int IS NULL OR e.grade_id = $2)
          AND ($2::int IS NULL OR c.grade_id = $2)
        ORDER BY e.created_at DESC
      `,
      [classId, gradeId, userId],
    );

    res.json({
      data: result.rows.map((row) => ({
        ...row,
        attendance_status: row.attendance_status
          ? normalizeAttendanceStatus(row.attendance_status)
          : null,
      })),
    });
  }),
);

// 2.6 POST Student enter exam (log attendance)
// Dipakai POST /api/cbt/student-exams/enter (web) dan
// POST /api/cbt/mobile/exams/:id/enter (aplikasi, server/router/cbt/mobile/).
export const enterStudentExam = async (
  req,
  res,
  pool,
  { exam_id, token, student_ip } = {},
) => {
  const userId = req.user.id;

  if (!exam_id || !token) {
    return res.status(400).json({ message: "Token ujian wajib diisi" });
  }

  const studentScope = await resolveStudentExamScope(pool, userId);
  const classId = studentScope?.class_id || null;
  const gradeId = studentScope?.grade_id || null;

  if (!classId) {
    return res.status(400).json({ message: "Kelas siswa tidak ditemukan" });
  }

  const examCheck = await pool.query(
    `
      SELECT e.id, e.duration_minutes
      FROM cbt.c_exam e
      JOIN cbt.c_exam_class ec ON ec.exam_id = e.id
      JOIN a_class c ON ec.class_id = c.id
      WHERE e.id = $1
        AND ec.class_id = $2
        AND ($4::int IS NULL OR e.grade_id = $4)
        AND ($4::int IS NULL OR c.grade_id = $4)
        AND e.is_active = true
        AND UPPER(e.token) = UPPER($3)
      LIMIT 1
    `,
    [parseInt(exam_id, 10), classId, String(token).trim(), gradeId],
  );

  if (examCheck.rowCount === 0) {
    return res.status(403).json({ message: "Token ujian tidak valid" });
  }
  const existingAttendance = await pool.query(
    `
      SELECT status
      FROM cbt.c_exam_attendance
      WHERE exam_id = $1 AND student_id = $2
      LIMIT 1
    `,
    [parseInt(exam_id, 10), userId],
  );

  if (existingAttendance.rowCount > 0) {
    const currentStatus = normalizeAttendanceStatus(
      existingAttendance.rows[0].status,
    );
    if (currentStatus === "pelanggaran") {
      return res.status(403).json({
        status: "pelanggaran",
        message:
          "Status ujian Anda pelanggaran. Hubungi pengawas untuk izin ulang.",
      });
    }
    if (currentStatus === "selesai") {
      return res.status(403).json({
        status: "selesai",
        message: "Ujian sudah selesai dikerjakan.",
      });
    }
    if (currentStatus === "mengerjakan") {
      return res.status(403).json({
        status: "mengerjakan",
        message: "Anda masih dalam sesi ujian. Lanjutkan ujian yang berjalan.",
      });
    }
  }

  const ipAddress = resolveStudentIpAddress(req, student_ip);
  const browser = req.headers["user-agent"] || "-";

  const logResult = await pool.query(
    `
      INSERT INTO cbt.c_exam_attendance AS attendance
        (
          exam_id,
          student_id,
          class_id,
          status,
          ip_address,
          browser,
          start_at,
          updated_at
        )
      VALUES
        ($1, $2, $3, 'mengerjakan', $4, $5, NOW(), NOW())
      ON CONFLICT (exam_id, student_id)
      DO UPDATE SET
        status = 'mengerjakan',
        ip_address = EXCLUDED.ip_address,
        browser = EXCLUDED.browser,
        start_at = COALESCE(attendance.start_at, EXCLUDED.start_at),
        updated_at = NOW()
      RETURNING id
    `,
    [parseInt(exam_id, 10), userId, classId, ipAddress, browser],
  );

  res.json({
    message: "Berhasil masuk ujian",
    log_id: logResult.rows[0]?.id,
  });
};

router.post(
  "/student-exams/enter",
  authorize("student"),
  withQuery((req, res, pool) => enterStudentExam(req, res, pool, req.body || {})),
);

// 2.7 GET Questions for Student Exam
router.get(
  "/student-exams/:exam_id/questions",
  authorize("student"),
  withQuery(async (req, res, pool) => {
    const userId = req.user.id;
    const examId = parseInt(req.params.exam_id, 10);

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const studentScope = await resolveStudentExamScope(pool, userId);
    const classId = studentScope?.class_id || null;
    const gradeId = studentScope?.grade_id || null;

    if (!classId) {
      return res.status(400).json({ message: "Kelas siswa tidak ditemukan" });
    }

    await ensureExamSecuritySchema();

    const examResult = await pool.query(
      `
        SELECT
          e.id,
          e.name,
          e.duration_minutes,
          e.is_shuffle,
          COALESCE(e.violation_tolerance, 3) AS violation_tolerance,
          COALESCE(e.violation_duration_seconds, 5) AS violation_duration_seconds,
          b.id as bank_id,
          b.title as bank_title,
          s.name as subject_name,
          s.code as subject_code
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN a_subject s ON b.subject_id = s.id
        JOIN cbt.c_exam_class ec ON ec.exam_id = e.id
        JOIN a_class c ON ec.class_id = c.id
        WHERE e.id = $1
          AND e.is_active = true
          AND ec.class_id = $2
          AND ($3::int IS NULL OR e.grade_id = $3)
          AND ($3::int IS NULL OR c.grade_id = $3)
        LIMIT 1
      `,
      [examId, classId, gradeId],
    );

    if (examResult.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const exam = examResult.rows[0];
    await settleStudentAway(pool, examId, userId, "return");
    const sessionResult = await pool.query(
      `
        SELECT
          id AS attempt_id,
          start_at,
          COALESCE(violation_count, 0) AS violation_count,
          COALESCE(violation_baseline, 0) AS violation_baseline,
          $3::int as duration_minutes,
          (start_at + ($3::int * INTERVAL '1 minute')) as end_at,
          GREATEST(
            0,
            FLOOR(
              EXTRACT(
                EPOCH FROM (
                  (start_at + ($3::int * INTERVAL '1 minute')) - NOW()
                )
              )
            )::int
          ) as remaining_seconds,
          status
        FROM cbt.c_exam_attendance
        WHERE exam_id = $1 AND student_id = $2
        LIMIT 1
      `,
      [examId, userId, exam.duration_minutes],
    );
    const session = sessionResult.rows[0] || null;
    if (!session) {
      return res.status(403).json({
        status: "belum_masuk",
        message: "Anda belum masuk ujian. Silakan masukkan token terlebih dahulu.",
      });
    }
    const normalizedSessionStatus = normalizeAttendanceStatus(session.status);
    if (normalizedSessionStatus !== "mengerjakan") {
      return res.status(403).json({
        status: normalizedSessionStatus,
        message:
          normalizedSessionStatus === "selesai"
            ? "Ujian sudah selesai dikerjakan."
            : "Status ujian tidak mengizinkan akses soal.",
      });
    }
    exam.session = session;
    const questionResult = await pool.query(
      `
        SELECT
          q.id,
          q.q_type,
          q.bloom_level,
          q.content,
          q.score_point,
          q.media_url,
          q.audio_url,
          q.group_id,
          q.group_order,
          qg.title AS group_title,
          COALESCE(qg.stimulus, '') AS group_stimulus
        FROM cbt.c_question q
        LEFT JOIN cbt.c_question_group qg ON qg.id = q.group_id
        WHERE q.bank_id = $1
        ORDER BY COALESCE(qg.order_no, q.id), COALESCE(q.group_order, 0), q.id
      `,
      [exam.bank_id],
    );

    let questions = questionResult.rows;
    if (questions.length > 0) {
      const questionIds = questions.map((q) => q.id);
      const optionsResult = await pool.query(
        `
          SELECT id, question_id, label, content, media_url, score_point
          FROM cbt.c_question_options
          WHERE question_id = ANY($1::int[])
          ORDER BY id ASC
        `,
        [questionIds],
      );
      const options = optionsResult.rows;
      questions.forEach((question) => {
        // Kunci jawaban tidak boleh sampai ke siswa: is_correct tidak diambil,
        // dan opsi esai/isian singkat (daftar jawaban yang diterima) tidak dikirim.
        const questionOptions = STUDENT_TEXT_ANSWER_TYPES.includes(question.q_type)
          ? []
          : options.filter((opt) => opt.question_id === question.id);
        if (question.q_type === 6) {
          // Premis tanpa pasangannya; pasangan diacak dengan id samaran.
          question.options = questionOptions.map(({ id, question_id, label }) => ({
            id,
            question_id,
            label,
          }));
          question.right_options = shuffleArray(
            questionOptions.map((opt) => ({
              id: studentMatchToken(examId, userId, opt.id),
              content: opt.content,
            })),
          );
        } else if (isStatementTrueFalse(question, questionOptions)) {
          // Pernyataan Benar/Salah: siswa memilih Benar atau Salah per pernyataan.
          question.tf_mode = "statements";
          question.options = questionOptions.map(
            ({ id, question_id, content, media_url, score_point }) => ({
              id,
              question_id,
              content,
              media_url,
              score_point: Number(score_point) || 0,
            }),
          );
        } else {
          question.options = questionOptions.map(
            ({ score_point: _unused, ...option }) => option,
          );
        }
      });
    }

    if (exam.is_shuffle && questions.length > 1) {
      const savedResult = await pool.query(
        `
          SELECT question_order
          FROM cbt.c_exam_attendance
          WHERE exam_id = $1 AND student_id = $2
          LIMIT 1
        `,
        [examId, userId],
      );
      const savedOrder = parseSavedQuestionOrder(
        savedResult.rows[0]?.question_order,
      );
      const restored = restoreQuestionOrder(questions, savedOrder);
      if (restored) {
        questions = restored;
      } else {
        const generated = shuffleArray(groupQuestionsIntoBlocks(questions)).flat();
        const generatedIds = generated.map((question) => question.id);
        const claim = await pool.query(
          `
            UPDATE cbt.c_exam_attendance
            SET question_order = $3::jsonb, updated_at = NOW()
            WHERE exam_id = $1
              AND student_id = $2
              AND question_order IS NULL
            RETURNING question_order
          `,
          [examId, userId, JSON.stringify(generatedIds)],
        );
        if (claim.rowCount > 0) {
          questions = generated;
        } else {
          const reread = await pool.query(
            `
              SELECT question_order
              FROM cbt.c_exam_attendance
              WHERE exam_id = $1 AND student_id = $2
              LIMIT 1
            `,
            [examId, userId],
          );
          const restoredAgain = restoreQuestionOrder(
            questions,
            parseSavedQuestionOrder(reread.rows[0]?.question_order),
          );
          if (restoredAgain) {
            questions = restoredAgain;
          } else {
            await pool.query(
              `
                UPDATE cbt.c_exam_attendance
                SET question_order = $3::jsonb, updated_at = NOW()
                WHERE exam_id = $1 AND student_id = $2
              `,
              [examId, userId, JSON.stringify(generatedIds)],
            );
            questions = generated;
          }
        }
      }
    }

    questions = annotateQuestionGroups(questions);

    return res.json({ exam, questions });
  }),
);

// 2.7.1 GET Student Answers for Exam
router.get(
  "/student-exams/:exam_id/answers",
  authorize("student"),
  withQuery(async (req, res, pool) => {
    const userId = req.user.id;
    const examId = parseInt(req.params.exam_id, 10);

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const attendanceResult = await pool.query(
      `
        SELECT status
        FROM cbt.c_exam_attendance
        WHERE exam_id = $1 AND student_id = $2
        LIMIT 1
      `,
      [examId, userId],
    );

    if (attendanceResult.rowCount === 0) {
      return res.status(403).json({
        status: "belum_masuk",
        message: "Anda belum masuk ujian. Silakan masukkan token.",
      });
    }

    await ensureExamSecuritySchema();
    const answerResult = await pool.query(
      `
        SELECT sa.question_id, sa.answer_json, sa.is_doubt, sa.client_seq, q.q_type
        FROM cbt.c_student_answer sa
        LEFT JOIN cbt.c_question q ON q.id = sa.question_id
        WHERE sa.exam_id = $1 AND sa.student_id = $2
        ORDER BY sa.question_id ASC
      `,
      [examId, userId],
    );

    const data = answerResult.rows.map(({ q_type, ...row }) =>
      Number(q_type) === 6
        ? {
            ...row,
            answer_json: presentStudentMatchAnswer({
              answer: row.answer_json,
              examId,
              studentId: userId,
            }),
          }
        : row,
    );

    return res.json({ data });
  }),
);

// ---------------------------------------------------------------------------
// Penyimpanan jawaban siswa
// ---------------------------------------------------------------------------
// Batas waktu ditegakkan server: jawaban diterima sampai start_at + durasi +
// ANSWER_GRACE_SECONDS. Masa tenggang menampung jawaban terakhir yang
// terkirim lambat karena koneksi. Sesudahnya, atau setelah ujian ditutup,
// jawaban dari perangkat disimpan sebagai jawaban susulan
// (cbt.c_student_answer_late) dan baru dinilai bila guru menerimanya.
const ANSWER_GRACE_SECONDS = 120;
const ANSWER_BATCH_LIMIT = 300;

/** Sesi ujian siswa + apakah waktunya (termasuk masa tenggang) sudah lewat. */
const readStudentAttempt = async (db, examId, studentId, { lock = false } = {}) => {
  const result = await db.query(
    `
      SELECT
        a.id,
        a.status,
        (
          a.start_at IS NOT NULL
          AND COALESCE(e.duration_minutes, 0) > 0
          AND NOW() > a.start_at
            + (e.duration_minutes * INTERVAL '1 minute')
            + ($3::int * INTERVAL '1 second')
        ) AS expired
      FROM cbt.c_exam_attendance a
      JOIN cbt.c_exam e ON e.id = a.exam_id
      WHERE a.exam_id = $1 AND a.student_id = $2
      LIMIT 1
      ${lock ? "FOR UPDATE OF a" : ""}
    `,
    [examId, studentId, ANSWER_GRACE_SECONDS],
  );
  const row = result.rows[0];
  if (!row) return null;
  return { ...row, status: normalizeAttendanceStatus(row.status) };
};

const parseClientSeq = (value) => {
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
};

const parseClientTime = (value) => {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

/**
 * [{ question_id, answer?, is_doubt?, seq?, answered_at? }] → item tervalidasi.
 * Satu soal muncul sekali (yang seq-nya paling besar).
 */
const normalizeAnswerItems = (rawItems) => {
  if (rawItems === undefined || rawItems === null) return { items: [] };
  if (!Array.isArray(rawItems)) {
    return { error: "Daftar jawaban tidak valid" };
  }
  if (rawItems.length > ANSWER_BATCH_LIMIT) {
    return { error: `Maksimal ${ANSWER_BATCH_LIMIT} jawaban per kiriman` };
  }
  const latest = new Map();
  rawItems.forEach((raw) => {
    if (!raw || typeof raw !== "object") return;
    const questionId = parseInt(raw.question_id, 10);
    if (!Number.isInteger(questionId)) return;
    const hasAnswer = Object.prototype.hasOwnProperty.call(raw, "answer");
    const hasDoubt = Object.prototype.hasOwnProperty.call(raw, "is_doubt");
    if (!hasAnswer && !hasDoubt) return;
    const item = {
      questionId,
      hasAnswer,
      answer: hasAnswer ? (raw.answer ?? null) : undefined,
      hasDoubt,
      isDoubt: Boolean(raw.is_doubt),
      seq: parseClientSeq(raw.seq),
      answeredAt: parseClientTime(raw.answered_at),
    };
    const previous = latest.get(questionId);
    if (!previous || (item.seq ?? 0) >= (previous.seq ?? 0)) {
      latest.set(questionId, item);
    }
  });
  return { items: [...latest.values()] };
};

/** Soal milik ujian + opsi yang dibutuhkan untuk menilai otomatis. */
const loadAnswerQuestions = async (db, examId, questionIds) => {
  const ids = [...new Set(questionIds)].filter(Number.isInteger);
  if (!ids.length) return new Map();
  const questionResult = await db.query(
    `
      SELECT q.id, q.q_type, q.score_point
      FROM cbt.c_question q
      JOIN cbt.c_exam e ON e.bank_id = q.bank_id
      WHERE e.id = $1 AND q.id = ANY($2::int[])
    `,
    [examId, ids],
  );
  const questions = new Map(
    questionResult.rows.map((row) => [row.id, { ...row, options: [] }]),
  );
  const withOptions = questionResult.rows
    .filter((row) => [5, 6].includes(Number(row.q_type)))
    .map((row) => row.id);
  if (withOptions.length) {
    const optionResult = await db.query(
      `
        SELECT id, question_id, is_correct, score_point
        FROM cbt.c_question_options
        WHERE question_id = ANY($1::int[])
        ORDER BY id ASC
      `,
      [withOptions],
    );
    optionResult.rows.forEach((option) => {
      questions.get(option.question_id)?.options.push(option);
    });
  }
  return questions;
};

/** Jawaban dari siswa → bentuk yang disimpan + nilai otomatis (PG kompleks). */
const prepareStudentAnswer = ({ question, answer, examId, studentId }) => {
  const qType = Number(question.q_type);
  if (qType === 6) {
    const optionIds = question.options.map((option) => option.id);
    const storedAnswer = resolveStudentMatchAnswer({
      answer,
      optionIds,
      examId,
      studentId,
    });
    return {
      storedAnswer,
      autoScore: getMatchAutoScore({
        answerValue: storedAnswer,
        maxPoints: question.score_point,
        totalItems: optionIds.length,
      }).score,
    };
  }
  if (qType === 5 && isStatementTrueFalse(question, question.options)) {
    const storedAnswer = sanitizeStatementAnswer(
      answer,
      question.options.map((option) => option.id),
    );
    return {
      storedAnswer,
      autoScore: scoreStatementAnswer(question.options, storedAnswer).score,
    };
  }
  return { storedAnswer: answer, autoScore: null };
};

/**
 * Simpan satu jawaban. seq dari perangkat: baris hanya diperbarui bila seq
 * lebih besar dari yang tersimpan (kiriman lama/ganda tidak menimpa yang
 * baru). Tanpa seq (klien lama) selalu menimpa. true = tersimpan.
 */
const upsertStudentAnswer = async (
  db,
  {
    examId,
    studentId,
    questionId,
    hasAnswer,
    storedAnswer,
    hasDoubt,
    isDoubt,
    autoScore,
    seq = null,
  },
) => {
  const fields = ["exam_id", "student_id", "question_id", "client_seq"];
  const values = [examId, studentId, questionId, seq];
  const placeholders = ["$1", "$2", "$3", "$4::bigint"];
  const updateSet = ["client_seq = COALESCE(EXCLUDED.client_seq, sa.client_seq)"];

  if (hasAnswer) {
    fields.push("answer_json");
    values.push(JSON.stringify(storedAnswer ?? null));
    placeholders.push(`$${values.length}::jsonb`);
    updateSet.push("answer_json = EXCLUDED.answer_json");
  }
  if (hasDoubt) {
    fields.push("is_doubt");
    values.push(Boolean(isDoubt));
    placeholders.push(`$${values.length}`);
    updateSet.push("is_doubt = EXCLUDED.is_doubt");
  }
  if (hasAnswer && autoScore !== null && autoScore !== undefined) {
    fields.push("score_obtained");
    values.push(autoScore);
    placeholders.push(`$${values.length}`);
    updateSet.push("score_obtained = EXCLUDED.score_obtained");
  }
  updateSet.push("updated_at = NOW()");

  const result = await db.query(
    `
      INSERT INTO cbt.c_student_answer AS sa (${fields.join(", ")})
      VALUES (${placeholders.join(", ")})
      ON CONFLICT (exam_id, student_id, question_id)
      DO UPDATE SET ${updateSet.join(", ")}
      WHERE EXCLUDED.client_seq IS NULL
         OR sa.client_seq IS NULL
         OR sa.client_seq < EXCLUDED.client_seq
      RETURNING sa.id
    `,
    values,
  );
  return result.rowCount > 0;
};

const isEmptyAnswerJson = (value) =>
  value === null ||
  value === undefined ||
  value === "" ||
  (Array.isArray(value) && value.length === 0) ||
  (typeof value === "object" && !Array.isArray(value) && Object.keys(value).length === 0);

const stableAnswerJson = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableAnswerJson).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableAnswerJson(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
};

const isSameAnswerJson = (a, b) =>
  (isEmptyAnswerJson(a) && isEmptyAnswerJson(b)) ||
  stableAnswerJson(a) === stableAnswerJson(b);

/**
 * Terapkan sekumpulan jawaban.
 * mode "save": langsung ke c_student_answer.
 * mode "late": ke c_student_answer_late (bila berbeda dari jawaban tersimpan).
 * Hasil per soal: saved | stale (server punya yang lebih baru) | unchanged |
 * late | invalid (soal bukan milik ujian ini).
 */
const applyStudentAnswers = async (
  db,
  { examId, studentId, attemptId = null, items, mode, source = "late" },
) => {
  const questions = await loadAnswerQuestions(
    db,
    examId,
    items.map((item) => item.questionId),
  );
  const current = new Map();
  if (mode === "late" && items.length) {
    const currentResult = await db.query(
      `
        SELECT question_id, answer_json
        FROM cbt.c_student_answer
        WHERE exam_id = $1 AND student_id = $2 AND question_id = ANY($3::int[])
      `,
      [examId, studentId, items.map((item) => item.questionId)],
    );
    currentResult.rows.forEach((row) => current.set(row.question_id, row.answer_json));
  }

  const counts = { saved: 0, stale: 0, unchanged: 0, late: 0, invalid: 0 };
  const results = [];
  for (const item of items) {
    const question = questions.get(item.questionId);
    let result;
    if (!question) {
      result = "invalid";
    } else {
      const { storedAnswer, autoScore } = item.hasAnswer
        ? prepareStudentAnswer({ question, answer: item.answer, examId, studentId })
        : { storedAnswer: undefined, autoScore: null };

      if (mode === "save") {
        const applied = await upsertStudentAnswer(db, {
          examId,
          studentId,
          questionId: item.questionId,
          hasAnswer: item.hasAnswer,
          storedAnswer,
          hasDoubt: item.hasDoubt,
          isDoubt: item.isDoubt,
          autoScore,
          seq: item.seq,
        });
        result = applied ? "saved" : "stale";
      } else if (
        !item.hasAnswer ||
        isSameAnswerJson(current.get(item.questionId), storedAnswer)
      ) {
        result = "unchanged";
      } else {
        await db.query(
          `
            INSERT INTO cbt.c_student_answer_late
              (exam_id, student_id, question_id, attempt_id, answer_json,
               score_obtained, client_seq, answered_at, source)
            VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9)
            ON CONFLICT (exam_id, student_id, question_id, client_seq) DO NOTHING
          `,
          [
            examId,
            studentId,
            item.questionId,
            attemptId,
            JSON.stringify(storedAnswer ?? null),
            autoScore,
            item.seq ?? 0,
            item.answeredAt,
            source,
          ],
        );
        result = "late";
      }
    }
    counts[result] += 1;
    results.push({ question_id: item.questionId, seq: item.seq, result });
  }
  return { results, counts };
};

/** attempt_id dari klien yang tidak cocok dengan sesi sekarang (diulang pengawas). */
const attemptChangedResponse = (res, attempt) =>
  res.status(409).json({
    status: "attempt_changed",
    attempt_id: attempt.id,
    message:
      "Sesi ujian ini sudah diulang oleh pengawas. Jawaban dari sesi sebelumnya tidak dikirim.",
  });

const readClientAttemptId = (body) => {
  const parsed = parseInt(body?.attempt_id, 10);
  return Number.isInteger(parsed) ? parsed : null;
};

// 2.7.2 POST Student Answer (Autosave, satu soal)
// Dipertahankan untuk halaman ujian versi lama; halaman sekarang memakai
// /answers/batch.
router.post(
  "/student-exams/:exam_id/answers",
  authorize("student"),
  withQuery(async (req, res, pool) => {
    const userId = req.user.id;
    const examId = parseInt(req.params.exam_id, 10);
    const { question_id, answer, is_doubt } = req.body || {};

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const questionId = parseInt(question_id, 10);
    if (!Number.isInteger(questionId)) {
      return res.status(400).json({ message: "Question ID tidak valid" });
    }

    const hasAnswer = Object.prototype.hasOwnProperty.call(req.body, "answer");
    const hasDoubt = Object.prototype.hasOwnProperty.call(req.body, "is_doubt");
    if (!hasAnswer && !hasDoubt) {
      return res.status(400).json({ message: "Data jawaban belum diisi" });
    }

    await ensureExamSecuritySchema();
    await recordAwayViolationIfDue(pool, examId, userId);

    const attempt = await readStudentAttempt(pool, examId, userId);
    if (!attempt) {
      return res.status(403).json({
        status: "belum_masuk",
        message: "Anda belum masuk ujian. Silakan masukkan token.",
      });
    }
    if (attempt.status !== "mengerjakan") {
      return res.status(403).json({
        status: attempt.status,
        message: "Status ujian tidak mengizinkan penyimpanan jawaban.",
      });
    }
    if (attempt.expired) {
      return res.status(403).json({
        status: "waktu_habis",
        message: "Waktu ujian sudah habis.",
      });
    }

    const questions = await loadAnswerQuestions(pool, examId, [questionId]);
    const question = questions.get(questionId);
    if (!question) {
      return res.status(404).json({ message: "Soal tidak ditemukan" });
    }

    const { storedAnswer, autoScore } = hasAnswer
      ? prepareStudentAnswer({ question, answer, examId, studentId: userId })
      : { storedAnswer: undefined, autoScore: null };

    await upsertStudentAnswer(pool, {
      examId,
      studentId: userId,
      questionId,
      hasAnswer,
      storedAnswer,
      hasDoubt,
      isDoubt: is_doubt,
      autoScore,
    });

    return res.json({ message: "Jawaban disimpan" });
  }),
);

// 2.7.2b POST Jawaban siswa (banyak soal sekaligus)
// { attempt_id, answers: [{ question_id, answer?, is_doubt?, seq, answered_at }] }
// Halaman ujian mengirim semua jawaban yang tertunda di perangkat dalam satu
// permintaan. 409 attempt_changed: sesi diulang pengawas, salinan di
// perangkat milik sesi lama. 403: status tidak mengizinkan (dikeluarkan,
// menunggu izin), coba lagi setelah masuk ulang.
router.post(
  "/student-exams/:exam_id/answers/batch",
  authorize("student"),
  withTransaction(async (req, res, client) => {
    const userId = req.user.id;
    const examId = parseInt(req.params.exam_id, 10);
    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const { items, error } = normalizeAnswerItems(req.body?.answers);
    if (error) return res.status(400).json({ message: error });

    await ensureExamSecuritySchema();
    const attempt = await readStudentAttempt(client, examId, userId, { lock: true });
    if (!attempt) {
      return res.status(403).json({
        status: "belum_masuk",
        message: "Anda belum masuk ujian. Silakan masukkan token.",
      });
    }
    const clientAttemptId = readClientAttemptId(req.body);
    if (clientAttemptId !== null && clientAttemptId !== attempt.id) {
      return attemptChangedResponse(res, attempt);
    }

    let mode;
    if (attempt.status === "mengerjakan" && !attempt.expired) mode = "save";
    else if (attempt.status === "mengerjakan" || attempt.status === "selesai") {
      mode = "late";
    } else {
      return res.status(403).json({
        status: attempt.status,
        message: "Status ujian tidak mengizinkan penyimpanan jawaban.",
      });
    }

    const { results, counts } = await applyStudentAnswers(client, {
      examId,
      studentId: userId,
      attemptId: attempt.id,
      items,
      mode,
    });

    return res.json({ attempt_id: attempt.id, mode, results, counts });
  }),
);

// 2.8 POST Student finish exam
// leave / return / expire. Dipakai web dan aplikasi
// (POST /api/cbt/mobile/exams/:id/violation, mobile/docs/RANCANGAN.md §4.7).
export const recordStudentExamAway = async (
  req,
  res,
  pool,
  { exam_id, action: rawAction, reason, platform, away_seconds } = {},
) => {
  const userId = req.user.id;
  const examId = parseInt(exam_id, 10);
  const action = String(rawAction || "").trim();

  if (!Number.isInteger(examId)) {
    return res.status(400).json({ message: "Exam ID tidak valid" });
  }

  if (!["leave", "return", "expire"].includes(action)) {
    return res.status(400).json({ message: "Aksi pelanggaran tidak valid" });
  }

  await ensureExamSecuritySchema();
  const current = await readViolationState(pool, examId, userId);

  if (!current) {
    return res.status(403).json({
      status: "belum_masuk",
      message: "Anda belum masuk ujian. Silakan masukkan token.",
    });
  }

  const currentStatus = normalizeAttendanceStatus(current.status);

  if (currentStatus === "selesai") {
    return res.status(403).json({
      status: "selesai",
      message: "Ujian sudah selesai dikerjakan.",
    });
  }

  if (currentStatus === "pelanggaran") {
    return res.json({
      message: "Status pelanggaran sudah tercatat.",
      ...presentViolationState(current, false),
    });
  }

  if (currentStatus !== "mengerjakan") {
    return res.status(403).json({
      status: currentStatus,
      message: "Status ujian tidak mengizinkan pencatatan pelanggaran.",
    });
  }

  const settled = await settleStudentAway(pool, examId, userId, action, {
    reason,
    platform,
    userAgent: req.headers["user-agent"],
    clientAwaySeconds:
      away_seconds === undefined || away_seconds === null ? undefined : away_seconds,
  });
  return res.json({
    message: settled?.recorded
      ? "Pelanggaran ujian tercatat."
      : "Status kehadiran ujian diperbarui.",
    ...settled,
  });
};

router.post(
  "/student-exams/:exam_id/violation",
  authorize("student"),
  withQuery((req, res, pool) =>
    recordStudentExamAway(req, res, pool, {
      exam_id: req.params.exam_id,
      action: req.body?.action,
      reason: req.body?.reason,
      away_seconds: req.body?.away_seconds,
      platform: "web",
    }),
  ),
);

// 2.7.3 POST Kualitas koneksi siswa (dikirim berkala dari halaman ujian).
// Klien mengukur waktu bolak-balik permintaan sebelumnya; pengawas melihatnya
// di tab Kehadiran.
const NETWORK_QUALITIES = new Set(["kuat", "sedang", "lemah", "buruk", "offline"]);

router.post(
  "/student-exams/:exam_id/network",
  authorize("student"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }
    const rawRtt = parseInt(req.body?.rtt_ms, 10);
    const rtt = Number.isInteger(rawRtt) && rawRtt >= 0 ? Math.min(rawRtt, 600000) : null;
    const rawQuality = String(req.body?.quality || "").trim().toLowerCase();
    const quality = NETWORK_QUALITIES.has(rawQuality) ? rawQuality : null;
    // Jawaban yang belum sampai ke server (antrean di perangkat siswa).
    const rawPending = parseInt(req.body?.pending_answers, 10);
    const pending =
      Number.isInteger(rawPending) && rawPending >= 0 ? Math.min(rawPending, 10000) : null;

    await ensureExamSecuritySchema();
    await pool.query(
      `
        UPDATE cbt.c_exam_attendance
        SET net_rtt_ms = $3,
            net_quality = $4,
            net_pending_answers = $5,
            net_updated_at = NOW()
        WHERE exam_id = $1 AND student_id = $2 AND status = 'mengerjakan'
      `,
      [examId, req.user.id, rtt, quality, pending],
    );

    return res.json({ ok: true, server_time: Date.now() });
  }),
);

// 2.8 POST Student finish exam
// { attempt_id?, answers?: [...] } — jawaban yang masih tertunda di perangkat
// ikut dikirim, lalu ujian ditutup dalam satu transaksi: tidak ada keadaan
// "ujian sudah ditutup tetapi jawaban terakhir belum masuk". Jawaban yang
// tiba setelah waktu + masa tenggang menjadi jawaban susulan.
router.post(
  "/student-exams/:exam_id/finish",
  authorize("student"),
  withTransaction(async (req, res, client) => {
    const userId = req.user.id;
    const examId = parseInt(req.params.exam_id, 10);

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const { items, error } = normalizeAnswerItems(req.body?.answers);
    if (error) return res.status(400).json({ message: error });

    await ensureExamSecuritySchema();
    const attempt = await readStudentAttempt(client, examId, userId, { lock: true });
    if (!attempt) {
      return res.status(403).json({
        status: "belum_masuk",
        message: "Anda belum masuk ujian. Silakan masukkan token.",
      });
    }
    const clientAttemptId = readClientAttemptId(req.body);
    if (clientAttemptId !== null && clientAttemptId !== attempt.id) {
      return attemptChangedResponse(res, attempt);
    }
    if (attempt.status === "pelanggaran") {
      return res.status(403).json({
        status: "pelanggaran",
        message: "Status ujian Anda pelanggaran.",
      });
    }

    const mode =
      attempt.status === "mengerjakan" && !attempt.expired ? "save" : "late";
    const { results, counts } = items.length
      ? await applyStudentAnswers(client, {
          examId,
          studentId: userId,
          attemptId: attempt.id,
          items,
          mode,
        })
      : { results: [], counts: {} };

    const alreadyFinished = attempt.status === "selesai";
    if (!alreadyFinished) {
      await client.query(
        `
          UPDATE cbt.c_exam_attendance
          SET status = 'selesai',
              net_pending_answers = NULL,
              updated_at = NOW()
          WHERE exam_id = $1 AND student_id = $2
        `,
        [examId, userId],
      );
      await closeOpenAwayLog(client, examId, userId);
    }

    return res.json({
      message: alreadyFinished ? "Ujian sudah selesai." : "Ujian selesai.",
      attempt_id: attempt.id,
      results,
      counts,
    });
  }),
);

// 2.9 GET Exam Attendance (Teacher/Admin)
router.get(
  "/exam-attendance/:exam_id",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    await ensureExamSecuritySchema();

    const examCheck = await pool.query(
      `
        SELECT e.id, e.duration_minutes, e.token, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const rosterPeriodeId = await getActivePeriodeId(
      pool,
      examOwner.homebase_id || user.homebase_id,
    );

    const attendanceResult = await pool.query(
      `
        WITH ${STUDENT_CLASS_CTE},
        violation_reason_counts AS (
          SELECT student_id, reason, COUNT(*)::int AS total
          FROM cbt.c_exam_violation_log
          WHERE exam_id = $1 AND counted = true
          GROUP BY student_id, reason
        ),
        violation_summary AS (
          SELECT student_id, jsonb_object_agg(reason, total) AS reasons
          FROM violation_reason_counts
          GROUP BY student_id
        ),
        last_violation AS (
          SELECT DISTINCT ON (student_id)
            student_id,
            reason,
            platform,
            to_char(started_at AT TIME ZONE 'Asia/Jakarta', 'HH24:MI:SS') AS at_time
          FROM cbt.c_exam_violation_log
          WHERE exam_id = $1 AND counted = true
          ORDER BY student_id, started_at DESC
        ),
        answer_counts AS (
          SELECT sa.student_id, COUNT(*)::int AS total
          FROM cbt.c_student_answer sa
          WHERE sa.exam_id = $1
            AND sa.answer_json IS NOT NULL
            AND sa.answer_json NOT IN ('null'::jsonb, '""'::jsonb, '[]'::jsonb, '{}'::jsonb)
          GROUP BY sa.student_id
        ),
        late_counts AS (
          SELECT student_id, COUNT(*)::int AS total
          FROM cbt.c_student_answer_late
          WHERE exam_id = $1 AND decision IS NULL
          GROUP BY student_id
        )
        SELECT
          sc.user_id as id,
          sc.nis,
          sc.full_name as name,
          c.name as class_name,
          COALESCE(a.ip_address, '-') as ip,
          COALESCE(
            CASE
              WHEN a.browser IS NULL THEN '-'
              WHEN a.browser ILIKE '%Edg/%' THEN
                'Edge ' || COALESCE((regexp_match(a.browser, 'Edg/([0-9\\.]+)'))[1], '')
              WHEN a.browser ILIKE '%OPR/%' THEN
                'Opera ' || COALESCE((regexp_match(a.browser, 'OPR/([0-9\\.]+)'))[1], '')
              WHEN a.browser ILIKE '%Chrome/%' THEN
                'Chrome ' || COALESCE((regexp_match(a.browser, 'Chrome/([0-9\\.]+)'))[1], '')
              WHEN a.browser ILIKE '%Firefox/%' THEN
                'Firefox ' || COALESCE((regexp_match(a.browser, 'Firefox/([0-9\\.]+)'))[1], '')
              WHEN a.browser ILIKE '%Safari/%' THEN
                'Safari ' || COALESCE((regexp_match(a.browser, 'Version/([0-9\\.]+)'))[1], '')
              ELSE a.browser
            END,
            '-'
          ) as browser,
          COALESCE(
            to_char(a.start_at AT TIME ZONE 'Asia/Jakarta', 'DD Mon YYYY, HH24:MI'),
            '-'
          ) as start_at,
          COALESCE(a.status, 'belum_masuk') as status,
          COALESCE(a.violation_count, 0) as violation_count,
          CASE
            WHEN a.status = 'mengerjakan' AND a.away_started_at IS NOT NULL
              THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - a.away_started_at))))::int
          END AS away_seconds,
          CASE
            WHEN a.status = 'mengerjakan' AND a.away_started_at IS NOT NULL
              THEN COALESCE(a.away_reason, 'unknown')
          END AS away_reason,
          COALESCE(vs.reasons, '{}'::jsonb) AS violation_reasons,
          lv.reason AS last_violation_reason,
          lv.platform AS last_violation_platform,
          lv.at_time AS last_violation_at,
          COALESCE(ac.total, 0) AS answered_count,
          CASE WHEN a.status = 'mengerjakan' THEN a.net_quality END AS net_quality,
          CASE WHEN a.status = 'mengerjakan' THEN a.net_rtt_ms END AS net_rtt_ms,
          CASE WHEN a.status = 'mengerjakan' THEN a.net_pending_answers END AS pending_answers,
          COALESCE(lc.total, 0) AS late_answers,
          CASE
            WHEN a.status = 'mengerjakan' AND a.net_updated_at IS NOT NULL
              THEN GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - a.net_updated_at))))::int
          END AS net_age_seconds
        FROM cbt.c_exam_class ec
        JOIN a_class c ON c.id = ec.class_id
        JOIN student_class sc ON sc.class_id = c.id
        LEFT JOIN cbt.c_exam_attendance a
          ON a.exam_id = ec.exam_id AND a.student_id = sc.user_id
        LEFT JOIN violation_summary vs ON vs.student_id = sc.user_id
        LEFT JOIN last_violation lv ON lv.student_id = sc.user_id
        LEFT JOIN answer_counts ac ON ac.student_id = sc.user_id
        LEFT JOIN late_counts lc ON lc.student_id = sc.user_id
        WHERE ec.exam_id = $1
        ORDER BY c.name ASC, sc.full_name ASC
      `,
      [examId, rosterPeriodeId],
    );

    const questionCountResult = await pool.query(
      `
        SELECT COUNT(q.id)::int AS total
        FROM cbt.c_exam e
        JOIN cbt.c_question q ON q.bank_id = e.bank_id
        WHERE e.id = $1
      `,
      [examId],
    );

    return res.json({
      data: attendanceResult.rows.map((row) => ({
        ...row,
        status: normalizeAttendanceStatus(row.status),
      })),
      duration_minutes: examOwner.duration_minutes,
      token: examOwner.token || "",
      total_questions: questionCountResult.rows[0]?.total || 0,
    });
  }),
);

// 2.9.0a GET Student Violation History (Teacher/Admin)
// Semua kejadian keluar layar ujian seorang siswa, termasuk yang kembali dalam
// masa tenggang (counted = false).
router.get(
  "/exam-attendance/:exam_id/student/:student_id/violations",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId) || !Number.isInteger(studentId)) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    await ensureExamSecuritySchema();

    const logResult = await pool.query(
      `
        SELECT
          id,
          reason,
          platform,
          user_agent,
          counted,
          (ended_at IS NULL) AS is_open,
          to_char(started_at AT TIME ZONE 'Asia/Jakarta', 'DD Mon YYYY') AS started_date,
          to_char(started_at AT TIME ZONE 'Asia/Jakarta', 'HH24:MI:SS') AS started_time,
          to_char(ended_at AT TIME ZONE 'Asia/Jakarta', 'HH24:MI:SS') AS ended_time,
          GREATEST(
            0,
            FLOOR(EXTRACT(EPOCH FROM (COALESCE(ended_at, NOW()) - started_at)))
          )::int AS duration_seconds
        FROM cbt.c_exam_violation_log
        WHERE exam_id = $1 AND student_id = $2
        ORDER BY started_at DESC
        LIMIT 200
      `,
      [examId, studentId],
    );

    return res.json({ data: logResult.rows });
  }),
);

// 2.9.0 PUT Allow Student Exam (Teacher/Admin)
router.put(
  "/exam-attendance/:exam_id/student/:student_id/allow",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    // Skema disiapkan sebelum transaksi ini mengunci tabel (lihat repeat).
    await ensureExamSecuritySchema();
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const { question_id } = req.body || {};
    const user = req.user;

    if (!Number.isInteger(examId) || !Number.isInteger(studentId)) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const examCheck = await client.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    await ensureExamSecuritySchema();
    const allowStatus = await getAllowAttendanceStatus(client);
    const attendanceResult = await client.query(
      `
        UPDATE cbt.c_exam_attendance
        SET status = $3,
            violation_baseline = COALESCE(violation_count, 0),
            away_started_at = NULL,
            away_counted = false,
            away_reason = NULL,
            updated_at = NOW()
        WHERE exam_id = $1 AND student_id = $2
        RETURNING id
      `,
      [examId, studentId, allowStatus],
    );

    if (attendanceResult.rowCount === 0) {
      return res.status(404).json({ message: "Log ujian tidak ditemukan" });
    }
    await closeOpenAwayLog(client, examId, studentId);

    const questionId = parseInt(question_id, 10);
    if (Number.isInteger(questionId)) {
      await client.query(
        `
          DELETE FROM cbt.c_student_answer
          WHERE exam_id = $1 AND student_id = $2 AND question_id = $3
        `,
        [examId, studentId, questionId],
      );
    }

    return res.json({ message: "Siswa diizinkan mengikuti ujian" });
  }),
);

// 2.9.0.1 DELETE Repeat Student Exam (Teacher/Admin)
router.delete(
  "/exam-attendance/:exam_id/student/:student_id/repeat",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    // Skema disiapkan (ALTER/CREATE lewat koneksi lain) sebelum transaksi ini
    // mengunci tabel, agar keduanya tidak saling menunggu.
    await ensureExamSecuritySchema();
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId) || !Number.isInteger(studentId)) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const examCheck = await client.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    await client.query(
      `
        DELETE FROM cbt.c_student_answer
        WHERE exam_id = $1 AND student_id = $2
      `,
      [examId, studentId],
    );
    await client.query(
      `
        DELETE FROM cbt.c_student_answer_late
        WHERE exam_id = $1 AND student_id = $2
      `,
      [examId, studentId],
    );

    const deleteAttendance = await client.query(
      `
        DELETE FROM cbt.c_exam_attendance
        WHERE exam_id = $1 AND student_id = $2
      `,
      [examId, studentId],
    );

    if (deleteAttendance.rowCount === 0) {
      return res.status(404).json({ message: "Log ujian tidak ditemukan" });
    }

    // Riwayat pelanggaran ikut dihapus agar sejalan dengan violation_count
    // yang kembali ke 0 di sesi baru.
    await ensureExamSecuritySchema();
    await client.query(
      `
        DELETE FROM cbt.c_exam_violation_log
        WHERE exam_id = $1 AND student_id = $2
      `,
      [examId, studentId],
    );

    return res.json({ message: "Ujian diulang untuk siswa" });
  }),
);

// 2.9.0.2 PUT Finish Student Exam (Teacher/Admin)
router.put(
  "/exam-attendance/:exam_id/student/:student_id/finish",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId) || !Number.isInteger(studentId)) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    await ensureExamSecuritySchema();
    const updateResult = await pool.query(
      `
        UPDATE cbt.c_exam_attendance
        SET status = 'selesai', net_pending_answers = NULL, updated_at = NOW()
        WHERE exam_id = $1 AND student_id = $2
      `,
      [examId, studentId],
    );

    if (updateResult.rowCount === 0) {
      return res.status(404).json({ message: "Log ujian tidak ditemukan" });
    }
    await ensureExamSecuritySchema();
    await closeOpenAwayLog(pool, examId, studentId);

    return res.json({ message: "Ujian diselesaikan" });
  }),
);

// ---------------------------------------------------------------------------
// Jawaban susulan (Teacher/Admin)
// ---------------------------------------------------------------------------
// Jawaban dari perangkat siswa yang tiba setelah waktu ujian + masa tenggang
// habis atau setelah ujian ditutup, serta jawaban dari file cadangan yang
// diimpor pengawas. Tidak dinilai sampai guru menerimanya.

/** Guru pemilik bank soal atau admin satuan yang sama. */
const checkExamManageAccess = async (db, examId, user) => {
  const result = await db.query(
    `
      SELECT e.id, b.teacher_id, ut.homebase_id
      FROM cbt.c_exam e
      JOIN cbt.c_bank b ON e.bank_id = b.id
      LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
      WHERE e.id = $1
      LIMIT 1
    `,
    [examId],
  );
  if (result.rowCount === 0) {
    return { status: 404, message: "Ujian tidak ditemukan" };
  }
  const owner = result.rows[0];
  if (user.role === "teacher" && owner.teacher_id !== user.id) {
    return { status: 403, message: "Akses tidak diizinkan" };
  }
  if (user.role === "admin" && owner.homebase_id !== user.homebase_id) {
    return { status: 403, message: "Akses tidak diizinkan" };
  }
  return null;
};

// 2.9.0.3 GET Jawaban susulan
// ?student_id= (opsional), ?all=1 untuk menyertakan yang sudah diputuskan.
router.get(
  "/exam-attendance/:exam_id/late-answers",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }
    const denied = await checkExamManageAccess(pool, examId, req.user);
    if (denied) return res.status(denied.status).json({ message: denied.message });

    const studentId = parseInt(req.query.student_id, 10);
    const includeDecided = req.query.all === "1";

    await ensureExamSecuritySchema();
    const result = await pool.query(
      `
        SELECT
          l.id,
          l.student_id,
          u.full_name AS student_name,
          st.nis,
          l.question_id,
          q.q_type,
          q.content AS question_content,
          l.answer_json,
          l.score_obtained,
          sa.answer_json AS current_answer,
          l.source,
          l.client_seq,
          l.answered_at,
          l.received_at,
          l.decision,
          l.decided_at
        FROM cbt.c_student_answer_late l
        JOIN cbt.c_question q ON q.id = l.question_id
        LEFT JOIN public.u_users u ON u.id = l.student_id
        LEFT JOIN public.u_students st ON st.user_id = l.student_id
        LEFT JOIN cbt.c_student_answer sa
          ON sa.exam_id = l.exam_id
         AND sa.student_id = l.student_id
         AND sa.question_id = l.question_id
        WHERE l.exam_id = $1
          AND ($2::int IS NULL OR l.student_id = $2)
          AND ($3::boolean OR l.decision IS NULL)
        ORDER BY u.full_name ASC NULLS LAST, l.question_id ASC, l.client_seq DESC
        LIMIT 1000
      `,
      [examId, Number.isInteger(studentId) ? studentId : null, includeDecided],
    );

    const questionIds = [...new Set(result.rows.map((row) => row.question_id))];
    const options = new Map();
    if (questionIds.length) {
      const optionResult = await pool.query(
        `
          SELECT id, question_id, label, content
          FROM cbt.c_question_options
          WHERE question_id = ANY($1::int[])
          ORDER BY id ASC
        `,
        [questionIds],
      );
      optionResult.rows.forEach((option) => {
        if (!options.has(option.question_id)) options.set(option.question_id, []);
        options.get(option.question_id).push({
          id: option.id,
          label: option.label,
          content: option.content,
        });
      });
    }

    return res.json({
      data: result.rows.map((row) => ({
        ...row,
        client_seq: Number(row.client_seq) || 0,
        // Esai/isian singkat: opsi berisi kunci jawaban, tidak perlu dikirim.
        options: STUDENT_TEXT_ANSWER_TYPES.includes(Number(row.q_type))
          ? []
          : options.get(row.question_id) || [],
      })),
    });
  }),
);

// 2.9.0.4 PUT Putuskan jawaban susulan { ids: [...], decision: accept | reject }
// Diterima: jawaban menggantikan jawaban tersimpan siswa untuk soal itu
// (yang paling baru bila ada beberapa). Kiriman lain untuk soal yang sama
// yang lebih lama ikut ditandai "superseded".
router.put(
  "/exam-attendance/:exam_id/late-answers/decide",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    await ensureExamSecuritySchema();
    const examId = parseInt(req.params.exam_id, 10);
    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }
    const decision = String(req.body?.decision || "");
    if (!["accept", "reject"].includes(decision)) {
      return res.status(400).json({ message: "Keputusan tidak valid" });
    }
    const ids = (Array.isArray(req.body?.ids) ? req.body.ids : [])
      .map((id) => parseInt(id, 10))
      .filter(Number.isInteger);
    if (!ids.length) {
      return res.status(400).json({ message: "Pilih jawaban susulan terlebih dahulu" });
    }

    const denied = await checkExamManageAccess(client, examId, req.user);
    if (denied) return res.status(denied.status).json({ message: denied.message });

    const rowsResult = await client.query(
      `
        SELECT id, student_id, question_id, answer_json, score_obtained, client_seq
        FROM cbt.c_student_answer_late
        WHERE exam_id = $1 AND id = ANY($2::bigint[]) AND decision IS NULL
        ORDER BY client_seq DESC, id DESC
        FOR UPDATE
      `,
      [examId, ids],
    );

    if (decision === "reject") {
      await client.query(
        `
          UPDATE cbt.c_student_answer_late
          SET decision = 'rejected', decided_by = $3, decided_at = NOW()
          WHERE exam_id = $1 AND id = ANY($2::bigint[]) AND decision IS NULL
        `,
        [examId, rowsResult.rows.map((row) => row.id), req.user.id],
      );
      return res.json({
        message: `${rowsResult.rowCount} jawaban susulan ditolak`,
        accepted: 0,
        rejected: rowsResult.rowCount,
      });
    }

    // Satu jawaban per siswa per soal: yang seq-nya paling besar.
    const chosen = new Map();
    rowsResult.rows.forEach((row) => {
      const key = `${row.student_id}:${row.question_id}`;
      if (!chosen.has(key)) chosen.set(key, row);
    });

    for (const row of chosen.values()) {
      await upsertStudentAnswer(client, {
        examId,
        studentId: row.student_id,
        questionId: row.question_id,
        hasAnswer: true,
        storedAnswer: row.answer_json,
        hasDoubt: false,
        autoScore: row.score_obtained === null ? null : Number(row.score_obtained),
        seq: null,
      });
      await client.query(
        `
          UPDATE cbt.c_student_answer_late
          SET decision = CASE WHEN id = $4 THEN 'accepted' ELSE 'superseded' END,
              decided_by = $5,
              decided_at = NOW()
          WHERE exam_id = $1
            AND student_id = $2
            AND question_id = $3
            AND decision IS NULL
            AND (id = $4 OR client_seq <= $6)
        `,
        [examId, row.student_id, row.question_id, row.id, req.user.id, row.client_seq],
      );
    }

    return res.json({
      message: `${chosen.size} jawaban susulan diterima`,
      accepted: chosen.size,
      rejected: 0,
    });
  }),
);

/** Isi file "Download Jawaban" (teks berisi JSON, atau JSON saja) → objek. */
const readBackupPayload = (raw) => {
  if (raw && typeof raw === "object") return raw;
  const text = String(raw || "");
  const marker = text.indexOf("DATA MENTAH (JSON)");
  const jsonText = marker >= 0 ? text.slice(text.indexOf("{", marker)) : text;
  try {
    return JSON.parse(jsonText);
  } catch {
    return null;
  }
};

// 2.9.0.5 POST Impor file cadangan jawaban siswa { backup: <isi file> }
// Jawaban yang berbeda dari jawaban tersimpan masuk sebagai jawaban susulan
// (sumber "import"); tetap perlu diterima guru.
router.post(
  "/exam-attendance/:exam_id/student/:student_id/late-answers/import",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    await ensureExamSecuritySchema();
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    if (!Number.isInteger(examId) || !Number.isInteger(studentId)) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const denied = await checkExamManageAccess(client, examId, req.user);
    if (denied) return res.status(denied.status).json({ message: denied.message });

    const backup = readBackupPayload(req.body?.backup);
    if (!backup || typeof backup !== "object") {
      return res.status(400).json({
        message: "File cadangan tidak terbaca. Pilih file hasil tombol Download Jawaban.",
      });
    }
    const backupExamId = parseInt(backup.exam?.id, 10);
    const backupStudentId = parseInt(backup.student?.id ?? backup.student_id, 10);
    if (backupExamId !== examId) {
      return res.status(400).json({ message: "File cadangan ini bukan untuk ujian ini." });
    }
    if (backupStudentId !== studentId) {
      return res.status(400).json({ message: "File cadangan ini milik siswa lain." });
    }

    const attendance = await client.query(
      `SELECT id FROM cbt.c_exam_attendance WHERE exam_id = $1 AND student_id = $2 LIMIT 1`,
      [examId, studentId],
    );
    if (attendance.rowCount === 0) {
      return res.status(404).json({ message: "Siswa belum memiliki sesi ujian ini." });
    }
    const attemptId = attendance.rows[0].id;

    const rawAnswers = Array.isArray(backup.answers)
      ? backup.answers
      : Object.values(backup.answers || {});
    const { items, error } = normalizeAnswerItems(
      rawAnswers
        .filter((row) => row && Object.prototype.hasOwnProperty.call(row, "answer"))
        .slice(0, ANSWER_BATCH_LIMIT)
        .map((row) => ({
          question_id: row.question_id,
          answer: row.answer,
          // File versi lama tidak punya seq: pakai waktu menjawab.
          seq: row.seq || Date.parse(row.answered_at) || 1,
          answered_at: row.answered_at,
        })),
    );
    if (error) return res.status(400).json({ message: error });

    const { counts } = await applyStudentAnswers(client, {
      examId,
      studentId,
      attemptId,
      items,
      mode: "late",
      source: "import",
    });

    const backupAttemptId = parseInt(backup.attempt_id, 10);
    return res.json({
      message:
        counts.late > 0
          ? `${counts.late} jawaban dari file berbeda dengan jawaban tersimpan dan menunggu keputusan`
          : "Semua jawaban di file sudah sama dengan jawaban tersimpan",
      counts,
      attempt_mismatch: Number.isInteger(backupAttemptId) && backupAttemptId !== attemptId,
    });
  }),
);

// 2.9.1 GET Exam Scores (Teacher/Admin)
router.get(
  "/exam-attendance/:exam_id/scores",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const rosterPeriodeId = await getActivePeriodeId(
      pool,
      examOwner.homebase_id || user.homebase_id,
    );

    const rosterResult = await pool.query(
      `
        WITH ${STUDENT_CLASS_CTE}
        SELECT
          sc.user_id as id,
          sc.nis,
          sc.full_name as name,
          c.name as class_name
        FROM cbt.c_exam_class ec
        JOIN a_class c ON c.id = ec.class_id
        JOIN student_class sc ON sc.class_id = c.id
        WHERE ec.exam_id = $1
        ORDER BY c.name ASC, sc.full_name ASC
      `,
      [examId, rosterPeriodeId],
    );

    const students = rosterResult.rows;
    if (students.length === 0) {
      return res.json({ data: [] });
    }

    const questionResult = await pool.query(
      `
        SELECT q.id, q.q_type, q.bloom_level, q.score_point
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        LEFT JOIN cbt.c_question_group qg ON qg.id = q.group_id
        WHERE e.id = $1
        ORDER BY COALESCE(qg.order_no, q.id), COALESCE(q.group_order, 0), q.id
      `,
      [examId],
    );

    const questions = questionResult.rows;
    const questionIds = questions.map((q) => q.id);

    let options = [];
    if (questionIds.length > 0) {
      const optionResult = await pool.query(
        `
          SELECT id, question_id, label, content, is_correct, score_point
          FROM cbt.c_question_options
          WHERE question_id = ANY($1::int[])
          ORDER BY id ASC
        `,
        [questionIds],
      );
      options = optionResult.rows;
    }

    const optionsByQuestion = options.reduce((acc, item) => {
      if (!acc[item.question_id]) acc[item.question_id] = [];
      acc[item.question_id].push(item);
      return acc;
    }, {});

    const studentIds = students.map((item) => item.id);
    const answerResult = await pool.query(
      `
        SELECT student_id, question_id, answer_json, score_obtained
        FROM cbt.c_student_answer
        WHERE exam_id = $1 AND student_id = ANY($2::int[])
      `,
      [examId, studentIds],
    );

    const answersByStudent = new Map();
    answerResult.rows.forEach((row) => {
      if (!answersByStudent.has(row.student_id)) {
        answersByStudent.set(row.student_id, new Map());
      }
      answersByStudent.get(row.student_id).set(row.question_id, row);
    });

    const optionAliasesByQuestion = buildOptionAliasesByQuestion({
      questions,
      optionsByQuestion,
      answerRows: answerResult.rows,
    });

    const scores = students.map((student) => {
      const answersByQuestion =
        answersByStudent.get(student.id) || new Map();
      const typeScores = {
        single: 0,
        multi: 0,
        match: 0,
        true_false: 0,
        short: 0,
        essay: 0,
      };

      questions.forEach((question) => {
        const answerRow = answersByQuestion.get(question.id);
        const questionOptions = optionsByQuestion[question.id] || [];
        const points = getQuestionScore({
          question,
          answerRow,
          questionOptions,
          optionIdAliasMap: optionAliasesByQuestion[question.id],
        });

        if (question.q_type === 1) typeScores.single += points;
        if (question.q_type === 2) typeScores.multi += points;
        if (question.q_type === 6) typeScores.match += points;
        if (question.q_type === 5) typeScores.true_false += points;
        if (question.q_type === 4) typeScores.short += points;
        if (question.q_type === 3) typeScores.essay += points;
      });

      const score = Math.min(
        100,
        typeScores.single +
          typeScores.multi +
          typeScores.match +
          typeScores.true_false +
          typeScores.short +
          typeScores.essay,
      );

      return {
        id: student.id,
        nis: student.nis,
        name: student.name,
        class_name: student.class_name,
        score,
        score_single: Number(typeScores.single.toFixed(2)),
        score_multi: Number(typeScores.multi.toFixed(2)),
        score_match: Number(typeScores.match.toFixed(2)),
        score_true_false: Number(typeScores.true_false.toFixed(2)),
        score_short: Number(typeScores.short.toFixed(2)),
        score_essay: Number(typeScores.essay.toFixed(2)),
      };
    });

    return res.json({ data: scores });
  }),
);

// 2.9.2 GET Lightweight Manual Review Queue (Teacher/Admin)
router.get(
  "/exam-attendance/:exam_id/manual-review-summary",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const rosterPeriodeId = await getActivePeriodeId(
      pool,
      examOwner.homebase_id || user.homebase_id,
    );

    const summaryResult = await pool.query(
      `
        WITH ${STUDENT_CLASS_CTE},
        roster AS (
          SELECT DISTINCT
            sc.user_id,
            sc.nis,
            sc.full_name,
            sc.class_id,
            c.name AS class_name
          FROM cbt.c_exam_class ec
          JOIN a_class c ON c.id = ec.class_id
          JOIN student_class sc ON sc.class_id = c.id
          WHERE ec.exam_id = $1
        ),
        manual_questions AS (
          SELECT q.id, q.q_type
          FROM cbt.c_question q
          JOIN cbt.c_exam e ON e.bank_id = q.bank_id
          WHERE e.id = $1 AND q.q_type IN (3, 4)
        ),
        manual_items AS (
          SELECT
            r.user_id,
            r.nis,
            r.full_name,
            r.class_id,
            r.class_name,
            q.id AS question_id,
            q.q_type,
            COALESCE(ar.review_status, 'pending') AS review_status,
            COALESCE(ar.total_score, sa.score_obtained, 0) AS score
          FROM roster r
          CROSS JOIN manual_questions q
          LEFT JOIN cbt.c_student_answer sa
            ON sa.exam_id = $1
           AND sa.student_id = r.user_id
           AND sa.question_id = q.id
          LEFT JOIN cbt.c_answer_review ar
            ON ar.exam_id = $1
           AND ar.student_id = r.user_id
           AND ar.question_id = q.id
        )
        SELECT
          user_id AS id,
          nis,
          full_name AS name,
          class_id,
          class_name,
          COALESCE(SUM(score), 0) AS score,
          COALESCE(
            ARRAY_AGG(question_id ORDER BY question_id)
              FILTER (WHERE review_status <> 'finalized'),
            ARRAY[]::integer[]
          ) AS review_question_ids,
          COUNT(*) FILTER (WHERE review_status <> 'finalized')::int AS review_count,
          COUNT(*) FILTER (
            WHERE review_status <> 'finalized' AND q_type = 3
          )::int AS review_essay_count,
          COUNT(*) FILTER (
            WHERE review_status <> 'finalized' AND q_type = 4
          )::int AS review_short_count,
          COALESCE(SUM(score) FILTER (WHERE review_status <> 'finalized'), 0) AS review_score_total,
          COALESCE(
            ARRAY_AGG(question_id ORDER BY question_id)
              FILTER (WHERE review_status = 'finalized'),
            ARRAY[]::integer[]
          ) AS finalized_question_ids,
          COUNT(*) FILTER (WHERE review_status = 'finalized')::int AS finalized_count,
          COUNT(*) FILTER (
            WHERE review_status = 'finalized' AND q_type = 3
          )::int AS finalized_essay_count,
          COUNT(*) FILTER (
            WHERE review_status = 'finalized' AND q_type = 4
          )::int AS finalized_short_count,
          COALESCE(SUM(score) FILTER (WHERE review_status = 'finalized'), 0) AS finalized_score_total
        FROM manual_items
        GROUP BY user_id, nis, full_name, class_id, class_name
        HAVING COUNT(*) > 0
        ORDER BY class_name ASC, full_name ASC
      `,
      [examId, rosterPeriodeId],
    );

    const students = summaryResult.rows.map((row, index) => ({
      id: row.id,
      key: row.id,
      no: index + 1,
      nis: row.nis,
      name: row.name,
      class_id: row.class_id,
      class_name: row.class_name,
      score: Number(row.score || 0),
      review_question_ids: row.review_question_ids || [],
      review_count: Number(row.review_count || 0),
      review_types: {
        essay: Number(row.review_essay_count || 0),
        short: Number(row.review_short_count || 0),
      },
      review_score_total: Number(row.review_score_total || 0),
      finalized_question_ids: row.finalized_question_ids || [],
      finalized_count: Number(row.finalized_count || 0),
      finalized_types: {
        essay: Number(row.finalized_essay_count || 0),
        short: Number(row.finalized_short_count || 0),
      },
      finalized_score_total: Number(row.finalized_score_total || 0),
    }));

    const classes = [
      ...students
        .reduce((acc, student) => {
          if (!student.class_id) return acc;
          if (!acc.has(student.class_id)) {
            acc.set(student.class_id, {
              id: student.class_id,
              name: student.class_name,
              total_students: 0,
            });
          }
          acc.get(student.class_id).total_students += 1;
          return acc;
        }, new Map())
        .values(),
    ];

    return res.json({
      data: {
        students,
        classes,
        summary: {
          total_students: students.length,
          pending_review_count: students.reduce(
            (sum, student) => sum + Number(student.review_count || 0),
            0,
          ),
          finalized_count: students.reduce(
            (sum, student) => sum + Number(student.finalized_count || 0),
            0,
          ),
        },
      },
    });
  }),
);

// 2.9.2 GET Student Answer Matrix Report (Teacher/Admin)
router.get(
  "/exam-attendance/:exam_id/student-answer-report",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT
          e.id,
          e.name,
          e.duration_minutes,
          b.id as bank_id,
          b.title as bank_title,
          b.type as bank_type,
          b.teacher_id,
          s.name as subject_name,
          s.code as subject_code,
          t.full_name as teacher_name,
          g.name as grade_name,
          ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN a_subject s ON b.subject_id = s.id
        LEFT JOIN u_users t ON b.teacher_id = t.id
        LEFT JOIN a_grade g ON e.grade_id = g.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const rosterPeriodeId = await getActivePeriodeId(
      pool,
      examOwner.homebase_id || user.homebase_id,
    );

    const rosterResult = await pool.query(
      `
        WITH ${STUDENT_CLASS_CTE}
        SELECT DISTINCT
          sc.user_id as id,
          sc.nis,
          sc.full_name as name,
          sc.class_id,
          c.name as class_name,
          COALESCE(a.status, 'belum_masuk') as status
        FROM cbt.c_exam_class ec
        JOIN a_class c ON c.id = ec.class_id
        JOIN student_class sc ON sc.class_id = c.id
        LEFT JOIN cbt.c_exam_attendance a
          ON a.exam_id = ec.exam_id AND a.student_id = sc.user_id
        WHERE ec.exam_id = $1
        ORDER BY c.name ASC, sc.full_name ASC
      `,
      [examId, rosterPeriodeId],
    );

    const students = rosterResult.rows.map((row) => ({
      ...row,
      status: normalizeAttendanceStatus(row.status),
    }));

    const questionResult = await pool.query(
      `
        SELECT q.id, q.q_type, q.bloom_level, q.content, q.score_point
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        LEFT JOIN cbt.c_question_group qg ON qg.id = q.group_id
        WHERE e.id = $1
        ORDER BY COALESCE(qg.order_no, q.id), COALESCE(q.group_order, 0), q.id
      `,
      [examId],
    );

    const questions = questionResult.rows;
    const questionIds = questions.map((q) => q.id);

    let options = [];
    if (questionIds.length > 0) {
      const optionResult = await pool.query(
        `
          SELECT id, question_id, label, content, is_correct, score_point
          FROM cbt.c_question_options
          WHERE question_id = ANY($1::int[])
          ORDER BY id ASC
        `,
        [questionIds],
      );
      options = optionResult.rows;
    }

    const optionsByQuestion = options.reduce((acc, item) => {
      if (!acc[item.question_id]) acc[item.question_id] = [];
      acc[item.question_id].push(item);
      return acc;
    }, {});

    const studentIds = students.map((item) => item.id);
    let answers = [];
    if (studentIds.length > 0) {
      const answerResult = await pool.query(
        `
          SELECT student_id, question_id, answer_json, score_obtained
          FROM cbt.c_student_answer
          WHERE exam_id = $1 AND student_id = ANY($2::int[])
        `,
        [examId, studentIds],
      );
      answers = answerResult.rows;
    }

    let reviewRows = [];
    if (studentIds.length > 0) {
      const reviewResult = await pool.query(
        `
          SELECT student_id, question_id, review_status, grading_source, total_score
          FROM cbt.c_answer_review
          WHERE exam_id = $1 AND student_id = ANY($2::int[])
        `,
        [examId, studentIds],
      );
      reviewRows = reviewResult.rows;
    }

    const answersByStudent = new Map();
    answers.forEach((row) => {
      if (!answersByStudent.has(row.student_id)) {
        answersByStudent.set(row.student_id, new Map());
      }
      answersByStudent.get(row.student_id).set(row.question_id, row);
    });

    const reviewsByStudentQuestion = reviewRows.reduce((acc, row) => {
      acc[`${row.student_id}:${row.question_id}`] = row;
      return acc;
    }, {});

    const optionAliasesByQuestion = buildOptionAliasesByQuestion({
      questions,
      optionsByQuestion,
      answerRows: answers,
    });

    const stripHtml = (value) =>
      String(value || "")
        .replace(/<[^>]*>/g, " ")
        .replace(/&nbsp;/gi, " ")
        .replace(/\s+/g, " ")
        .trim();

    const questionTypeLabels = {
      1: "PG Jawaban Tunggal",
      2: "PG Multi Jawaban",
      3: "Uraian",
      4: "Isian Singkat",
      5: "Benar / Salah",
      6: "Menjodohkan",
    };

    const createOptionView = (option, index, qType) => {
      const content = stripHtml(option.content);
      const rawLabel = stripHtml(option.label);
      const marker = rawLabel || String.fromCharCode(65 + index);

      if (qType === 5 && option.score_point !== null && option.score_point !== undefined) {
        const keyText = option.is_correct ? "Benar" : "Salah";
        return {
          ...option,
          marker: String(index + 1),
          text: content || "-",
          html: option.content || content || "-",
          full: `${index + 1}. ${content || "-"} (${keyText})`,
        };
      }

      if (qType === 5) {
        return {
          ...option,
          marker: content || marker,
          text: content || marker,
          html: option.content || content || marker,
          full: content || marker,
        };
      }

      if (qType === 6) {
        return {
          ...option,
          marker: String(index + 1),
          text: content || "-",
          html: option.content || content || "-",
          label_text: rawLabel || `Premis ${index + 1}`,
          label_html: option.label || rawLabel || `Premis ${index + 1}`,
          full: `${rawLabel || `Premis ${index + 1}`} -> ${content || "-"}`,
        };
      }

      return {
        ...option,
        marker,
        text: content || "-",
        html: option.content || content || "-",
        full: `${marker}. ${content || "-"}`,
      };
    };

    const getQuestionOptions = (question) =>
      (optionsByQuestion[question.id] || []).map((option, index) =>
        createOptionView(option, index, question.q_type),
      );

    const formatQuestionKey = (question, questionOptions) => {
      if (question.q_type === 3) {
        return {
          display: "Manual",
          detail: "Penilaian manual",
        };
      }

      if (question.q_type === 6) {
        const pairs = questionOptions.map((option) => option.full);
        return {
          display: pairs.join("; ") || "-",
          detail: pairs.join("; ") || "-",
          detail_html:
            questionOptions
              .map(
                (option) =>
                  `${option.label_html || option.label_text || "-"} -> ${option.html || option.text || "-"}`,
              )
              .join("<br/>") || "-",
        };
      }

      if (isStatementTrueFalse(question, questionOptions)) {
        const keys = questionOptions.map(
          (option) => `${option.marker}: ${option.is_correct ? "B" : "S"}`,
        );
        return {
          display: keys.join(", ") || "-",
          detail: questionOptions.map((option) => option.full).join("; ") || "-",
          detail_html:
            questionOptions
              .map(
                (option) =>
                  `${option.marker}. ${option.html || option.text || "-"} → <b>${option.is_correct ? "Benar" : "Salah"}</b>`,
              )
              .join("<br/>") || "-",
        };
      }

      const correctOptions = questionOptions.filter((option) => option.is_correct);
      if (question.q_type === 4) {
        const answers = correctOptions.map((option) => option.text || "-");
        return {
          display: answers.join(" / ") || "-",
          detail: answers.join(" / ") || "-",
          detail_html:
            correctOptions.map((option) => option.html || option.text || "-").join(" / ") ||
            "-",
        };
      }

      const compact = correctOptions.map((option) => option.marker);
      const detail = correctOptions.map((option) => option.full || option.marker);
      return {
        display: compact.join(", ") || "-",
        detail: detail.join("; ") || "-",
        detail_html:
          correctOptions.map((option) => option.html || option.text || option.marker).join("; ") ||
          "-",
      };
    };

    const formatStudentAnswer = ({
      question,
      answerRow,
      questionOptions,
      optionIdAliasMap,
    }) => {
      const status = getQuestionAnswerStatus({
        question,
        answerRow,
        questionOptions,
        optionIdAliasMap,
      });
      const answerValue = normalizeAnswerValueWithOptionAliases(
        answerRow?.answer_json,
        optionIdAliasMap,
      );
      const maxPoints = toNumber(question.score_point);
      const isManualType = question.q_type === 3;
      const isStatementType = isStatementTrueFalse(question, questionOptions);
      const statementResult = isStatementType
        ? scoreStatementAnswer(questionOptions, answerValue)
        : null;
      const autoMatchScore =
        question.q_type === 6
          ? getMatchAutoScore({
              answerValue,
              maxPoints,
            }).score
          : 0;
      const score = isManualType
        ? toNumber(answerRow?.score_obtained)
        : isStatementType
          ? statementResult.score
        : question.q_type === 6
          ? answerRow?.score_obtained ?? autoMatchScore
        : status === "correct"
          ? maxPoints
          : 0;
      const emptyAnswer = {
        display: "-",
        detail: "Belum dijawab",
        status,
        score,
      };

      if (status === "unanswered") return emptyAnswer;

      if (isStatementType) {
        const answers = readStatementAnswers(answerValue);
        const label = (value) =>
          value === true ? "B" : value === false ? "S" : "-";
        const parts = questionOptions.map(
          (option) => `${option.marker}: ${label(answers.get(option.id))}`,
        );
        return {
          display: parts.join(", "),
          detail: `${statementResult.correctCount}/${statementResult.total} pernyataan benar`,
          detail_html:
            questionOptions
              .map((option) => {
                const value = answers.get(option.id);
                const text = value === true ? "Benar" : value === false ? "Salah" : "Belum dijawab";
                const mark = value === undefined ? "" : value === Boolean(option.is_correct) ? " ✓" : " ✗";
                return `${option.marker}. ${option.html || option.text || "-"} → <b>${text}</b>${mark}`;
              })
              .join("<br/>") || "-",
          status,
          score,
        };
      }

      if (question.q_type === 1 || question.q_type === 5) {
        const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
        return {
          display: selectedOption?.marker || "-",
          detail: selectedOption?.full || selectedOption?.marker || "-",
          detail_html:
            selectedOption?.html || selectedOption?.full || selectedOption?.marker || "-",
          status,
          score,
        };
      }

      if (question.q_type === 2) {
        const selectedOptions = findOptionsByAnswerValues(questionOptions, answerValue);
        return {
          display: selectedOptions.map((option) => option.marker).join(", ") || "-",
          detail:
            selectedOptions
              .map((option) => option.full || option.marker)
              .join("; ") || "-",
          detail_html:
            selectedOptions
              .map((option) => option.html || option.text || option.marker)
              .join("; ") || "-",
          status,
          score,
        };
      }

      if (question.q_type === 3 || question.q_type === 4) {
        const textAnswer =
          typeof answerValue === "string" ? stripHtml(answerValue) : "";
        return {
          display: textAnswer || "-",
          detail: textAnswer || "-",
          detail_html:
            typeof answerValue === "string" && answerValue.trim()
              ? answerValue
              : textAnswer || "-",
          status,
          score,
        };
      }

      if (question.q_type === 6) {
        const pairs = extractMatchPairs(answerValue);
        const leftById = new Map(
          questionOptions.map((option) => [option.id, option.label_text]),
        );
        const rightById = new Map(
          questionOptions.map((option) => [option.id, option.text]),
        );
        const formattedPairs = pairs.map((pair) => {
          const leftId = parseMatchPairId(pair, "left");
          const rightId = parseMatchPairId(pair, "right");
          return `${leftById.get(leftId) || "-"} -> ${rightById.get(rightId) || "-"}`;
        });

        return {
          display: formattedPairs.join("; ") || "-",
          detail: formattedPairs.join("; ") || "-",
          detail_html:
            pairs
              .map((pair) => {
                const leftId = parseMatchPairId(pair, "left");
                const rightId = parseMatchPairId(pair, "right");
                const leftOption = questionOptions.find((option) => option.id === leftId);
                const rightOption = questionOptions.find((option) => option.id === rightId);
                return `${leftOption?.label_html || leftOption?.label_text || "-"} -> ${rightOption?.html || rightOption?.text || "-"}`;
              })
              .join("<br/>") || "-",
          status,
          score,
        };
      }

      return emptyAnswer;
    };

    const questionReports = questions.map((question, index) => {
      const questionOptions = getQuestionOptions(question);
      const key = formatQuestionKey(question, questionOptions);

      return {
        id: question.id,
        no: index + 1,
        q_type: question.q_type,
        type_label: questionTypeLabels[question.q_type] || "Unknown",
        bloom_level: question.bloom_level,
        bloom_label: getBloomLevelLabel(question.bloom_level),
        question: question.content || "-",
        max_points: question.score_point || 0,
        key,
        options: questionOptions.map((option) => ({
          id: option.id,
          marker: option.marker,
          label: option.label_text || option.marker,
          label_html: option.label_html || option.label_text || option.marker,
          content: option.html || option.text,
          full: option.full,
          is_correct: option.is_correct,
        })),
      };
    });

    const questionById = new Map(questions.map((question) => [question.id, question]));

    const reportStudents = students.map((student) => {
      const answersByQuestion = answersByStudent.get(student.id) || new Map();
      const cells = questionReports.map((questionReport) => {
        const question = questionById.get(questionReport.id);
        const cell = formatStudentAnswer({
          question,
          answerRow: answersByQuestion.get(questionReport.id),
          questionOptions: getQuestionOptions(question),
          optionIdAliasMap: optionAliasesByQuestion[question.id],
        });

        return {
          question_id: questionReport.id,
          question_no: questionReport.no,
          type_label: questionReport.type_label,
          answer: cell.display,
          detail: cell.detail,
          detail_html: cell.detail_html || cell.detail,
          status: cell.status,
          score: cell.score,
          reviewStatus:
            reviewsByStudentQuestion[`${student.id}:${questionReport.id}`]
              ?.review_status || "pending",
          gradingSource:
            reviewsByStudentQuestion[`${student.id}:${questionReport.id}`]
              ?.grading_source || "manual",
        };
      });

      const answersByQuestionObject = cells.reduce((acc, cell) => {
        acc[cell.question_id] = cell;
        return acc;
      }, {});

      const score = computeStudentScore({
        questions,
        optionsByQuestion,
        answersByQuestion,
        optionAliasesByQuestion,
      });

      return {
        id: student.id,
        nis: student.nis,
        name: student.name,
        class_id: student.class_id,
        class_name: student.class_name,
        status: student.status,
        score,
        correct_count: cells.filter((cell) => cell.status === "correct").length,
        incorrect_count: cells.filter((cell) => cell.status === "incorrect").length,
        unanswered_count: cells.filter((cell) => cell.status === "unanswered").length,
        pending_review_count: cells.filter((cell) => cell.status === "pending_review").length,
        answers: cells,
        answers_by_question: answersByQuestionObject,
      };
    });

    const classes = [
      ...students
        .reduce((acc, student) => {
          if (!student.class_id) return acc;
          if (!acc.has(student.class_id)) {
            acc.set(student.class_id, {
              id: student.class_id,
              name: student.class_name,
              total_students: 0,
            });
          }
          acc.get(student.class_id).total_students += 1;
          return acc;
        }, new Map())
        .values(),
    ];

    const averageScore =
      reportStudents.length > 0
        ? Number(
            (
              reportStudents.reduce((sum, student) => sum + Number(student.score || 0), 0) /
              reportStudents.length
            ).toFixed(2),
          )
        : 0;

    return res.json({
      data: {
        exam: {
          id: examOwner.id,
          name: examOwner.name,
          duration_minutes: examOwner.duration_minutes,
          bank_id: examOwner.bank_id,
          bank_title: examOwner.bank_title,
          bank_type: examOwner.bank_type,
          subject_name: examOwner.subject_name,
          subject_code: examOwner.subject_code,
          teacher_name: examOwner.teacher_name,
          grade_name: examOwner.grade_name,
        },
        questions: questionReports,
        students: reportStudents,
        classes,
        summary: {
          total_students: reportStudents.length,
          total_questions: questionReports.length,
          average_score: averageScore,
          pending_review_count: reportStudents.reduce(
            (sum, student) => sum + Number(student.pending_review_count || 0),
            0,
          ),
        },
      },
    });
  }),
);

// 2.10 GET Student Answers for Exam (Teacher/Admin)
router.get(
  "/exam-attendance/:exam_id/student/:student_id/answers",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId) || !Number.isInteger(studentId)) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const questionResult = await pool.query(
      `
        SELECT
          q.id,
          q.q_type,
          q.bloom_level,
          q.content,
          q.score_point,
          q.group_id,
          q.group_order,
          qg.title AS group_title,
          COALESCE(qg.stimulus, '') AS group_stimulus
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        LEFT JOIN cbt.c_question_group qg ON qg.id = q.group_id
        WHERE e.id = $1
        ORDER BY COALESCE(qg.order_no, q.id), COALESCE(q.group_order, 0), q.id
      `,
      [examId],
    );

    const questions = questionResult.rows;
    const questionIds = questions.map((q) => q.id);
    let options = [];

    if (questionIds.length > 0) {
      const optionResult = await pool.query(
        `
          SELECT id, question_id, label, content, is_correct, score_point
          FROM cbt.c_question_options
          WHERE question_id = ANY($1::int[])
          ORDER BY id ASC
        `,
        [questionIds],
      );
      options = optionResult.rows;
    }

    let rubricRows = [];
    if (questionIds.length > 0) {
      const rubricResult = await pool.query(
        `
          SELECT id, question_id, criteria_name, criteria_description, max_score, order_no
          FROM cbt.c_question_rubric
          WHERE question_id = ANY($1::int[])
          ORDER BY question_id ASC, order_no ASC, id ASC
        `,
        [questionIds],
      );
      rubricRows = rubricResult.rows;
    }

    const answerResult = await pool.query(
      `
        SELECT question_id, answer_json, score_obtained
        FROM cbt.c_student_answer
        WHERE exam_id = $1 AND student_id = $2
      `,
      [examId, studentId],
    );

    const answerMap = new Map(
      answerResult.rows.map((row) => [row.question_id, row]),
    );

    const reviewRowsResult = await pool.query(
      `
        SELECT id, question_id, review_status, grading_source, total_score
        FROM cbt.c_answer_review
        WHERE exam_id = $1 AND student_id = $2
      `,
      [examId, studentId],
    );
    const reviewRows = reviewRowsResult.rows;
    const reviewByQuestionId = new Map(
      reviewRows.map((row) => [row.question_id, row]),
    );
    const reviewIds = reviewRows.map((row) => row.id);
    let reviewDetailRows = [];
    if (reviewIds.length > 0) {
      const reviewDetailResult = await pool.query(
        `
          SELECT review_id, question_rubric_id, score, feedback, source
          FROM cbt.c_answer_review_detail
          WHERE review_id = ANY($1::bigint[])
        `,
        [reviewIds],
      );
      reviewDetailRows = reviewDetailResult.rows;
    }

    const stripHtml = (value) =>
      String(value || "").replace(/<[^>]*>/g, "").trim();

    const optionByQuestion = options.reduce((acc, item) => {
      if (!acc[item.question_id]) acc[item.question_id] = [];
      acc[item.question_id].push(item);
      return acc;
    }, {});
    const rubricByQuestion = rubricRows.reduce((acc, item) => {
      if (!acc[item.question_id]) acc[item.question_id] = [];
      acc[item.question_id].push(item);
      return acc;
    }, {});
    const detailByReviewAndRubric = reviewDetailRows.reduce((acc, item) => {
      acc[`${item.review_id}:${item.question_rubric_id}`] = item;
      return acc;
    }, {});

    const scoringOptionsByQuestion = options.reduce((acc, item) => {
      if (!acc[item.question_id]) acc[item.question_id] = [];
      acc[item.question_id].push(item);
      return acc;
    }, {});

    let aliasAnswerRows = answerResult.rows;
    if (questionIds.length > 0) {
      const aliasAnswerResult = await pool.query(
        `
          SELECT question_id, answer_json
          FROM cbt.c_student_answer
          WHERE exam_id = $1 AND question_id = ANY($2::int[])
        `,
        [examId, questionIds],
      );
      aliasAnswerRows = aliasAnswerResult.rows;
    }

    const optionAliasesByQuestion = buildOptionAliasesByQuestion({
      questions,
      optionsByQuestion: optionByQuestion,
      answerRows: aliasAnswerRows,
    });

    const orderedQuestions = annotateQuestionGroups(questions);
    const items = orderedQuestions.map((question, index) => {
      const questionOptions = optionByQuestion[question.id] || [];
      const optionText = (opt) => {
        const label = opt.label ? `${opt.label}. ` : "";
        return `${label}${opt.content || stripHtml(opt.content)}`.trim();
      };
      const optionMarker = (opt) => stripHtml(opt.label) || stripHtml(opt.content) || "-";
      const optionView = (opt) => ({
        id: opt.id,
        label: opt.label || stripHtml(opt.label) || null,
        content: opt.content || stripHtml(opt.content) || "-",
      });

      const answerRow = answerMap.get(question.id);
      const rawAnswerValue = answerRow?.answer_json;
      const answerValue = normalizeAnswerValueWithOptionAliases(
        rawAnswerValue,
        optionAliasesByQuestion[question.id],
      );
      const status = getQuestionAnswerStatus({
        question,
        answerRow,
        questionOptions,
        optionIdAliasMap: optionAliasesByQuestion[question.id],
      });
      const base = {
        id: question.id,
        no: index + 1,
        q_type: question.q_type,
        bloom_level: question.bloom_level,
        bloom_label: getBloomLevelLabel(question.bloom_level),
        question: question.content || "-",
        maxPoints: question.score_point || 0,
        group_id: question.group_id,
        group_title: question.group_title,
        group_stimulus: question.group_stimulus,
        group_order: question.group_order,
        group_from: question.group_from,
        group_to: question.group_to,
        group_position: question.group_position,
        group_count: question.group_count,
        rawAnswer: serializeRawAnswer(rawAnswerValue),
        status,
      };

      if (question.q_type === 1) {
        const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
        const correctOptions = questionOptions.filter((opt) => opt.is_correct);
        return {
          ...base,
          type: "single",
          options: questionOptions.map(optionView),
          selected: selectedOption ? optionText(selectedOption) : "-",
          selectedOptionIds: selectedOption ? [selectedOption.id] : [],
          selectedMarkers: selectedOption ? [optionMarker(selectedOption)] : [],
          correctAnswers: correctOptions.map(optionText),
          correctOptionIds: correctOptions.map((opt) => opt.id),
          correctMarkers: correctOptions.map(optionMarker),
          rawAnswerDisplay: selectedOption ? optionMarker(selectedOption) : serializeRawAnswer(answerValue),
          correct:
            selectedOption && correctOptions.length > 0
              ? correctOptions.some((opt) => opt.id === selectedOption.id)
              : null,
        };
      }

      if (question.q_type === 2) {
        const selectedOptions = findOptionsByAnswerValues(questionOptions, answerValue);
        const selectedTexts = selectedOptions.map(optionText);
        const correctIds = new Set(
          questionOptions.filter((opt) => opt.is_correct).map((opt) => opt.id),
        );
        const selectedIds = selectedOptions.map((opt) => opt.id);
        const isCorrect =
          selectedIds.length > 0 &&
          selectedIds.every((id) => correctIds.has(id)) &&
          selectedIds.length === correctIds.size;
        return {
          ...base,
          type: "multi",
          options: questionOptions.map(optionView),
          selected: selectedTexts,
          selectedOptionIds: selectedIds,
          selectedMarkers: selectedOptions.map(optionMarker),
          correctAnswers: questionOptions
            .filter((opt) => opt.is_correct)
            .map(optionText),
          correctOptionIds: questionOptions
            .filter((opt) => opt.is_correct)
            .map((opt) => opt.id),
          correctMarkers: questionOptions
            .filter((opt) => opt.is_correct)
            .map(optionMarker),
          rawAnswerDisplay:
            selectedOptions.length > 0
              ? selectedOptions.map(optionMarker).join(", ")
              : serializeRawAnswer(answerValue),
          correct: selectedIds.length > 0 ? isCorrect : null,
        };
      }

      if (question.q_type === 3) {
        const review = reviewByQuestionId.get(question.id) || null;
        const rubricItems = (rubricByQuestion[question.id] || []).map((rubric) => {
          const detail = review
            ? detailByReviewAndRubric[`${review.id}:${rubric.id}`]
            : null;

          return {
            id: rubric.id,
            criteriaName: rubric.criteria_name,
            criteriaDescription: rubric.criteria_description || "",
            maxScore: Number(rubric.max_score || 0),
            orderNo: rubric.order_no,
            score: detail ? Number(detail.score || 0) : 0,
            feedback: detail?.feedback || "",
            source: detail?.source || "manual",
          };
        });
        return {
          ...base,
          type: "essay",
          answer: typeof answerValue === "string" ? answerValue : "-",
          rawAnswerDisplay: serializeRawAnswer(answerValue),
          points: answerRow?.score_obtained ?? 0,
          rubric: rubricItems,
          reviewStatus: review?.review_status || "pending",
          gradingSource: review?.grading_source || "manual",
          correct: status === "correct" ? true : status === "incorrect" ? false : null,
        };
      }

      if (question.q_type === 4) {
        const review = reviewByQuestionId.get(question.id) || null;
        const correctOptions = questionOptions.filter((opt) => opt.is_correct);
        return {
          ...base,
          type: "short",
          answer: typeof answerValue === "string" ? answerValue : "-",
          correctAnswers: correctOptions.map((opt) => opt.content || stripHtml(opt.content) || "-"),
          correctOptionIds: correctOptions.map((opt) => opt.id),
          rawAnswerDisplay: serializeRawAnswer(answerValue),
          points:
            answerRow?.score_obtained ??
            (status === "correct" ? question.score_point || 0 : 0),
          reviewStatus: review?.review_status || "pending",
          gradingSource: review?.grading_source || "manual",
          correct: status === "correct" ? true : status === "incorrect" ? false : null,
        };
      }

      if (isStatementTrueFalse(question, questionOptions)) {
        const answers = readStatementAnswers(answerValue);
        const result = scoreStatementAnswer(questionOptions, answerValue);
        return {
          ...base,
          type: "true_false_statements",
          statements: questionOptions.map((opt, statementIndex) => {
            const answer = answers.has(opt.id) ? answers.get(opt.id) : null;
            return {
              id: opt.id,
              no: statementIndex + 1,
              content: opt.content || "-",
              points: Number(opt.score_point) || 0,
              key: Boolean(opt.is_correct),
              answer,
              correct: answer === null ? null : answer === Boolean(opt.is_correct),
            };
          }),
          rawAnswerDisplay: questionOptions
            .map((opt, statementIndex) => {
              const answer = answers.get(opt.id);
              return `${statementIndex + 1}: ${answer === true ? "B" : answer === false ? "S" : "-"}`;
            })
            .join(", "),
          points: result.score,
          correct:
            status === "correct" ? true : status === "incorrect" ? false : null,
        };
      }

      if (question.q_type === 5) {
        const selectedOption = findOptionByAnswerValue(questionOptions, answerValue);
        const correctOptions = questionOptions.filter((opt) => opt.is_correct);

        return {
          ...base,
          type: "true_false",
          options: questionOptions.map(optionView),
          selected: selectedOption ? selectedOption.content || stripHtml(selectedOption.content) : "-",
          selectedOptionIds: selectedOption ? [selectedOption.id] : [],
          selectedMarkers: selectedOption ? [optionMarker(selectedOption)] : [], 
          correctAnswers: correctOptions.map(
            (opt) => opt.content || stripHtml(opt.content) || "-",
          ),
          correctOptionIds: correctOptions.map((opt) => opt.id),
          correctMarkers: correctOptions.map(optionMarker),
          rawAnswerDisplay: selectedOption ? optionMarker(selectedOption) : serializeRawAnswer(answerValue),
          correct:
            selectedOption && correctOptions.length > 0
              ? correctOptions.some((opt) => opt.id === selectedOption.id)
              : null,
        };
      }

      if (question.q_type === 6) {
        const pairs = extractMatchPairs(answerValue);
        const leftById = new Map(
          questionOptions.map((opt) => [opt.id, opt.label || stripHtml(opt.label) || "-"]),
        );
        const rightById = new Map(
          questionOptions.map((opt) => [opt.id, opt.content || stripHtml(opt.content) || "-"]),
        );
        const autoMatchScore = getMatchAutoScore({
          answerValue,
          maxPoints: question.score_point,
        }).score;
        return {
          ...base,
          type: "match",
          rawAnswerDisplay:
            pairs.length > 0
              ? pairs
                  .map((pair) => `${leftById.get(pair.leftId) || "-"} -> ${rightById.get(pair.rightId) || "-"}`)
                  .join("; ")
              : serializeRawAnswer(answerValue),
          points: answerRow?.score_obtained ?? autoMatchScore,
          correct: status === "correct" ? true : status === "incorrect" ? false : null,
          matches: pairs.map((pair) => ({
            left: leftById.get(pair.leftId) || "-",
            right: rightById.get(pair.rightId) || "-",
            correct:
              Number.isInteger(pair?.rightId) &&
              String(pair.leftId) === String(pair.rightId),
          })),
          correctMatches: questionOptions.map((opt) => ({
            left: opt.label || stripHtml(opt.label) || "-",
            right: opt.content || stripHtml(opt.content) || "-",
          })),
        };
      }

      return { ...base, type: "unknown", options: [], selected: "-" };
    });

    return res.json({
      data: items,
      meta: {
        totalItems: questions.length,
        totalPages: 1,
        totalScore: computeStudentScore({
          questions,
          optionsByQuestion: scoringOptionsByQuestion,
          answersByQuestion: answerMap,
          optionAliasesByQuestion,
        }),
      },
    });
  }),
);

// 2.10.05 GET Exam Analysis by Question and Bloom Level
router.get(
  "/exam-analysis/:exam_id/bloom-level",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const user = req.user;

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT e.id, e.name, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const rosterPeriodeId = await getActivePeriodeId(
      pool,
      examOwner.homebase_id || user.homebase_id,
    );

    const rosterResult = await pool.query(
      `
        WITH ${STUDENT_CLASS_CTE}
        SELECT DISTINCT
          sc.user_id as id,
          sc.nis,
          sc.full_name as name,
          sc.class_id,
          c.name as class_name
        FROM cbt.c_exam_class ec
        JOIN a_class c ON c.id = ec.class_id
        JOIN student_class sc ON sc.class_id = c.id
        WHERE ec.exam_id = $1
        ORDER BY c.name ASC, sc.full_name ASC
      `,
      [examId, rosterPeriodeId],
    );

    const students = rosterResult.rows;
    const totalStudents = students.length;
    const classes = [
      ...students
        .reduce((acc, student) => {
          if (!student.class_id) return acc;
          if (!acc.has(student.class_id)) {
            acc.set(student.class_id, {
              id: student.class_id,
              name: student.class_name,
              total_students: 0,
            });
          }
          acc.get(student.class_id).total_students += 1;
          return acc;
        }, new Map())
        .values(),
    ];

    const questionResult = await pool.query(
      `
        SELECT q.id, q.q_type, q.bloom_level, q.content, q.score_point
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        LEFT JOIN cbt.c_question_group qg ON qg.id = q.group_id
        WHERE e.id = $1
        ORDER BY COALESCE(qg.order_no, q.id), COALESCE(q.group_order, 0), q.id
      `,
      [examId],
    );

    const questions = questionResult.rows;
    if (questions.length === 0) {
      return res.json({
        exam: { id: examOwner.id, name: examOwner.name },
        total_students: totalStudents,
        classes,
        students,
        student_question_results: [],
        per_question: [],
        by_bloom_level: [],
      });
    }

    const questionIds = questions.map((q) => q.id);
    const optionResult = await pool.query(
      `
        SELECT id, question_id, label, content, is_correct, score_point
        FROM cbt.c_question_options
        WHERE question_id = ANY($1::int[])
        ORDER BY id ASC
      `,
      [questionIds],
    );

    const optionsByQuestion = optionResult.rows.reduce((acc, item) => {
      if (!acc[item.question_id]) acc[item.question_id] = [];
      acc[item.question_id].push(item);
      return acc;
    }, {});

    const studentIds = students.map((student) => student.id);
    let answers = [];
    if (studentIds.length > 0) {
      const answerResult = await pool.query(
        `
          SELECT student_id, question_id, answer_json, score_obtained
          FROM cbt.c_student_answer
          WHERE exam_id = $1 AND student_id = ANY($2::int[])
        `,
        [examId, studentIds],
      );
      answers = answerResult.rows;
    }

    const answersByQuestion = answers.reduce((acc, row) => {
      if (!acc[row.question_id]) acc[row.question_id] = new Map();
      acc[row.question_id].set(row.student_id, row);
      return acc;
    }, {});

    const optionAliasesByQuestion = buildOptionAliasesByQuestion({
      questions,
      optionsByQuestion,
      answerRows: answers,
    });

    const stripHtml = (value) =>
      String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();

    const studentQuestionResults = [];
    const perQuestion = questions.map((question, index) => {
      const answerMap = answersByQuestion[question.id] || new Map();
      const stats = {
        correct_count: 0,
        incorrect_count: 0,
        unanswered_count: 0,
        pending_review_count: 0,
      };

      students.forEach((student) => {
        const status = getQuestionAnswerStatus({
          question,
          answerRow: answerMap.get(student.id),
          questionOptions: optionsByQuestion[question.id] || [],
          optionIdAliasMap: optionAliasesByQuestion[question.id],
        });

        studentQuestionResults.push({
          student_id: student.id,
          student_name: student.name,
          student_nis: student.nis,
          class_id: student.class_id,
          class_name: student.class_name,
          question_id: question.id,
          bloom_level: question.bloom_level,
          bloom_label: getBloomLevelLabel(question.bloom_level),
          status,
        });

        if (status === "correct") stats.correct_count += 1;
        else if (status === "incorrect") stats.incorrect_count += 1;
        else if (status === "pending_review") stats.pending_review_count += 1;
        else stats.unanswered_count += 1;
      });

      return {
        id: question.id,
        no: index + 1,
        q_type: question.q_type,
        bloom_level: question.bloom_level,
        bloom_label: getBloomLevelLabel(question.bloom_level),
        question: stripHtml(question.content),
        score_point: question.score_point || 0,
        total_students: totalStudents,
        ...stats,
        correct_percentage:
          totalStudents > 0
            ? Number(((stats.correct_count / totalStudents) * 100).toFixed(2))
            : 0,
      };
    });

    const bloomSummaryMap = new Map();
    perQuestion.forEach((item) => {
      const key = item.bloom_level ?? "none";
      if (!bloomSummaryMap.has(key)) {
        bloomSummaryMap.set(key, {
          bloom_level: item.bloom_level,
          bloom_label: getBloomLevelLabel(item.bloom_level),
          total_questions: 0,
          total_students: totalStudents,
          correct_count: 0,
          incorrect_count: 0,
          unanswered_count: 0,
          pending_review_count: 0,
        });
      }

      const current = bloomSummaryMap.get(key);
      current.total_questions += 1;
      current.correct_count += item.correct_count;
      current.incorrect_count += item.incorrect_count;
      current.unanswered_count += item.unanswered_count;
      current.pending_review_count += item.pending_review_count;
    });

    const byBloomLevel = [...bloomSummaryMap.values()].map((item) => {
      const totalAttempts = item.total_questions * item.total_students;
      return {
        ...item,
        correct_percentage:
          totalAttempts > 0
            ? Number(((item.correct_count / totalAttempts) * 100).toFixed(2))
            : 0,
      };
    });

    return res.json({
      exam: { id: examOwner.id, name: examOwner.name },
      total_students: totalStudents,
      classes,
      students,
      student_question_results: studentQuestionResults,
      per_question: perQuestion,
      by_bloom_level: byBloomLevel,
    });
  }),
);

// 2.10.06 GET Exam Item Analysis (difficulty, validity, reliability)
router.get(
  "/exam-analysis/:exam_id/item-analysis",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const examId = parseInt(req.params.exam_id, 10);
    const user = req.user;
    const includeEssayRaw = String(req.query.include_essay || "0").toLowerCase();
    const includeEssay =
      includeEssayRaw === "1" ||
      includeEssayRaw === "true" ||
      includeEssayRaw === "yes";

    if (!Number.isInteger(examId)) {
      return res.status(400).json({ message: "Exam ID tidak valid" });
    }

    const examCheck = await pool.query(
      `
        SELECT e.id, e.name, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const rosterPeriodeId = await getActivePeriodeId(
      pool,
      examOwner.homebase_id || user.homebase_id,
    );

    const rosterResult = await pool.query(
      `
        WITH ${STUDENT_CLASS_CTE}
        SELECT DISTINCT
          sc.user_id as id,
          sc.nis,
          sc.full_name as name,
          sc.class_id,
          c.name as class_name
        FROM cbt.c_exam_class ec
        JOIN a_class c ON c.id = ec.class_id
        JOIN student_class sc ON sc.class_id = c.id
        WHERE ec.exam_id = $1
        ORDER BY c.name ASC, sc.full_name ASC
      `,
      [examId, rosterPeriodeId],
    );

    const students = rosterResult.rows;

    const questionResult = await pool.query(
      `
        SELECT q.id, q.q_type, q.bloom_level, q.content, q.score_point
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        LEFT JOIN cbt.c_question_group qg ON qg.id = q.group_id
        WHERE e.id = $1
        ORDER BY COALESCE(qg.order_no, q.id), COALESCE(q.group_order, 0), q.id
      `,
      [examId],
    );

    const questions = questionResult.rows;
    const stripHtml = (value) =>
      String(value || "")
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim();

    if (questions.length === 0) {
      return res.json({
        exam: { id: examOwner.id, name: examOwner.name },
        include_essay: includeEssay,
        total_questions: 0,
        analyzed_questions: 0,
        excluded_essay_questions: 0,
        total_students: students.length,
        analyzed_students: 0,
        sample_warning: false,
        sample_warning_message: null,
        summary: {
          cronbach_alpha: null,
          cronbach_alpha_key: "unknown",
          cronbach_alpha_label: "Tidak dihitung",
          average_difficulty: 0,
          average_point_biserial: null,
          average_discrimination_index: null,
          reject_count: 0,
          discard_count: 0,
          retire_count: 0,
          keep_count: 0,
          alpha_item_count: 0,
        },
        per_question: [],
        rejected_questions: [],
      });
    }

    const questionIds = questions.map((q) => q.id);
    const optionResult = await pool.query(
      `
        SELECT id, question_id, label, content, is_correct, score_point
        FROM cbt.c_question_options
        WHERE question_id = ANY($1::int[])
        ORDER BY id ASC
      `,
      [questionIds],
    );

    const optionsByQuestion = optionResult.rows.reduce((acc, item) => {
      if (!acc[item.question_id]) acc[item.question_id] = [];
      acc[item.question_id].push(item);
      return acc;
    }, {});

    const studentIds = students.map((student) => student.id);
    let answers = [];
    if (studentIds.length > 0) {
      const answerResult = await pool.query(
        `
          SELECT student_id, question_id, answer_json, score_obtained
          FROM cbt.c_student_answer
          WHERE exam_id = $1 AND student_id = ANY($2::int[])
        `,
        [examId, studentIds],
      );
      answers = answerResult.rows;
    }

    const answersByQuestion = answers.reduce((acc, row) => {
      if (!acc[row.question_id]) acc[row.question_id] = new Map();
      acc[row.question_id].set(row.student_id, row);
      return acc;
    }, {});

    const optionAliasesByQuestion = buildOptionAliasesByQuestion({
      questions,
      optionsByQuestion,
      answerRows: answers,
    });

    const analysisQuestions = questions.map((question, index) => ({
      ...question,
      no: index + 1,
      question: stripHtml(question.content),
    }));

    const answeredStudentIds = new Set(answers.map((row) => row.student_id));
    const participatingStudents = students.filter((student) =>
      answeredStudentIds.has(student.id),
    );

    const analysis = computeItemAnalysis({
      questions: analysisQuestions,
      students: participatingStudents,
      includeEssay,
      getStatus: (studentId, question) =>
        getQuestionAnswerStatus({
          question,
          answerRow: answersByQuestion[question.id]?.get(studentId),
          questionOptions: optionsByQuestion[question.id] || [],
          optionIdAliasMap: optionAliasesByQuestion[question.id],
        }),
    });

    analysis.total_students = students.length;

    return res.json({
      exam: { id: examOwner.id, name: examOwner.name },
      ...analysis,
    });
  }),
);

// 2.10.1 PUT Score for Student Answer (Teacher/Admin)
router.put(
  "/exam-attendance/:exam_id/student/:student_id/answers/:question_id/score",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const questionId = parseInt(req.params.question_id, 10);
    const { score } = req.body || {};
    const user = req.user;

    if (
      !Number.isInteger(examId) ||
      !Number.isInteger(studentId) ||
      !Number.isInteger(questionId)
    ) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const numericScore = Number(score);
    if (Number.isNaN(numericScore)) {
      return res.status(400).json({ message: "Nilai tidak valid" });
    }

    const examCheck = await client.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const questionCheck = await client.query(
      `
        SELECT q.id, q.q_type, q.score_point
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        WHERE q.id = $1 AND e.id = $2
        LIMIT 1
      `,
      [questionId, examId],
    );

    if (questionCheck.rowCount === 0) {
      return res.status(404).json({ message: "Soal tidak ditemukan" });
    }

    const questionRow = questionCheck.rows[0];
    const maxScore = Number(questionRow.score_point || 0);
    const clampedScore = Math.max(0, Math.min(numericScore, maxScore || numericScore));

    await client.query(
      `
        INSERT INTO cbt.c_student_answer (exam_id, student_id, question_id, score_obtained)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (exam_id, student_id, question_id)
        DO UPDATE SET score_obtained = EXCLUDED.score_obtained, updated_at = NOW()
      `,
      [examId, studentId, questionId, clampedScore],
    );

    if ([3, 4].includes(Number(questionRow.q_type))) {
      await client.query(
        `
          INSERT INTO cbt.c_answer_review (
            exam_id,
            student_id,
            question_id,
            review_status,
            grading_source,
            total_score,
            reviewer_id,
            reviewed_at
          )
          VALUES ($1, $2, $3, 'reviewed', 'manual', $4, $5, NOW())
          ON CONFLICT (exam_id, student_id, question_id)
          DO UPDATE SET
            total_score = EXCLUDED.total_score,
            grading_source = CASE
              WHEN cbt.c_answer_review.grading_source = 'ai' THEN 'hybrid'
              WHEN cbt.c_answer_review.grading_source = 'hybrid' THEN 'hybrid'
              ELSE 'manual'
            END,
            reviewer_id = EXCLUDED.reviewer_id,
            reviewed_at = NOW(),
            review_status = CASE
              WHEN cbt.c_answer_review.review_status = 'finalized'
                THEN 'finalized'
              ELSE 'reviewed'
            END,
            updated_at = NOW()
        `,
        [examId, studentId, questionId, clampedScore, user.id],
      );
    }

    return res.json({
      message: "Nilai tersimpan",
      data: { score: clampedScore },
    });
  }),
);

// 2.10.2 PUT Rubric Score for Student Essay Answer (Teacher/Admin)
router.put(
  "/exam-attendance/:exam_id/student/:student_id/answers/:question_id/rubric/:rubric_id",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const questionId = parseInt(req.params.question_id, 10);
    const rubricId = parseInt(req.params.rubric_id, 10);
    const { score, feedback = "", source = "manual" } = req.body || {};
    const user = req.user;

    if (
      !Number.isInteger(examId) ||
      !Number.isInteger(studentId) ||
      !Number.isInteger(questionId) ||
      !Number.isInteger(rubricId)
    ) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const numericScore = Number(score);
    if (Number.isNaN(numericScore) || numericScore < 0) {
      return res.status(400).json({ message: "Nilai rubric tidak valid" });
    }

    const normalizedSource = ["manual", "ai"].includes(source) ? source : "manual";

    const examCheck = await client.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const questionCheck = await client.query(
      `
        SELECT q.id, q.q_type, q.score_point
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        WHERE q.id = $1 AND e.id = $2
        LIMIT 1
      `,
      [questionId, examId],
    );

    if (questionCheck.rowCount === 0) {
      return res.status(404).json({ message: "Soal tidak ditemukan" });
    }
    const questionRow = questionCheck.rows[0];
    if (Number(questionRow.q_type) !== 3) {
      return res.status(400).json({ message: "Rubric hanya untuk soal uraian" });
    }

    const rubricCheck = await client.query(
      `
        SELECT id, max_score
        FROM cbt.c_question_rubric
        WHERE id = $1 AND question_id = $2
        LIMIT 1
      `,
      [rubricId, questionId],
    );

    if (rubricCheck.rowCount === 0) {
      return res.status(404).json({ message: "Rubric tidak ditemukan" });
    }
    const rubricRow = rubricCheck.rows[0];
    if (numericScore > Number(rubricRow.max_score || 0)) {
      return res.status(400).json({
        message: `Nilai rubric melebihi maksimum aspek (${rubricRow.max_score})`,
      });
    }

    const reviewResult = await client.query(
      `
        INSERT INTO cbt.c_answer_review (
          exam_id,
          student_id,
          question_id,
          review_status,
          grading_source,
          reviewer_id,
          reviewed_at
        )
        VALUES ($1, $2, $3, 'reviewed', $4, $5, NOW())
        ON CONFLICT (exam_id, student_id, question_id)
        DO UPDATE SET
          grading_source = CASE
            WHEN cbt.c_answer_review.grading_source = 'ai' AND EXCLUDED.grading_source = 'manual'
              THEN 'hybrid'
            ELSE EXCLUDED.grading_source
          END,
          reviewer_id = EXCLUDED.reviewer_id,
          reviewed_at = NOW(),
          review_status = CASE
            WHEN cbt.c_answer_review.review_status = 'finalized'
              THEN cbt.c_answer_review.review_status
            ELSE 'reviewed'
          END,
          total_score = COALESCE(cbt.c_answer_review.total_score, 0),
          updated_at = NOW()
        RETURNING id, review_status
      `,
      [examId, studentId, questionId, normalizedSource, user.id],
    );

    const reviewId = reviewResult.rows[0].id;
    const reviewStatus = reviewResult.rows[0].review_status || "reviewed";

    await client.query(
      `
        INSERT INTO cbt.c_answer_review_detail (
          review_id,
          question_rubric_id,
          score,
          feedback,
          source
        )
        VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT (review_id, question_rubric_id)
        DO UPDATE SET
          score = EXCLUDED.score,
          feedback = EXCLUDED.feedback,
          source = EXCLUDED.source,
          updated_at = NOW()
      `,
      [reviewId, rubricId, numericScore, String(feedback || ""), normalizedSource],
    );

    const totalResult = await client.query(
      `
        SELECT total_score
        FROM cbt.c_answer_review
        WHERE id = $1
        LIMIT 1
      `,
      [reviewId],
    );
    const totalScore = Number(totalResult.rows[0]?.total_score || 0);
    const clampedTotal = Math.max(
      0,
      Math.min(totalScore, Number(questionRow.score_point || 0)),
    );

    await client.query(
      `
        UPDATE cbt.c_answer_review
        SET total_score = $1, updated_at = NOW()
        WHERE id = $2
      `,
      [clampedTotal, reviewId],
    );

    await client.query(
      `
        INSERT INTO cbt.c_student_answer (exam_id, student_id, question_id, score_obtained)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (exam_id, student_id, question_id)
        DO UPDATE SET score_obtained = EXCLUDED.score_obtained, updated_at = NOW()
      `,
      [examId, studentId, questionId, clampedTotal],
    );

    return res.json({
      message: "Nilai rubric tersimpan",
      data: {
        review_id: reviewId,
        review_status: reviewStatus,
        total_score: clampedTotal,
      },
    });
  }),
);

// 2.10.3 PUT Finalize Manual Review (Teacher/Admin)
router.put(
  "/exam-attendance/:exam_id/student/:student_id/answers/:question_id/finalize",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const examId = parseInt(req.params.exam_id, 10);
    const studentId = parseInt(req.params.student_id, 10);
    const questionId = parseInt(req.params.question_id, 10);
    const user = req.user;

    if (
      !Number.isInteger(examId) ||
      !Number.isInteger(studentId) ||
      !Number.isInteger(questionId)
    ) {
      return res.status(400).json({ message: "Parameter tidak valid" });
    }

    const examCheck = await client.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
        LIMIT 1
      `,
      [examId],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];
    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }
    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const questionCheck = await client.query(
      `
        SELECT q.id, q.q_type, q.score_point
        FROM cbt.c_question q
        JOIN cbt.c_exam e ON e.bank_id = q.bank_id
        WHERE q.id = $1 AND e.id = $2
        LIMIT 1
      `,
      [questionId, examId],
    );
    if (questionCheck.rowCount === 0) {
      return res.status(404).json({ message: "Soal tidak ditemukan" });
    }

    const questionRow = questionCheck.rows[0];
    if (![3, 4].includes(Number(questionRow.q_type))) {
      return res.status(400).json({
        message: "Finalisasi hanya untuk soal uraian atau jawaban singkat",
      });
    }

    const answerResult = await client.query(
      `
        SELECT score_obtained
        FROM cbt.c_student_answer
        WHERE exam_id = $1 AND student_id = $2 AND question_id = $3
        LIMIT 1
      `,
      [examId, studentId, questionId],
    );
    const currentScore = Number(answerResult.rows[0]?.score_obtained || 0);

    const reviewCheck = await client.query(
      `
        SELECT id, review_status, total_score
        FROM cbt.c_answer_review
        WHERE exam_id = $1 AND student_id = $2 AND question_id = $3
        LIMIT 1
      `,
      [examId, studentId, questionId],
    );
    let reviewRow = reviewCheck.rows[0];
    if (!reviewRow) {
      const insertReviewResult = await client.query(
        `
          INSERT INTO cbt.c_answer_review (
            exam_id,
            student_id,
            question_id,
            review_status,
            grading_source,
            total_score,
            reviewer_id,
            reviewed_at
          )
          VALUES ($1, $2, $3, 'reviewed', 'manual', $4, $5, NOW())
          RETURNING id, review_status, total_score
        `,
        [examId, studentId, questionId, currentScore, user.id],
      );
      reviewRow = insertReviewResult.rows[0];
    }

    if (reviewRow.review_status === "finalized") {
      return res.json({
        message: "Review sudah difinalisasi",
        data: {
          review_id: reviewRow.id,
          review_status: "finalized",
          total_score: Number(reviewRow.total_score || 0),
        },
      });
    }

    const finalTotal = Math.max(
      0,
      Math.min(
        Number(
          reviewRow.total_score !== null && reviewRow.total_score !== undefined
            ? reviewRow.total_score
            : currentScore,
        ),
        Number(questionRow.score_point || 0),
      ),
    );

    await client.query(
      `
        UPDATE cbt.c_answer_review
        SET
          total_score = $1,
          review_status = 'finalized',
          grading_source = CASE
            WHEN grading_source = 'manual' THEN 'manual'
            ELSE grading_source
          END,
          reviewer_id = $2,
          finalized_at = NOW(),
          reviewed_at = COALESCE(reviewed_at, NOW()),
          updated_at = NOW()
        WHERE id = $3
      `,
      [finalTotal, user.id, reviewRow.id],
    );

    await client.query(
      `
        INSERT INTO cbt.c_student_answer (exam_id, student_id, question_id, score_obtained)
        VALUES ($1, $2, $3, $4)
        ON CONFLICT (exam_id, student_id, question_id)
        DO UPDATE SET score_obtained = EXCLUDED.score_obtained, updated_at = NOW()
      `,
      [examId, studentId, questionId, finalTotal],
    );

    return res.json({
      message: "Review berhasil difinalisasi",
      data: {
        review_id: reviewRow.id,
        review_status: "finalized",
        total_score: finalTotal,
      },
    });
  }),
);

// 3. CREATE Jadwal Ujian
router.post(
  "/create-exam",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const {
      bank_id,
      name,
      duration_minutes,
      token,
      is_active = true,
      is_shuffle = false,
      grade_id,
      class_ids = [],
      teacher_id,
      violation_tolerance,
      violation_duration_seconds,
    } = req.body;

    const user = req.user;

    if (!bank_id || !name || !duration_minutes) {
      return res.status(400).json({ message: "Form belum lengkap" });
    }

    await ensureExamSecuritySchema();

    const toleranceSetting = parseViolationSetting(
      violation_tolerance,
      "Toleransi pelanggaran",
    );
    if (toleranceSetting.error) {
      return res.status(400).json({ message: toleranceSetting.error });
    }
    const durationSetting = parseViolationSetting(
      violation_duration_seconds,
      "Durasi pelanggaran",
    );
    if (durationSetting.error) {
      return res.status(400).json({ message: durationSetting.error });
    }

    const teacherScope = await ensureTeacherScope({
      pool: client,
      user,
      teacherId: teacher_id ? parseInt(teacher_id, 10) : null,
    });

    if (!teacherScope.ok) {
      return res
        .status(teacherScope.status)
        .json({ message: teacherScope.message });
    }

    const bankCheck = await validateBankOwnership({
      pool: client,
      bankId: parseInt(bank_id, 10),
      teacherId: teacherScope.teacherId,
      user,
    });

    if (!bankCheck.ok) {
      return res.status(bankCheck.status).json({ message: bankCheck.message });
    }

    const classIdsNormalized = normalizeIdArray(class_ids);
    const classResult = await resolveClassIds({
      pool: client,
      classIds: classIdsNormalized,
      gradeId: grade_id ? parseInt(grade_id, 10) : null,
      homebaseId: user.homebase_id,
    });

    if (!classResult.ok) {
      return res
        .status(classResult.status)
        .json({ message: classResult.message });
    }

    const finalToken =
      typeof token === "string" && token.trim().length > 0
        ? token.trim()
        : generateToken();

    const insertExam = await client.query(
      `
        INSERT INTO cbt.c_exam
          (
            bank_id,
            name,
            duration_minutes,
            token,
            is_active,
            is_shuffle,
            grade_id,
            violation_tolerance,
            violation_duration_seconds
          )
        VALUES 
          ($1, $2, $3, $4, $5, $6, $7, $8, $9)
        RETURNING id
      `,
      [
        parseInt(bank_id, 10),
        name,
        parseInt(duration_minutes, 10),
        finalToken,
        is_active,
        is_shuffle,
        parseInt(grade_id, 10),
        toleranceSetting.value,
        durationSetting.value,
      ],
    );

    const examId = insertExam.rows[0].id;

    await client.query(
      `
        INSERT INTO cbt.c_exam_class (exam_id, class_id)
        SELECT $1, unnest($2::int[])
      `,
      [examId, classResult.classIds],
    );

    res.json({ message: "Jadwal ujian berhasil dibuat", id: examId });
  }),
);

// 4. UPDATE Jadwal Ujian
router.put(
  "/update-exam/:id",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id } = req.params;
    const {
      bank_id,
      name,
      duration_minutes,
      token,
      is_active = true,
      is_shuffle = false,
      grade_id,
      class_ids = [],
      teacher_id,
      violation_tolerance,
      violation_duration_seconds,
    } = req.body;

    const user = req.user;

    await ensureExamSecuritySchema();

    const examCheck = await client.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
      `,
      [id],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Jadwal ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];

    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    const teacherScope = await ensureTeacherScope({
      pool: client,
      user,
      teacherId: teacher_id ? parseInt(teacher_id, 10) : null,
    });

    if (!teacherScope.ok) {
      return res
        .status(teacherScope.status)
        .json({ message: teacherScope.message });
    }

    if (!bank_id || !name || !duration_minutes) {
      return res.status(400).json({ message: "Form belum lengkap" });
    }

    const toleranceSetting = parseViolationSetting(
      violation_tolerance,
      "Toleransi pelanggaran",
    );
    if (toleranceSetting.error) {
      return res.status(400).json({ message: toleranceSetting.error });
    }
    const durationSetting = parseViolationSetting(
      violation_duration_seconds,
      "Durasi pelanggaran",
    );
    if (durationSetting.error) {
      return res.status(400).json({ message: durationSetting.error });
    }

    const bankCheck = await validateBankOwnership({
      pool: client,
      bankId: parseInt(bank_id, 10),
      teacherId: teacherScope.teacherId,
      user,
    });

    if (!bankCheck.ok) {
      return res.status(bankCheck.status).json({ message: bankCheck.message });
    }

    const classIdsNormalized = normalizeIdArray(class_ids);
    const classResult = await resolveClassIds({
      pool: client,
      classIds: classIdsNormalized,
      gradeId: grade_id ? parseInt(grade_id, 10) : null,
      homebaseId: user.homebase_id,
    });

    if (!classResult.ok) {
      return res
        .status(classResult.status)
        .json({ message: classResult.message });
    }

    await client.query(
      `
        UPDATE cbt.c_exam
        SET bank_id = $1,
            name = $2,
            duration_minutes = $3,
            token = COALESCE($4, token),
            is_active = $5,
            is_shuffle = $6,
            grade_id = $7,
            violation_tolerance = $8,
            violation_duration_seconds = $9
        WHERE id = $10
      `,
      [
        parseInt(bank_id, 10),
        name,
        parseInt(duration_minutes, 10),
        token || null,
        is_active,
        is_shuffle,
        parseInt(grade_id, 10),
        toleranceSetting.value,
        durationSetting.value,
        id,
      ],
    );

    await client.query(`DELETE FROM cbt.c_exam_class WHERE exam_id = $1`, [id]);
    await client.query(
      `
        INSERT INTO cbt.c_exam_class (exam_id, class_id)
        SELECT $1, unnest($2::int[])
      `,
      [id, classResult.classIds],
    );

    res.json({ message: "Jadwal ujian berhasil diperbarui" });
  }),
);

// 5. DELETE Jadwal Ujian
router.delete(
  "/delete-exam/:id",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id } = req.params;
    const user = req.user;

    const examCheck = await client.query(
      `
        SELECT e.id, b.teacher_id, ut.homebase_id
        FROM cbt.c_exam e
        JOIN cbt.c_bank b ON e.bank_id = b.id
        LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
        WHERE e.id = $1
      `,
      [id],
    );

    if (examCheck.rowCount === 0) {
      return res.status(404).json({ message: "Jadwal ujian tidak ditemukan" });
    }

    const examOwner = examCheck.rows[0];

    if (user.role === "teacher" && examOwner.teacher_id !== user.id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    if (user.role === "admin" && examOwner.homebase_id !== user.homebase_id) {
      return res.status(403).json({ message: "Akses tidak diizinkan" });
    }

    await client.query(`DELETE FROM cbt.c_exam WHERE id = $1`, [id]);
    res.json({ message: "Jadwal ujian berhasil dihapus" });
  }),
);

export default router;
