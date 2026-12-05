// Salinan jawaban ujian di perangkat siswa (localStorage). Dipakai sebagai
// cadangan bila koneksi bermasalah dan bisa diunduh dari daftar ujian
// ("Download Jawaban"). Satu kunci per siswa per ujian.
const PREFIX = "educore:cbt-answers";

const storageKey = (studentId, examId) => `${PREFIX}:${studentId}:${examId}`;

const safeRead = (key) => {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const safeWrite = (key, value) => {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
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
        .join("; ");
    case 3:
    case 4:
      return stripHtml(value) || "-";
    case 5: {
      if (question?.tf_mode === "statements" && typeof value === "object") {
        return options
          .map((option, index) => {
            const answer = value[String(option.id)];
            const text = answer === true ? "Benar" : answer === false ? "Salah" : "-";
            return `${index + 1}. ${stripHtml(option.content)} → ${text}`;
          })
          .join("\n");
      }
      const found = findOption(value);
      return found ? stripHtml(found.option.content) : String(value);
    }
    case 6: {
      const rights = question?.right_options || [];
      const pairs = Array.isArray(value) ? value : [];
      return pairs
        .map((pair) => {
          const left = options.find((option) => String(option.id) === String(pair.leftId));
          const right = rights.find((option) => String(option.id) === String(pair.rightId));
          return `${stripHtml(left?.label) || "-"} → ${stripHtml(right?.content) || "-"}`;
        })
        .join("\n");
    }
    default:
      return typeof value === "string" ? value : JSON.stringify(value);
  }
};

/**
 * Simpan satu jawaban. meta: { exam, student }, question: objek soal dari
 * server, number: nomor soal di layar.
 */
export const saveLocalAnswer = ({
  studentId,
  exam,
  student,
  question,
  number,
  answer,
  isDoubt,
  synced = false,
}) => {
  if (!studentId || !exam?.id || !question?.id) return;
  const key = storageKey(studentId, exam.id);
  const now = new Date().toISOString();
  const current = safeRead(key) || {
    version: 1,
    exam: {},
    student: {},
    created_at: now,
    answers: {},
  };
  current.exam = { ...current.exam, ...exam };
  current.student = { ...current.student, ...student };
  current.updated_at = now;
  const previous = current.answers[question.id] || {};
  const hasAnswer = answer !== undefined;
  current.answers[question.id] = {
    ...previous,
    question_id: question.id,
    number,
    q_type: question.q_type,
    type_label: QUESTION_TYPE_LABELS[question.q_type] || "-",
    question: stripHtml(question.content).slice(0, 500),
    ...(hasAnswer
      ? {
          answer,
          answer_text: describeAnswer(question, answer),
          answered_at: now,
        }
      : {}),
    ...(isDoubt !== undefined ? { is_doubt: Boolean(isDoubt) } : {}),
    synced,
    synced_at: synced ? now : previous.synced_at || null,
  };
  safeWrite(key, current);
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

/**
 * Tandai jawaban sudah tersimpan di server. sentAnswer: nilai yang dikirim;
 * bila siswa sudah mengganti jawabannya sejak itu, salinan lokal tetap
 * "belum tersimpan" agar nilai terbaru dikirim ulang.
 */
export const markLocalAnswerSynced = (studentId, examId, questionId, sentAnswer) => {
  const key = storageKey(studentId, examId);
  const current = safeRead(key);
  if (!current?.answers?.[questionId]) return;
  if (
    sentAnswer !== undefined &&
    !isSameAnswer(current.answers[questionId].answer, sentAnswer)
  ) {
    return;
  }
  current.answers[questionId].synced = true;
  current.answers[questionId].synced_at = new Date().toISOString();
  safeWrite(key, current);
};

export const markLocalExamFinished = (studentId, examId) => {
  const key = storageKey(studentId, examId);
  const current = safeRead(key);
  if (!current) return;
  current.finished_at = new Date().toISOString();
  safeWrite(key, current);
};

export const readLocalAnswers = (studentId, examId) =>
  studentId && examId ? safeRead(storageKey(studentId, examId)) : null;

/** Daftar { question_id, answer, synced } dari salinan lokal yang berisi jawaban. */
export const listLocalAnswers = (studentId, examId) =>
  Object.values(readLocalAnswers(studentId, examId)?.answers || {}).filter(
    (row) => row?.question_id && hasAnswerValue(row.answer),
  );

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

/** Unduh jawaban lokal sebagai file teks yang mudah dibaca + data JSON. */
export const downloadLocalAnswers = (studentId, examId) => {
  const data = readLocalAnswers(studentId, examId);
  if (!data) return false;

  const rows = Object.values(data.answers || {}).sort(
    (a, b) => (Number(a.number) || 0) - (Number(b.number) || 0),
  );
  const answeredCount = rows.filter((row) => row.answer !== undefined).length;
  const lines = [
    "JAWABAN UJIAN (SALINAN DI PERANGKAT)",
    "====================================",
    `Ujian        : ${data.exam?.name || "-"}`,
    `Mata Pelajaran: ${data.exam?.subject_name || "-"}`,
    `ID Ujian     : ${data.exam?.id || examId}`,
    `Nama Siswa   : ${data.student?.name || "-"}`,
    `NIS          : ${data.student?.nis || "-"}`,
    `Kelas        : ${data.student?.class_name || "-"}`,
    `Mulai dicatat: ${formatDateTime(data.created_at)}`,
    `Terakhir     : ${formatDateTime(data.updated_at)}`,
    `Selesai      : ${formatDateTime(data.finished_at)}`,
    `Jumlah dijawab: ${answeredCount}`,
    "",
  ];
  rows.forEach((row) => {
    lines.push(`--- Soal ${row.number ?? "-"} (${row.type_label || "-"}) ---`);
    lines.push(`Pertanyaan : ${row.question || "-"}`);
    lines.push(`Jawaban    :`);
    lines.push(
      String(row.answer_text ?? "-")
        .split("\n")
        .map((line) => `  ${line}`)
        .join("\n"),
    );
    lines.push(`Ragu-ragu  : ${row.is_doubt ? "Ya" : "Tidak"}`);
    lines.push(`Dijawab    : ${formatDateTime(row.answered_at)}`);
    lines.push(
      `Tersimpan di server: ${row.synced ? `Ya (${formatDateTime(row.synced_at)})` : "Belum terkonfirmasi"}`,
    );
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
