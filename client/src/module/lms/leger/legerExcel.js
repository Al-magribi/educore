import * as XLSX from "xlsx";

const cell = (value) => (value === null || value === undefined ? "-" : value);

// Kode mapel sering berupa angka urut (mis. "08"), jadi judul kolom memakai nama.
export const subjectLabel = (subject) => subject.subject_name || subject.subject_code;

const safeSheetName = (name, used) => {
  const base = String(name || "Kelas")
    .replace(/[\\/?*[\]:]/g, "-")
    .slice(0, 31);
  let candidate = base;
  let counter = 2;
  while (used.has(candidate)) {
    const suffix = ` (${counter++})`;
    candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
  }
  used.add(candidate);
  return candidate;
};

export const safeFileName = (name) => String(name).replace(/[\\/:*?"<>|]/g, "-");

/** Sheet leger nilai rapor satu kelas (rapor per mapel + jumlah, rata-rata, peringkat). */
const buildLegerSheet = (data) => {
  const { meta, subjects, students } = data;
  const header = [
    "No",
    "NIS",
    "NISN",
    "Nama Siswa",
    ...subjects.map(subjectLabel),
    "Jumlah",
    "Rata-rata",
    "Peringkat",
  ];
  const lastCol = header.length - 1;

  const rows = [
    ["LEGER NILAI RAPOR"],
    [`Kelas: ${meta.class_name}`],
    [`Periode: ${meta.periode_name} · Semester ${meta.semester}`],
    [`Wali Kelas: ${meta.homeroom_teacher || "-"}`],
    [],
    header,
    ...students.map((student, index) => [
      index + 1,
      cell(student.nis),
      cell(student.nisn),
      student.full_name,
      ...subjects.map((subject) =>
        cell(student.scores?.[subject.subject_id]?.report_grade),
      ),
      cell(student.total),
      cell(student.average),
      cell(student.rank),
    ]),
    [],
    ["", "", "", "Rata-rata Kelas", ...subjects.map((s) => cell(s.average)), "", cell(meta.class_average), ""],
    ["", "", "", "Nilai Tertinggi", ...subjects.map((s) => cell(s.max))],
    ["", "", "", "Nilai Terendah", ...subjects.map((s) => cell(s.min))],
    ["", "", "", "KKM", ...subjects.map((s) => cell(s.kkm))],
  ];

  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"] = [0, 1, 2, 3].map((r) => ({
    s: { r, c: 0 },
    e: { r, c: lastCol },
  }));
  sheet["!cols"] = header.map((_, index) => {
    if (index === 0) return { wch: 5 };
    if (index === 1 || index === 2) return { wch: 13 };
    if (index === 3) return { wch: 32 };
    return { wch: Math.min(Math.max(String(header[index]).length + 2, 10), 24) };
  });
  return sheet;
};

/** Sheet rincian: formatif, sumatif, nilai akhir, dan rapor tiap mapel. */
const buildDetailSheet = (data) => {
  const { subjects, students } = data;
  const parts = [
    ["formative_average", "Formatif"],
    ["summative_average", "Sumatif"],
    ["final_grade", "Akhir"],
    ["report_grade", "Rapor"],
  ];
  const top = ["No", "NIS", "Nama Siswa"];
  const sub = ["", "", ""];
  const merges = [0, 1, 2].map((c) => ({ s: { r: 0, c }, e: { r: 1, c } }));
  subjects.forEach((subject, index) => {
    const start = 3 + index * parts.length;
    top.push(subjectLabel(subject), "", "", "");
    sub.push(...parts.map(([, label]) => label));
    merges.push({ s: { r: 0, c: start }, e: { r: 0, c: start + parts.length - 1 } });
  });

  const rows = [
    top,
    sub,
    ...students.map((student, index) => [
      index + 1,
      cell(student.nis),
      student.full_name,
      ...subjects.flatMap((subject) =>
        parts.map(([key]) => cell(student.scores?.[subject.subject_id]?.[key])),
      ),
    ]),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!merges"] = merges;
  sheet["!cols"] = top.map((_, index) =>
    index === 0 ? { wch: 5 } : index === 2 ? { wch: 32 } : { wch: 10 },
  );
  return sheet;
};

/** Sheet keterangan mapel: kode, nama, guru, bobot, KKM. */
const buildSubjectSheet = (data) => {
  const rows = [
    ["No", "Kode", "Mata Pelajaran", "Kelompok", "Guru Pengampu", "KKM", "Bobot Formatif", "Bobot Sumatif", "Bobot Nilai Akhir", "Keterangan"],
    ...data.subjects.map((subject, index) => [
      index + 1,
      cell(subject.subject_code),
      subject.subject_name,
      cell(subject.category_name),
      cell(subject.teacher_name),
      cell(subject.kkm),
      subject.weighting.weight_formative,
      subject.weighting.weight_summative,
      subject.weighting.weight_final,
      subject.weighting.configured ? "" : "Bobot belum diatur, nilai rapor kosong",
    ]),
  ];
  const sheet = XLSX.utils.aoa_to_sheet(rows);
  sheet["!cols"] = [5, 10, 30, 20, 28, 6, 14, 14, 16, 38].map((wch) => ({ wch }));
  return sheet;
};

/** Unduh leger satu kelas: Leger, Rincian, Mapel. */
export const downloadClassLeger = (data) => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, buildLegerSheet(data), "Leger");
  XLSX.utils.book_append_sheet(workbook, buildDetailSheet(data), "Rincian Nilai");
  XLSX.utils.book_append_sheet(workbook, buildSubjectSheet(data), "Mata Pelajaran");
  const { meta } = data;
  XLSX.writeFile(
    workbook,
    `${safeFileName(`Leger_${meta.class_name}_${meta.periode_name}_Semester${meta.semester}`)}.xlsx`,
  );
};

/** Unduh leger banyak kelas: satu sheet per kelas. */
export const downloadAllLeger = (list, { periodeName, semester }) => {
  const workbook = XLSX.utils.book_new();
  const used = new Set();
  list.forEach((data) => {
    XLSX.utils.book_append_sheet(
      workbook,
      buildLegerSheet(data),
      safeSheetName(data.meta.class_name, used),
    );
  });
  XLSX.writeFile(
    workbook,
    `${safeFileName(`Leger_Semua_Kelas_${periodeName}_Semester${semester}`)}.xlsx`,
  );
};
