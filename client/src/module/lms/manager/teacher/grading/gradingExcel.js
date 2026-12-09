import * as XLSX from "xlsx";
import dayjs from "dayjs";
import { ATTITUDE_ASPECTS, KIND_META, isEmptyValue } from "./gradingUtils";

// Template Excel penilaian guru.
// Struktur: judul (baris 1–3), lalu baris header yang memuat kolom NIS.
// Kolom nilai lama membawa kode di akhir judul, mis. "Bab 1 · 12 Okt 2026 [M10-B825-S1]".
// Kolom tanpa kode (mis. "Nilai Baru 1") dibaca sebagai penilaian baru.

const NEW_SCORE_HEADERS = ["Nilai Baru 1", "Nilai Baru 2", "Nilai Baru 3"];
const FINAL_HEADERS = ["nilai akhir", "nilai ujian akhir", "ujian akhir", "nilai"];
const CODE_PATTERN = /\[([^\]]+)\]\s*$/;

const normalizeHeader = (value) =>
  String(value ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const normalizeName = (value) =>
  String(value ?? "")
    .normalize("NFKD")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

const normalizeNis = (value) => {
  if (isEmptyValue(value)) return "";
  if (typeof value === "number") return String(Math.round(value));
  return String(value).replace(/^'/, "").replace(/\.0+$/, "").trim();
};

const safeFileName = (value) =>
  String(value)
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, "_");

export const scoreColumnHeader = (column) =>
  `${column.chapterTitle}${column.whenLabel ? ` · ${column.whenLabel}` : ""} [${column.type}]`;

const buildGuideSheet = (kind) => {
  const isScoreGrid = kind === "formative" || kind === "summative";
  const rows = [
    [`Panduan Impor ${KIND_META[kind].label}`],
    [],
    ["Langkah", "Keterangan"],
    ["1", "Isi nilai pada sheet Nilai. Sheet Panduan ini tidak dibaca."],
    ["2", "Jangan ubah kolom NIS. Siswa dicocokkan lewat NIS, lalu lewat nama bila NIS kosong."],
    ["3", "Isi angka 0 sampai 100. Sel kosong dilewati dan tidak menghapus nilai yang sudah tersimpan."],
    ["4", "Di halaman Penilaian, klik Impor Excel, unggah file ini, periksa ringkasannya, lalu klik Simpan ke Database."],
  ];
  if (isScoreGrid) {
    rows.push(
      [],
      ["Kolom", "Keterangan"],
      ["Judul berakhiran [kode]", "Penilaian yang sudah ada. Jangan ubah kode di dalam kurung siku agar nilai masuk ke kolom yang benar."],
      ["Nilai Baru 1, 2, 3", "Penilaian baru. Tanggal dan bab dipilih saat impor. Butuh lebih banyak? Tambah kolom dengan judul apa saja, mis. Kuis 4."],
      ["Kolom kosong", "Kolom baru yang tidak berisi nilai diabaikan."],
    );
  }
  if (kind === "attitude") {
    rows.push(
      [],
      ["Kolom", "Keterangan"],
      ["Kinerja s.d. Percaya Diri", "Nilai 0 sampai 100 per aspek."],
      ["Catatan", "Catatan guru untuk siswa, boleh dikosongkan."],
      ["Bulan", "Bulan penilaian dipilih saat impor, bukan dari file."],
    );
  }
  if (kind === "final") {
    rows.push([], ["Semester", "Semester dipilih saat impor, bukan dari file."]);
  }
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [{ wch: 26 }, { wch: 100 }];
  return sheet;
};

/**
 * Unduh template berisi daftar siswa dan nilai yang sudah ada.
 * students: [{ student_id, nis, full_name }]
 * values(studentId, header) -> nilai saat ini untuk kolom tsb.
 */
export const downloadGradingTemplate = ({
  kind,
  subjectName,
  className,
  periodName,
  contextLabel,
  students,
  columns = [],
  getValue,
}) => {
  let headers = ["No", "NIS", "Nama Siswa"];
  let valueKeys = [];

  if (kind === "attitude") {
    headers = [...headers, ...ATTITUDE_ASPECTS.map((aspect) => aspect.label), "Catatan"];
    valueKeys = [...ATTITUDE_ASPECTS.map((aspect) => aspect.key), "teacher_note"];
  } else if (kind === "final") {
    headers = [...headers, "Nilai Akhir"];
    valueKeys = ["final"];
  } else {
    headers = [...headers, ...columns.map(scoreColumnHeader), ...NEW_SCORE_HEADERS];
    valueKeys = [...columns.map((column) => column.key), ...NEW_SCORE_HEADERS.map(() => null)];
  }

  const title = `${KIND_META[kind].label.toUpperCase()} · ${subjectName || "Mapel"} · ${className || "Kelas"}`;
  const info = [periodName, contextLabel].filter(Boolean).join(" · ");
  const body = (students || []).map((student, index) => [
    index + 1,
    String(student.nis || ""),
    student.full_name || "",
    ...valueKeys.map((key) => {
      if (!key) return "";
      const value = getValue?.(student.student_id, key);
      return isEmptyValue(value) ? "" : value;
    }),
  ]);

  const sheet = XLSX.utils.aoa_to_sheet([
    [title],
    [info || "Isi nilai 0–100. Jangan ubah kolom NIS."],
    [],
    headers,
    ...body,
  ]);
  sheet["!cols"] = headers.map((header, index) => ({
    wch: index === 0 ? 5 : index === 2 ? 32 : Math.min(42, Math.max(12, String(header).length + 2)),
  }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, "Nilai");
  XLSX.utils.book_append_sheet(workbook, buildGuideSheet(kind), "Panduan");
  const fileName = safeFileName(
    `Nilai_${KIND_META[kind].label}_${subjectName || "Mapel"}_${className || "Kelas"}${contextLabel ? `_${contextLabel}` : ""}`,
  );
  XLSX.writeFile(workbook, `${fileName}.xlsx`);
};

const readFileAsArrayBuffer = (file) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => resolve(event.target.result);
    reader.onerror = () => reject(new Error("Gagal membaca file."));
    reader.readAsArrayBuffer(file);
  });

const parseCell = (raw) => {
  if (isEmptyValue(raw) || (typeof raw === "string" && !raw.trim())) {
    return { empty: true };
  }
  const text = typeof raw === "number" ? raw : String(raw).trim().replace(",", ".");
  const numberValue = Number(text);
  if (!Number.isFinite(numberValue) || numberValue < 0 || numberValue > 100) {
    return { error: true };
  }
  return { value: Math.round(numberValue) };
};

/**
 * Baca file Excel guru. Mengembalikan baris yang cocok dengan siswa kelas,
 * kolom yang dikenali, dan daftar hal yang perlu dicek.
 */
export const parseGradingFile = async ({ file, kind, students, columns = [] }) => {
  const workbook = XLSX.read(new Uint8Array(await readFileAsArrayBuffer(file)), {
    type: "array",
  });
  const sheetName =
    workbook.SheetNames.find((name) => normalizeHeader(name) === "nilai") ||
    workbook.SheetNames.find((name) => normalizeHeader(name) !== "panduan") ||
    workbook.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    header: 1,
    defval: "",
    raw: true,
  });

  const headerRowIndex = rows
    .slice(0, 15)
    .findIndex((row) =>
      (row || []).some((cell) => ["nis", "nama siswa", "nama"].includes(normalizeHeader(cell))),
    );
  if (headerRowIndex < 0) {
    throw new Error("Baris judul kolom tidak ditemukan. Pastikan ada kolom NIS atau Nama Siswa.");
  }

  const headerRow = rows[headerRowIndex] || [];
  const columnsByType = new Map(columns.map((column) => [column.type, column]));
  const fields = [];
  let nisIndex = -1;
  let nameIndex = -1;

  headerRow.forEach((cell, index) => {
    const header = normalizeHeader(cell);
    if (!header || header === "no" || header === "no.") return;
    if (["nis", "no induk", "nomor induk"].includes(header)) {
      nisIndex = index;
      return;
    }
    if (["nama", "nama siswa"].includes(header)) {
      nameIndex = index;
      return;
    }
    if (kind === "attitude") {
      const aspect = ATTITUDE_ASPECTS.find(
        (item) => normalizeHeader(item.label) === header || item.key === header.replace(/ /g, "_"),
      );
      if (aspect) fields.push({ index, key: aspect.key, label: aspect.label });
      else if (["catatan", "catatan guru", "keterangan"].includes(header)) {
        fields.push({ index, key: "teacher_note", label: "Catatan", isText: true });
      }
      return;
    }
    if (kind === "final") {
      if (FINAL_HEADERS.includes(header) && !fields.length) {
        fields.push({ index, key: "final", label: "Nilai Akhir" });
      }
      return;
    }
    const code = String(cell).match(CODE_PATTERN)?.[1]?.trim();
    if (code && columnsByType.has(code)) {
      const column = columnsByType.get(code);
      fields.push({ index, key: column.key, label: scoreColumnHeader(column), existing: column });
      return;
    }
    const label = String(cell).replace(CODE_PATTERN, "").trim();
    fields.push({ index, key: `new-${index}`, label, isNew: true, staleCode: code || null });
  });

  if (nisIndex < 0 && nameIndex < 0) {
    throw new Error("Kolom NIS tidak ditemukan pada file.");
  }
  if (!fields.length) {
    throw new Error(
      kind === "final"
        ? "Kolom Nilai Akhir tidak ditemukan. Gunakan template dari halaman ini."
        : "Kolom nilai tidak ditemukan. Gunakan template dari halaman ini.",
    );
  }

  const byNis = new Map();
  const byName = new Map();
  (students || []).forEach((student) => {
    const nis = normalizeNis(student.nis);
    if (nis) byNis.set(nis, student);
    const name = normalizeName(student.full_name);
    if (name) byName.set(name, byName.has(name) ? null : student);
  });

  const matches = new Map();
  const issues = [];
  let rowCount = 0;

  rows.slice(headerRowIndex + 1).forEach((row, offset) => {
    const excelRow = headerRowIndex + offset + 2;
    const nis = nisIndex >= 0 ? normalizeNis(row?.[nisIndex]) : "";
    const name = nameIndex >= 0 ? String(row?.[nameIndex] ?? "").trim() : "";
    const hasData = fields.some((field) => !isEmptyValue(row?.[field.index]) && String(row[field.index]).trim());
    if (!nis && !name) return;
    rowCount += 1;

    const student = (nis && byNis.get(nis)) || byName.get(normalizeName(name)) || null;
    if (!student) {
      if (hasData) {
        issues.push(`Baris ${excelRow}: ${name || `NIS ${nis}`} tidak terdaftar di kelas ini.`);
      }
      return;
    }
    if (matches.has(student.student_id)) {
      issues.push(`Baris ${excelRow}: ${student.full_name} muncul lebih dari sekali, baris terakhir yang dipakai.`);
    }

    const values = {};
    fields.forEach((field) => {
      const raw = row?.[field.index];
      if (field.isText) {
        const text = String(raw ?? "").trim();
        if (text) values[field.key] = text;
        return;
      }
      const parsed = parseCell(raw);
      if (parsed.empty) return;
      if (parsed.error) {
        issues.push(`Baris ${excelRow}, ${field.label}: "${raw}" bukan angka 0–100, dilewati.`);
        return;
      }
      values[field.key] = parsed.value;
    });
    matches.set(student.student_id, { student, values });
  });

  const matchList = Array.from(matches.values());
  const usedFields = fields.filter(
    (field) => !field.isNew || matchList.some((match) => match.values[field.key] != null),
  );
  usedFields
    .filter((field) => field.isNew && field.staleCode)
    .forEach((field) => {
      issues.push(`Kolom "${field.label}" sudah dihapus dari sistem, dibaca sebagai penilaian baru.`);
    });

  return {
    fileName: file.name,
    rowCount,
    fields: usedFields,
    matches: matchList,
    issues,
    valueCount: matchList.reduce(
      (sum, match) =>
        sum +
        usedFields.filter((field) => !field.isText && match.values[field.key] != null).length,
      0,
    ),
    readAt: dayjs().toISOString(),
  };
};
