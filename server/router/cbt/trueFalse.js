// Soal Benar / Salah (q_type 5).
//
// Format pernyataan (baru): satu soal berisi beberapa pernyataan. Tiap pernyataan
// adalah satu baris cbt.c_question_options:
//   content     = teks pernyataan (rich text)
//   is_correct  = kunci (true = Benar, false = Salah)
//   score_point = poin pernyataan itu
// Jawaban siswa (answer_json): { "<option_id>": true | false }.
// Bobot soal (c_question.score_point) = jumlah poin semua pernyataan.
//
// Format lama: dua opsi "Benar"/"Salah" dengan score_point NULL dan jawaban
// berupa id opsi yang dipilih. Tetap dinilai dengan cara lama.
import pool from "../../config/connection.js";

let optionScoreReady = null;

// Sama dengan database/patches/20261204_cbt_statements_network.sql.
export const ensureOptionScoreColumn = () => {
  if (optionScoreReady) return optionScoreReady;

  optionScoreReady = (async () => {
    const existing = await pool.query(
      `
        SELECT 1
        FROM information_schema.columns
        WHERE table_schema = 'cbt'
          AND table_name = 'c_question_options'
          AND column_name = 'score_point'
        LIMIT 1
      `,
    );
    if (existing.rowCount > 0) return;
    try {
      await pool.query(
        `ALTER TABLE cbt.c_question_options ADD COLUMN IF NOT EXISTS score_point numeric(6,2)`,
      );
    } catch (error) {
      error.message = `Kolom cbt.c_question_options.score_point belum ada dan gagal ditambahkan (jalankan database/patches/20261204_cbt_statements_network.sql): ${error.message}`;
      throw error;
    }
  })().catch((error) => {
    optionScoreReady = null;
    throw error;
  });

  return optionScoreReady;
};

const hasValue = (value) => value !== null && value !== undefined && value !== "";

export const isStatementTrueFalse = (question, options = []) =>
  Number(question?.q_type) === 5 &&
  options.some((option) => hasValue(option?.score_point));

const parseBool = (value) => {
  if (value === true || value === false) return value;
  const text = String(value ?? "").trim().toLowerCase();
  if (["true", "benar", "b", "1"].includes(text)) return true;
  if (["false", "salah", "s", "0"].includes(text)) return false;
  return null;
};

/** answer_json → Map<optionId, boolean>. Menerima objek {id: bool} atau [{id, value}]. */
export const readStatementAnswers = (value) => {
  const result = new Map();
  if (!value || typeof value !== "object") return result;

  const source = Array.isArray(value)
    ? value.map((item) => [item?.id ?? item?.option_id, item?.value ?? item?.answer])
    : Object.entries(value.statements && typeof value.statements === "object"
        ? value.statements
        : value);

  source.forEach(([rawId, rawValue]) => {
    const id = parseInt(rawId, 10);
    const answer = parseBool(rawValue);
    if (Number.isInteger(id) && answer !== null) result.set(id, answer);
  });
  return result;
};

/** Buang id yang bukan pernyataan soal ini; hasil siap disimpan ke answer_json. */
export const sanitizeStatementAnswer = (answer, optionIds = []) => {
  const valid = new Set(optionIds.map((id) => Number(id)));
  const out = {};
  readStatementAnswers(answer).forEach((value, id) => {
    if (valid.has(id)) out[id] = value;
  });
  return out;
};

export const scoreStatementAnswer = (options = [], answerValue) => {
  const answers = readStatementAnswers(answerValue);
  let score = 0;
  let maxScore = 0;
  let correctCount = 0;
  options.forEach((option) => {
    const points = Number(option.score_point) || 0;
    maxScore += points;
    if (!answers.has(option.id)) return;
    if (answers.get(option.id) === Boolean(option.is_correct)) {
      score += points;
      correctCount += 1;
    }
  });
  return {
    score: Number(score.toFixed(2)),
    maxScore: Number(maxScore.toFixed(2)),
    answeredCount: answers.size,
    correctCount,
    total: options.length,
  };
};

export const hasStatementAnswer = (answerValue) =>
  readStatementAnswers(answerValue).size > 0;
