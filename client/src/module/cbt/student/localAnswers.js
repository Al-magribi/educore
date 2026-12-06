// Salinan jawaban ujian di perangkat siswa (localStorage).
//
// Setiap perubahan jawaban dicatat dulu di sini dengan nomor urut (seq),
// lalu dikirim ke server. Catatan dianggap tertunda selama seq > synced_seq.
// Isinya hanya id soal + jawaban (tanpa teks soal) dan terikat ke satu sesi
// ujian (attempt_id = id c_exam_attendance): bila pengawas mengulang ujian,
// salinan sesi lama tidak ikut terkirim ke sesi baru. Setelah ujian selesai,
// salinan tetap bisa diunduh siswa dari daftar ujian, lalu dibuang otomatis
// 3 hari kemudian (pruneLocalAnswers; perangkat lab dipakai bergantian).
const PREFIX = "educore:cbt-answers:v2";
const LEGACY_PREFIX = "educore:cbt-answers:";
const VERSION = 2;
// Salinan ujian yang sudah selesai disimpan sebentar untuk berjaga-jaga,
// salinan lain dibuang bila tidak tersentuh selama ini.
const FINISHED_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const STALE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

const storageKey = (studentId, examId) => `${PREFIX}:${studentId}:${examId}`;
const legacyKey = (studentId, examId) => `${LEGACY_PREFIX}${studentId}:${examId}`;

// Cache di memori: halaman ujian menulis tiap ketikan, jadi hindari parse
// ulang seluruh salinan setiap kali. Tab lain yang menulis membatalkan cache.
const cache = new Map();
if (typeof window !== "undefined") {
  window.addEventListener("storage", (event) => {
    if (!event.key) cache.clear();
    else cache.delete(event.key);
  });
}

const safeRead = (key) => {
  if (cache.has(key)) return cache.get(key);
  try {
    const raw = window.localStorage.getItem(key);
    const value = raw ? JSON.parse(raw) : null;
    cache.set(key, value);
    return value;
  } catch {
    return null;
  }
};

const safeWrite = (key, value) => {
  cache.set(key, value);
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};

const safeRemove = (key) => {
  cache.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // abaikan
  }
};

let lastSeq = 0;
/** Nomor urut naik terus di perangkat ini (berbasis waktu, tidak pernah mundur). */
const nextSeq = (floor = 0) => {
  lastSeq = Math.max(Date.now(), lastSeq + 1, Number(floor) + 1);
  return lastSeq;
};

const QUESTION_TYPE_LABELS = {
  1: "PG Tunggal",
  2: "PG Multi",
  3: "Uraian",
  4: "Isian Singkat",
  5: "Benar / Salah",
  6: "Menjodohkan",
};

export const stripHtml = (value) =>
  String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const optionLetter = (index) => String.fromCharCode(65 + index);

/** Jawaban mentah → teks yang bisa dibaca manusia. */
export const describeAnswer = (question, value) => {
  if (value === null || value === undefined || value === "") return "-";
  const options = question?.options || [];
  const findOption = (id) => {
    const index = options.findIndex((option) => String(option.id) === String(id));
    return index >= 0 ? { option: options[index], index } : null;
  };

  switch (Number(question?.q_type)) {
    case 1: {
      const found = findOption(value);
      return found
        ? `${found.option.label || optionLetter(found.index)}. ${stripHtml(found.option.content)}`
        : String(value);
    }
    case 2:
      return (Array.isArray(value) ? value : [value])
        .map((id) => {
          const found = findOption(id);
          return found
            ? `${found.option.label || optionLetter(found.index)}. ${stripHtml(found.option.content)}`
            : String(id);
        })
        .join("; ") || "-";
    case 3:
    case 4:
      return stripHtml(value) || "-";
    case 5: {
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return (
          options
            .map((option, index) => {
              const answer = value[String(option.id)];
              const text = answer === true ? "Benar" : answer === false ? "Salah" : "-";
              return `${index + 1}. ${stripHtml(option.content)} → ${text}`;
            })
            .join("\n") || "-"
        );
      }
      const found = findOption(value);
      return found ? stripHtml(found.option.content) : String(value);
    }
    case 6: {
      const rights = question?.right_options || options;
      const pairs = Array.isArray(value) ? value : [];
      return (
        pairs
          .map((pair) => {
            const left = options.find((option) => String(option.id) === String(pair.leftId));
            const right = rights.find((option) => String(option.id) === String(pair.rightId));
            return `${stripHtml(left?.label) || "-"} → ${stripHtml(right?.content) || "-"}`;
          })
          .join("\n") || "-"
      );
    }
    default:
      return typeof value === "string" ? value : JSON.stringify(value);
  }
};

// JSON dengan kunci objek diurutkan, agar dua jawaban yang isinya sama
// (mis. pernyataan Benar/Salah) dianggap sama walau urutan kuncinya beda.
const stableStringify = (value) => {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value ?? null);
};

export const isSameAnswer = (a, b) => stableStringify(a) === stableStringify(b);

/** Jawaban tidak kosong (dipakai untuk menentukan soal sudah dijawab). */
export const hasAnswerValue = (value) => {
  if (value === null || value === undefined || value === "") return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  if (typeof value === "string") return value.trim() !== "";
  return true;
};

const isPending = (entry) =>
  Number(entry?.seq) > 0 && Number(entry.seq) > (Number(entry.synced_seq) || 0);

/** Salinan versi lama (satu kunci per siswa per ujian, tanpa seq) → entri v2. */
const migrateLegacy = (studentId, examId) => {
  const legacy = safeRead(legacyKey(studentId, examId));
  if (!legacy) return {};
  safeRemove(legacyKey(studentId, examId));
  const answers = {};
  Object.values(legacy.answers || {}).forEach((row) => {
    if (!row?.question_id) return;
    const seq = Date.parse(row.answered_at) || 1;
    answers[row.question_id] = {
      question_id: row.question_id,
      number: row.number,
      q_type: row.q_type,
      ...(row.answer !== undefined ? { answer: row.answer } : {}),
      ...(row.is_doubt !== undefined ? { is_doubt: row.is_doubt } : {}),
      answered_at: row.answered_at || null,
      seq,
      synced_seq: row.synced ? seq : 0,
    };
  });
  return answers;
};

/**
 * Siapkan salinan untuk sesi ujian ini. Salinan sesi lain (ujian diulang
 * pengawas) dibuang. Mengembalikan { reset } bila salinan lama dibuang.
 */
export const openAttemptStore = ({ studentId, examId, attemptId, exam, student }) => {
  if (!studentId || !examId) return { reset: false };
  const key = storageKey(studentId, examId);
  const now = new Date().toISOString();
  let current = safeRead(key);
  let reset = false;

  if (current && attemptId && current.attempt_id && current.attempt_id !== attemptId) {
    reset = Object.values(current.answers || {}).some(isPending);
    current = null;
  }
  if (!current) {
    current = {
      version: VERSION,
      attempt_id: attemptId || null,
      exam: {},
      student: {},
      created_at: now,
      answers: migrateLegacy(studentId, examId),
    };
  }
  current.attempt_id = attemptId || current.attempt_id || null;
  current.exam = { ...current.exam, ...exam };
  current.student = { ...current.student, ...student };
  current.updated_at = now;
  delete current.finished_at;
  safeWrite(key, current);
  return { reset };
};

/**
 * Catat perubahan jawaban dan/atau ragu-ragu untuk satu soal. Jawaban kosong
 * (dihapus) tetap dicatat agar ikut terkirim.
 */
export const recordLocalAnswer = ({
  studentId,
  examId,
  question,
  number,
  answer,
  isDoubt,
}) => {
  if (!studentId || !examId || !question?.id) return null;
  const key = storageKey(studentId, examId);
  const now = new Date().toISOString();
  const current = safeRead(key) || {
    version: VERSION,
    attempt_id: null,
    exam: { id: examId },
    student: { id: studentId },
    created_at: now,
    answers: {},
  };
  const previous = current.answers[question.id] || {};
  const entry = {
    ...previous,
    question_id: question.id,
    number,
    q_type: question.q_type,
    seq: nextSeq(previous.seq),
    synced_seq: Number(previous.synced_seq) || 0,
  };
  if (answer !== undefined) {
    entry.answer = answer;
    entry.answered_at = now;
    // Teks pilihan disimpan agar file unduhan terbaca tanpa data soal.
    entry.answer_text = [3, 4].includes(Number(question.q_type))
      ? undefined
      : describeAnswer(question, answer).slice(0, 2000);
  }
  if (isDoubt !== undefined) entry.is_doubt = Boolean(isDoubt);
  current.answers[question.id] = entry;
  current.updated_at = now;
  safeWrite(key, current);
  return entry;
};

export const readLocalAnswers = (studentId, examId) => {
  if (!studentId || !examId) return null;
  return safeRead(storageKey(studentId, examId)) || safeRead(legacyKey(studentId, examId));
};

/** Perubahan yang belum dikonfirmasi server, siap dikirim. */
export const listPendingAnswers = (studentId, examId) => {
  const current = studentId && examId ? safeRead(storageKey(studentId, examId)) : null;
  return Object.values(current?.answers || {})
    .filter(isPending)
    .sort((a, b) => a.seq - b.seq)
    .map((entry) => ({
      question_id: entry.question_id,
      ...(entry.answer !== undefined ? { answer: entry.answer } : {}),
      ...(entry.is_doubt !== undefined ? { is_doubt: entry.is_doubt } : {}),
      seq: entry.seq,
      answered_at: entry.answered_at || null,
    }));
};

export const countPendingAnswers = (studentId, examId) =>
  listPendingAnswers(studentId, examId).length;

/**
 * Tandai hasil kiriman: [{ question_id, seq, result }]. Semua hasil berarti
 * server sudah menerima (saved/stale/unchanged/late) atau tidak akan pernah
 * menerima (invalid), jadi tidak dikirim ulang. "late" = jawaban susulan.
 */
export const applySyncResults = (studentId, examId, results = []) => {
  const key = storageKey(studentId, examId);
  const current = safeRead(key);
  if (!current) return;
  results.forEach(({ question_id: questionId, seq, result }) => {
    const entry = current.answers[questionId];
    if (!entry) return;
    const confirmed = Number(seq) || 0;
    entry.synced_seq = Math.max(Number(entry.synced_seq) || 0, confirmed);
    if (result === "late") entry.late = true;
    if (result === "invalid") entry.invalid = true;
  });
  safeWrite(key, current);
};

/**
 * Bandingkan dengan jawaban di server saat halaman dimuat. Perubahan lokal
 * yang tertunda tetapi sudah kalah baru dari server (client_seq server >=
 * seq lokal, mis. dari perangkat lain) tidak dikirim lagi.
 */
export const reconcileWithServer = (studentId, examId, serverRows = []) => {
  const key = storageKey(studentId, examId);
  const current = safeRead(key);
  if (!current) return;
  let changed = false;
  serverRows.forEach((row) => {
    const entry = current.answers[row.question_id];
    const serverSeq = Number(row.client_seq) || 0;
    if (entry && isPending(entry) && serverSeq >= entry.seq) {
      entry.synced_seq = entry.seq;
      changed = true;
    }
  });
  if (changed) safeWrite(key, current);
};

export const markLocalExamFinished = (studentId, examId) => {
  const key = storageKey(studentId, examId);
  const current = safeRead(key);
  if (!current) return;
  current.finished_at = new Date().toISOString();
  safeWrite(key, current);
};

export const clearLocalAnswers = (studentId, examId) => {
  if (!studentId || !examId) return;
  safeRemove(storageKey(studentId, examId));
  safeRemove(legacyKey(studentId, examId));
};

/**
 * Buang salinan yang tidak dibutuhkan lagi: ujian selesai lebih dari 3 hari
 * tanpa jawaban tertunda, atau tidak tersentuh 14 hari.
 */
export const pruneLocalAnswers = () => {
  let keys = [];
  try {
    keys = Object.keys(window.localStorage).filter((key) => key.startsWith(LEGACY_PREFIX));
  } catch {
    return;
  }
  const now = Date.now();
  keys.forEach((key) => {
    const data = safeRead(key);
    const updated = Date.parse(data?.updated_at || data?.created_at) || 0;
    const finished = Date.parse(data?.finished_at) || 0;
    const pending = Object.values(data?.answers || {}).some(
      (entry) => isPending(entry) || entry?.synced === false,
    );
    if (
      !data ||
      now - updated > STALE_TTL_MS ||
      (finished && !pending && now - finished > FINISHED_TTL_MS)
    ) {
      safeRemove(key);
    }
  });
};

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium" });
};

const safeFileName = (value) =>
  String(value || "ujian")
    .replace(/[^\w\- ]+/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 60) || "ujian";

const entryStatus = (entry) => {
  if (entry.invalid) return "Ditolak server (soal tidak ditemukan)";
  if (entry.late) return "Masuk sebagai jawaban susulan, menunggu keputusan guru";
  if (isPending(entry) || entry.synced === false) return "Belum terkirim";
  return "Tersimpan di server";
};

/**
 * Unduh jawaban lokal sebagai file teks yang mudah dibaca + data JSON.
 * Pengawas bisa mengimpor file ini di tab Kehadiran (jawaban susulan).
 */
export const downloadLocalAnswers = (studentId, examId) => {
  const data = readLocalAnswers(studentId, examId);
  if (!data) return false;

  const rows = Object.values(data.answers || {}).sort(
    (a, b) => (Number(a.number) || 0) - (Number(b.number) || 0),
  );
  const answeredCount = rows.filter((row) => hasAnswerValue(row.answer)).length;
  const pendingCount = rows.filter((row) => isPending(row) || row.synced === false).length;
  const lines = [
    "JAWABAN UJIAN (SALINAN DI PERANGKAT)",
    "====================================",
    `Ujian         : ${data.exam?.name || "-"}`,
    `Mata Pelajaran: ${data.exam?.subject_name || "-"}`,
    `ID Ujian      : ${data.exam?.id || examId}`,
    `Nama Siswa    : ${data.student?.name || "-"}`,
    `NIS           : ${data.student?.nis || "-"}`,
    `Kelas         : ${data.student?.class_name || "-"}`,
    `Mulai dicatat : ${formatDateTime(data.created_at)}`,
    `Terakhir      : ${formatDateTime(data.updated_at)}`,
    `Selesai       : ${formatDateTime(data.finished_at)}`,
    `Jumlah dijawab: ${answeredCount}`,
    `Belum terkirim: ${pendingCount}`,
    "",
    "Serahkan file ini ke pengawas bila ada jawaban yang belum terkirim.",
    "",
  ];
  rows.forEach((row) => {
    lines.push(
      `--- Soal ${row.number ?? "-"} (${QUESTION_TYPE_LABELS[row.q_type] || row.type_label || "-"}) ---`,
    );
    lines.push(`Jawaban    :`);
    const text =
      row.answer_text ??
      ([3, 4].includes(Number(row.q_type)) ? stripHtml(row.answer) || "-" : "-");
    lines.push(
      String(text)
        .split("\n")
        .map((line) => `  ${line}`)
        .join("\n"),
    );
    lines.push(`Ragu-ragu  : ${row.is_doubt ? "Ya" : "Tidak"}`);
    lines.push(`Dijawab    : ${formatDateTime(row.answered_at)}`);
    lines.push(`Status     : ${entryStatus(row)}`);
    lines.push("");
  });
  lines.push("====================================");
  lines.push("DATA MENTAH (JSON)");
  lines.push(JSON.stringify(data, null, 2));

  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `jawaban-${safeFileName(data.exam?.name)}-${safeFileName(data.student?.name)}.txt`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
};
