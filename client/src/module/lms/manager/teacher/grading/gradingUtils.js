import { useCallback, useMemo, useState } from "react";
import dayjs from "dayjs";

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

export const ATTITUDE_ASPECTS = [
  { key: "kinerja", label: "Kinerja" },
  { key: "kedisiplinan", label: "Kedisiplinan" },
  { key: "keaktifan", label: "Keaktifan" },
  { key: "percaya_diri", label: "Percaya Diri" },
];

export const KIND_META = {
  attitude: { label: "Sikap", noun: "nilai sikap" },
  formative: { label: "Formatif", noun: "nilai formatif" },
  summative: { label: "Sumatif", noun: "nilai sumatif" },
  final: { label: "Nilai Akhir", noun: "nilai akhir" },
};

/** Semester ajaran dari nomor bulan (Juli–Desember = 1, Januari–Juni = 2). */
export const semesterOfMonth = (monthNumber) => (monthNumber >= 7 ? 1 : 2);

export const monthNameOf = (value) => {
  const parsed = dayjs(value, "YYYY-MM", true);
  return parsed.isValid() ? MONTH_NAMES[parsed.month()] : "";
};

export const formatDate = (value) => {
  if (!value) return "";
  const parsed = dayjs(value);
  if (!parsed.isValid()) return "";
  return `${parsed.date()} ${MONTH_NAMES[parsed.month()].slice(0, 3)} ${parsed.year()}`;
};

export const isEmptyValue = (value) =>
  value === null || value === undefined || value === "";

export const toScore = (value) => {
  if (isEmptyValue(value)) return null;
  const numberValue = Number(value);
  return Number.isFinite(numberValue) ? numberValue : null;
};

export const averageOf = (values) => {
  const numbers = values.map(toScore).filter((value) => value != null);
  if (!numbers.length) return null;
  return numbers.reduce((sum, value) => sum + value, 0) / numbers.length;
};

export const formatAverage = (value) => {
  if (value == null) return "-";
  return Number.isInteger(value)
    ? String(value)
    : value.toFixed(1).replace(".", ",");
};

const monthIndexOfLabel = (label) =>
  MONTH_NAMES.findIndex(
    (name) => name.toLowerCase() === String(label || "").trim().toLowerCase(),
  );

/**
 * Kolom nilai formatif/sumatif dari `slots` server. Kunci kolom = `type`
 * (mis. M10-B825-S1) yang juga dipakai saat menyimpan dan di template Excel.
 */
export const buildScoreColumns = (slots = []) =>
  (slots || [])
    .filter((slot) => slot?.type)
    .map((slot) => {
      const monthIndex = monthIndexOfLabel(slot.month);
      const date = slot.created_at ? dayjs(slot.created_at) : null;
      const chapterTitle =
        slot.chapter_id == null
          ? "Tanpa bab"
          : slot.chapter_title || `Bab ${slot.chapter_id}`;
      const whenLabel =
        date && date.isValid()
          ? formatDate(date)
          : monthIndex >= 0
            ? MONTH_NAMES[monthIndex]
            : "";
      return {
        key: slot.type,
        type: slot.type,
        chapterId: slot.chapter_id ?? null,
        chapterTitle,
        monthIndex,
        whenLabel,
        sortValue: date && date.isValid() ? date.valueOf() : null,
        examName: slot.exam_name || null,
      };
    })
    .sort((left, right) => {
      if (left.monthIndex !== right.monthIndex) {
        // Urut sesuai tahun ajaran: Juli dulu, Juni terakhir.
        const order = (index) => (index >= 6 ? index - 6 : index + 6);
        return order(left.monthIndex) - order(right.monthIndex);
      }
      if (left.sortValue != null && right.sortValue != null) {
        if (left.sortValue !== right.sortValue) {
          return left.sortValue - right.sortValue;
        }
      }
      return String(left.type).localeCompare(String(right.type), undefined, {
        numeric: true,
      });
    });

/** Nilai tersimpan per siswa per kolom: { [studentId]: { [type]: score } } */
export const buildScoreValues = (students = [], kind) => {
  const values = {};
  (students || []).forEach((student) => {
    const row = {};
    (student.scores || []).forEach((entry) => {
      const key = entry?.slot_key || entry?.type;
      if (!key || Object.prototype.hasOwnProperty.call(row, key)) return;
      row[key] =
        kind === "summative"
          ? toScore(entry.final_score ?? entry.score_written ?? entry.score_skill)
          : toScore(entry.score);
    });
    values[student.student_id] = row;
  });
  return values;
};

/**
 * Draf perubahan per sel. Sel yang dikembalikan ke nilai awal otomatis
 * keluar dari draf, jadi jumlah perubahan selalu akurat.
 */
export const useCellDraft = () => {
  const [draft, setDraft] = useState({});

  const setCell = useCallback((rowKey, colKey, value, original) => {
    setDraft((prev) => {
      const row = { ...(prev[rowKey] || {}) };
      const same =
        (isEmptyValue(value) && isEmptyValue(original)) || value === original;
      if (same) delete row[colKey];
      else row[colKey] = isEmptyValue(value) ? null : value;
      const next = { ...prev };
      if (Object.keys(row).length) next[rowKey] = row;
      else delete next[rowKey];
      return next;
    });
  }, []);

  const has = useCallback(
    (rowKey, colKey) =>
      Boolean(draft[rowKey]) &&
      Object.prototype.hasOwnProperty.call(draft[rowKey], colKey),
    [draft],
  );

  const get = useCallback(
    (rowKey, colKey, fallback) =>
      draft[rowKey] &&
      Object.prototype.hasOwnProperty.call(draft[rowKey], colKey)
        ? draft[rowKey][colKey]
        : fallback,
    [draft],
  );

  const removeColumn = useCallback((colKey) => {
    setDraft((prev) => {
      const next = {};
      Object.entries(prev).forEach(([rowKey, row]) => {
        const { [colKey]: _removed, ...rest } = row;
        if (Object.keys(rest).length) next[rowKey] = rest;
      });
      return next;
    });
  }, []);

  const count = useMemo(
    () =>
      Object.values(draft).reduce(
        (sum, row) => sum + Object.keys(row).length,
        0,
      ),
    [draft],
  );

  const reset = useCallback(() => setDraft({}), []);

  return { draft, setCell, has, get, count, reset, removeColumn };
};
