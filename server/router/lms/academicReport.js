// Perhitungan Laporan Akademik bulanan per siswa. Dipakai halaman web orang tua
// (GET /api/lms/parent/academic-report) dan aplikasi mobile
// (GET /api/lms/mobile/academic-report), supaya angkanya selalu sama.

export const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

export const SEMESTER_MONTHS = {
  1: [7, 8, 9, 10, 11, 12],
  2: [1, 2, 3, 4, 5, 6],
};

export const semesterOfMonth = (month) => (month >= 7 ? 1 : 2);

export const round2 = (value) => Math.round(Number(value || 0) * 100) / 100;

const normalizeStatus = (status) => {
  if (!status) return null;
  const lower = String(status).trim().toLowerCase();
  if (lower === "h" || lower === "hadir") return "Hadir";
  if (lower === "t" || lower === "telat") return "Telat";
  if (lower === "s" || lower === "sakit") return "Sakit";
  if (lower === "i" || lower === "izin") return "Izin";
  if (lower === "a" || lower === "alpha" || lower === "alpa") return "Alpa";
  return status;
};

const toStatusCode = (status) => {
  const normalized = normalizeStatus(status);
  if (!normalized) return "-";
  if (normalized === "Hadir") return "H";
  if (normalized === "Telat") return "T";
  if (normalized === "Sakit") return "S";
  if (normalized === "Izin") return "I";
  if (normalized === "Alpa") return "A";
  return "-";
};

const toUniqueSortedIds = (values = []) =>
  Array.from(
    new Set(
      values
        .map((item) => Number(item))
        .filter((item) => Number.isInteger(item) && item > 0),
    ),
  ).sort((a, b) => a - b);

export const toAcademicYears = (periodeName, now = new Date()) => {
  const raw = String(periodeName || "");
  const rangeMatch = raw.match(/(\d{4})\s*\/\s*(\d{4})/);
  if (rangeMatch) {
    return {
      startYear: Number(rangeMatch[1]),
      endYear: Number(rangeMatch[2]),
    };
  }

  const thisYear = now.getFullYear();
  const thisMonth = now.getMonth() + 1;
  if (thisMonth >= 7) {
    return { startYear: thisYear, endYear: thisYear + 1 };
  }
  return { startYear: thisYear - 1, endYear: thisYear };
};

/** Tahun kalender untuk bulan rapor pada periode (semester 1 = tahun awal). */
export const reportYearOf = (periodeName, semester) => {
  const years = toAcademicYears(periodeName);
  return semester === 1 ? years.startYear : years.endYear;
};

/**
 * Laporan per mata pelajaran untuk satu siswa, satu bulan.
 * Pemanggil sudah memastikan `month` termasuk `SEMESTER_MONTHS[semester]`.
 */
export const buildSubjectReports = async (
  db,
  { studentId, classId, periodeId, periodeName, semester, month },
) => {
  const reportYear = reportYearOf(periodeName, semester);
  const monthName = MONTH_NAMES[month - 1];
  const nextDate = new Date(Date.UTC(reportYear, month, 1));
  const fromDate = `${reportYear}-${String(month).padStart(2, "0")}-01`;
  const toDate = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, "0")}-01`;

  const subjectBaseRes = await db.query(
    `WITH subject_base AS (
       SELECT DISTINCT s.id AS subject_id, s.name AS subject_name, s.code AS subject_code
       FROM a_subject s
       WHERE s.id IN (
         SELECT ats.subject_id
         FROM at_subject ats
         WHERE ats.class_id = $1

         UNION

         SELECT a.subject_id
         FROM lms.l_attendance a
         WHERE a.student_id = $2
           AND a.class_id = $1
           AND EXISTS (
             SELECT 1
             FROM u_class_enrollments e
             WHERE e.student_id = a.student_id
               AND e.class_id = a.class_id
               AND e.periode_id = $3
           )
           AND a.date >= $4::date
           AND a.date < $5::date
           AND EXTRACT(MONTH FROM a.date) = $6
           AND EXTRACT(YEAR FROM a.date) = $7
           AND a.subject_id IS NOT NULL

         UNION

         SELECT x.subject_id
         FROM lms.l_score_attitude x
         WHERE x.student_id = $2
           AND x.class_id = $1
           AND x.periode_id = $3
           AND x.month = $8
           AND x.semester = $9
           AND x.subject_id IS NOT NULL

         UNION

         SELECT f.subject_id
         FROM lms.l_score_formative f
         WHERE f.student_id = $2
           AND f.class_id = $1
           AND f.periode_id = $3
           AND f.month = $8
           AND f.semester = $9
           AND f.subject_id IS NOT NULL

         UNION

         SELECT s.subject_id
         FROM lms.l_score_summative s
         WHERE s.student_id = $2
           AND s.class_id = $1
           AND s.periode_id = $3
           AND s.month = $8
           AND s.semester = $9
           AND s.subject_id IS NOT NULL
       )
     )
     SELECT subject_id, subject_name, subject_code
     FROM subject_base
     ORDER BY subject_name ASC`,
    [classId, studentId, periodeId, fromDate, toDate, month, reportYear, monthName, semester],
  );

  return Promise.all(
    subjectBaseRes.rows.map(async (subjectRow) => {
      const subjectId = Number(subjectRow.subject_id);

      const teacherAssignmentResult = await db.query(
        `SELECT DISTINCT teacher_id
         FROM at_subject
         WHERE subject_id = $1
           AND class_id = $2
           AND teacher_id IS NOT NULL`,
        [subjectId, classId],
      );

      const teacherIds = toUniqueSortedIds(
        teacherAssignmentResult.rows.map((row) => row.teacher_id),
      );

      const attendanceFilterClause = teacherIds.length
        ? "AND (a.teacher_id = ANY($9::int[]) OR a.teacher_id IS NULL)"
        : "";
      const attendanceResult = await db.query(
        `SELECT
           TO_CHAR(a.date::date, 'YYYY-MM-DD') AS attendance_date,
           a.status
         FROM lms.l_attendance a
         WHERE a.student_id = $1
           AND a.subject_id = $2
           AND a.class_id = $3
           AND EXISTS (
             SELECT 1
             FROM u_class_enrollments e
             WHERE e.student_id = a.student_id
               AND e.class_id = a.class_id
               AND e.periode_id = $4
           )
           AND a.date >= $5::date
           AND a.date < $6::date
           AND EXTRACT(MONTH FROM a.date) = $7
           AND EXTRACT(YEAR FROM a.date) = $8
           ${attendanceFilterClause}
         ORDER BY a.date ASC`,
        [
          studentId,
          subjectId,
          classId,
          periodeId,
          fromDate,
          toDate,
          month,
          reportYear,
          ...(!teacherIds.length ? [] : [teacherIds]),
        ],
      );

      const attendanceRows = attendanceResult.rows.map((row) => {
        const normalized = normalizeStatus(row.status);
        return {
          date: row.attendance_date,
          status_name: normalized,
          status_code: toStatusCode(normalized),
        };
      });

      const attendanceSummary = attendanceRows.reduce(
        (acc, row) => {
          if (row.status_name === "Hadir" || row.status_name === "Telat") acc.hadir += 1;
          if (row.status_name === "Sakit") acc.sakit += 1;
          if (row.status_name === "Izin") acc.izin += 1;
          if (row.status_name === "Alpa") acc.alpa += 1;
          return acc;
        },
        { hadir: 0, sakit: 0, izin: 0, alpa: 0 },
      );

      const meetingCount = attendanceRows.length;
      const attendancePercent = meetingCount
        ? round2((attendanceSummary.hadir / meetingCount) * 100)
        : 0;

      const formativeTeacherFilterClause = teacherIds.length
        ? "AND (f.teacher_id = ANY($7::int[]) OR f.teacher_id IS NULL)"
        : "";

      const formativeResult = await db.query(
        `SELECT
           f.id,
           f.chapter_id,
           f.type,
           f.score,
           ch.title AS chapter_title
         FROM lms.l_score_formative f
         LEFT JOIN lms.l_chapter ch ON ch.id = f.chapter_id
         WHERE f.student_id = $1
           AND f.subject_id = $2
           AND f.class_id = $3
           AND f.periode_id = $4
           AND f.semester = $5
           AND f.month = $6
           ${formativeTeacherFilterClause}
         ORDER BY f.chapter_id ASC, f.type ASC, f.id ASC`,
        [
          studentId,
          subjectId,
          classId,
          periodeId,
          semester,
          monthName,
          ...(!teacherIds.length ? [] : [teacherIds]),
        ],
      );

      const formativeEntries = formativeResult.rows.map((row) => ({
        id: row.id,
        chapter_id: row.chapter_id,
        chapter_title: row.chapter_title || `Bab ${row.chapter_id || "-"}`,
        type: row.type || "-",
        score: row.score === null || row.score === undefined ? null : Number(row.score),
      }));

      const formativeValues = formativeEntries
        .map((item) => item.score)
        .filter((value) => value !== null && value !== undefined);
      const formativeAverage = formativeValues.length
        ? round2(
            formativeValues.reduce((sum, value) => sum + Number(value), 0) /
              formativeValues.length,
          )
        : 0;

      const summativeTeacherFilterClause = teacherIds.length
        ? "AND (s.teacher_id = ANY($7::int[]) OR s.teacher_id IS NULL)"
        : "";
      const summativeResult = await db.query(
        `SELECT
           s.id,
           s.chapter_id,
           s.type,
           s.score_written,
           s.score_skill,
           s.final_score,
           ch.title AS chapter_title
         FROM lms.l_score_summative s
         LEFT JOIN lms.l_chapter ch ON ch.id = s.chapter_id
         WHERE s.student_id = $1
           AND s.subject_id = $2
           AND s.class_id = $3
           AND s.periode_id = $4
           AND s.semester = $5
           AND s.month = $6
           ${summativeTeacherFilterClause}
         ORDER BY s.chapter_id ASC, s.type ASC, s.id ASC`,
        [
          studentId,
          subjectId,
          classId,
          periodeId,
          semester,
          monthName,
          ...(!teacherIds.length ? [] : [teacherIds]),
        ],
      );

      const summativeEntries = summativeResult.rows.map((row) => ({
        id: row.id,
        chapter_id: row.chapter_id,
        chapter_title: row.chapter_title || `Bab ${row.chapter_id || "-"}`,
        type: row.type || "-",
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
      }));

      const summativeValues = summativeEntries
        .flatMap((item) => [item.score_written, item.score_skill])
        .filter((value) => value !== null && value !== undefined);
      const summativeAverage = summativeValues.length
        ? round2(
            summativeValues.reduce((sum, value) => sum + Number(value), 0) /
              summativeValues.length,
          )
        : 0;

      const attitudeFilterClause = teacherIds.length
        ? "AND (a.teacher_id = ANY($7::int[]) OR a.teacher_id IS NULL)"
        : "";
      const attitudeResult = await db.query(
        `SELECT
           a.kinerja,
           a.kedisiplinan,
           a.keaktifan,
           a.percaya_diri,
           a.teacher_note,
           a.average_score
         FROM lms.l_score_attitude a
         WHERE a.student_id = $1
           AND a.subject_id = $2
           AND a.class_id = $3
           AND a.periode_id = $4
           AND a.month = $5
           AND a.semester = $6
           ${attitudeFilterClause}
         ORDER BY a.id DESC`,
        [
          studentId,
          subjectId,
          classId,
          periodeId,
          monthName,
          semester,
          ...(!teacherIds.length ? [] : [teacherIds]),
        ],
      );

      const attitudeRows = attitudeResult.rows;
      const avgFromField = (fieldName) => {
        const values = attitudeRows
          .map((row) => row[fieldName])
          .filter((value) => value !== null && value !== undefined);
        return values.length
          ? round2(values.reduce((sum, value) => sum + Number(value), 0) / values.length)
          : null;
      };

      const attitudeAverageValues = attitudeRows
        .map((row) => row.average_score)
        .filter((value) => value !== null && value !== undefined);
      const attitudeAverage = attitudeAverageValues.length
        ? round2(
            attitudeAverageValues.reduce((sum, value) => sum + Number(value), 0) /
              attitudeAverageValues.length,
          )
        : null;

      return {
        subject_id: subjectId,
        subject_name: subjectRow.subject_name,
        subject_code: subjectRow.subject_code,
        attendance: {
          total_meetings: meetingCount,
          percent_hadir: attendancePercent,
          summary: attendanceSummary,
          records: attendanceRows,
        },
        attitude: {
          score: {
            kinerja: avgFromField("kinerja"),
            kedisiplinan: avgFromField("kedisiplinan"),
            keaktifan: avgFromField("keaktifan"),
            percaya_diri: avgFromField("percaya_diri"),
            average_score: attitudeAverage,
          },
          teacher_note: attitudeRows.find((item) => item.teacher_note)?.teacher_note || null,
          total_entries: attitudeRows.length,
        },
        formative: {
          average_score: formativeAverage,
          total_entries: formativeEntries.length,
          entries: formativeEntries,
        },
        summative: {
          average_score: summativeAverage,
          total_entries: summativeEntries.length,
          entries: summativeEntries,
        },
      };
    }),
  );
};
