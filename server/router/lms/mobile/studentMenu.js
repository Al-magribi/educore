// Menu LMS khusus siswa di aplikasi mobile: Jadwal Pelajaran dan Mata Pelajaran
// (mobile/docs/RANCANGAN.md §4.6). Aturan akses sama dengan halaman web siswa
// (RouterLms.js, schedule/bootstrap): hanya kelas siswa di periode aktif.
// Wajib kompatibel ke belakang: field hanya boleh ditambah.
import { Router } from "express";

import { authorize } from "../../../middleware/authorize.js";
import { withQuery } from "../../../utils/wrapper.js";
import { getColumnPresence, resolveSelectedScheduleConfig } from "../schedule/shared.js";
import { todayJakarta } from "./attendanceView.js";
import { loadActiveStudent } from "./studentContext.js";

const router = Router();

const DAY_NAMES = ["", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];
const WEEKDAYS = [1, 2, 3, 4, 5];

/** 1 = Senin … 7 = Minggu (sama dengan l_schedule_entry.day_of_week). */
const isoWeekday = (date) => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day === 0 ? 7 : day;
};

const NOTICE_NO_CLASS = "Kamu belum terdaftar di kelas pada tahun ajaran aktif.";

/** Bab yang terlihat untuk kelas siswa (sama dengan filter siswa di RouterLms.js). */
const CHAPTER_VISIBLE = `
  (ch.grade_id IS NULL OR ch.grade_id = $2)
  AND (ch.class_id IS NULL OR ch.class_id = $1 OR $1 = ANY(ch.class_ids))`;

/** Nilai media LMS: teks biasa, JSON array, atau null (lihat RouterLms.js). */
const toList = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value.map((v) => String(v || "").trim()).filter(Boolean);
  const text = String(value).trim();
  if (!text) return [];
  try {
    const parsed = JSON.parse(text);
    if (Array.isArray(parsed)) return parsed.map((v) => String(v || "").trim()).filter(Boolean);
    if (typeof parsed === "string" && parsed.trim()) return [parsed.trim()];
  } catch {
    // Nilai lama berupa URL biasa.
  }
  return [text];
};

const toAppContent = (row) => {
  const urls = toList(row.attachment_url);
  const names = toList(row.attachment_name);
  return {
    id: row.id,
    title: row.title,
    body: row.body || null,
    video_urls: toList(row.video_url),
    attachments: urls.map((url, index) => ({ name: names[index] || null, url })),
  };
};

const studentOnly = authorize("student");

// GET /api/lms/mobile/schedule
router.get(
  "/schedule",
  studentOnly,
  withQuery(async (req, res, db) => {
    const ctx = await loadActiveStudent(db, req.user.id);
    const today = isoWeekday(todayJakarta());
    if (!ctx) {
      return res.json({ class_name: null, periode_name: null, today, days: [], notice: NOTICE_NO_CLASS });
    }

    const { activeConfig } = await resolveSelectedScheduleConfig({
      executor: db,
      homebaseId: ctx.homebase_id,
      periodeId: ctx.periode_id,
    });
    const base = { class_name: ctx.class_name, periode_name: ctx.periode_name, today };
    if (!activeConfig) {
      return res.json({ ...base, days: [], notice: "Sekolah belum menerbitkan jadwal pelajaran." });
    }

    const columns = await getColumnPresence(db, "l_schedule_entry", ["config_id"]);
    const params = [ctx.periode_id, ctx.homebase_id, ctx.class_id];
    if (columns.config_id) params.push(activeConfig.id);
    const result = await db.query(
      `SELECT e.id,
              e.day_of_week,
              e.subject_id,
              s.name AS subject_name,
              u.full_name AS teacher_name,
              slot_agg.start_time,
              slot_agg.end_time
         FROM lms.l_schedule_entry e
         JOIN public.a_subject s ON s.id = e.subject_id
         LEFT JOIN public.u_users u ON u.id = e.teacher_id
         LEFT JOIN LATERAL (
           SELECT MIN(ts.start_time) AS start_time, MAX(ts.end_time) AS end_time
             FROM lms.l_schedule_entry_slot es
             JOIN lms.l_time_slot ts ON ts.id = es.slot_id
            WHERE es.schedule_entry_id = e.id
         ) slot_agg ON true
        WHERE e.periode_id = $1
          AND e.homebase_id = $2
          AND e.class_id = $3
          AND e.status <> 'archived'
          ${columns.config_id ? "AND e.config_id = $4" : ""}
        ORDER BY e.day_of_week, slot_agg.start_time NULLS LAST, s.name`,
      params,
    );

    const byDay = new Map(WEEKDAYS.map((day) => [day, []]));
    for (const row of result.rows) {
      const day = Number(row.day_of_week);
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push({
        id: row.id,
        start_time: row.start_time ? String(row.start_time) : null,
        end_time: row.end_time ? String(row.end_time) : null,
        subject_id: row.subject_id,
        subject_name: row.subject_name,
        teacher_name: row.teacher_name || null,
      });
    }
    const days = [...byDay.keys()]
      .sort((a, b) => a - b)
      .map((day) => ({ day, day_name: DAY_NAMES[day] || `Hari ${day}`, entries: byDay.get(day) }));

    return res.json({
      ...base,
      days: result.rows.length ? days : [],
      ...(result.rows.length ? {} : { notice: "Jadwal pelajaran kelasmu belum tersedia." }),
    });
  }),
);

// GET /api/lms/mobile/subjects
router.get(
  "/subjects",
  studentOnly,
  withQuery(async (req, res, db) => {
    const ctx = await loadActiveStudent(db, req.user.id);
    if (!ctx) {
      return res.json({ class_name: null, periode_name: null, subjects: [], notice: NOTICE_NO_CLASS });
    }
    const result = await db.query(
      `SELECT s.id,
              s.name,
              NULLIF(s.code, '') AS code,
              ARRAY_REMOVE(ARRAY_AGG(DISTINCT tu.full_name), NULL) AS teacher_names,
              (SELECT COUNT(*)::int FROM lms.l_chapter ch
                WHERE ch.subject_id = s.id AND ${CHAPTER_VISIBLE}) AS chapter_count,
              (SELECT COUNT(*)::int FROM lms.l_content ct
                 JOIN lms.l_chapter ch ON ch.id = ct.chapter_id
                WHERE ch.subject_id = s.id AND ${CHAPTER_VISIBLE}) AS content_count
         FROM public.at_subject ats
         JOIN public.a_subject s ON s.id = ats.subject_id
         LEFT JOIN public.u_users tu ON tu.id = ats.teacher_id
        WHERE ats.class_id = $1
          AND s.homebase_id = $3
        GROUP BY s.id, s.name, s.code
        ORDER BY s.name ASC`,
      [ctx.class_id, ctx.grade_id, ctx.homebase_id],
    );
    return res.json({
      class_name: ctx.class_name,
      periode_name: ctx.periode_name,
      subjects: result.rows.map((row) => ({
        id: row.id,
        name: row.name,
        code: row.code,
        teacher_name: row.teacher_names?.length ? row.teacher_names.join(", ") : null,
        chapter_count: row.chapter_count,
        content_count: row.content_count,
      })),
    });
  }),
);

// GET /api/lms/mobile/subjects/:id
router.get(
  "/subjects/:id",
  studentOnly,
  withQuery(async (req, res, db) => {
    const subjectId = Number.parseInt(req.params.id, 10);
    const ctx = await loadActiveStudent(db, req.user.id);
    if (!ctx || !Number.isInteger(subjectId) || subjectId <= 0) {
      return res.status(404).json({ message: "Mata pelajaran tidak ditemukan di kelasmu." });
    }

    const subjectResult = await db.query(
      `SELECT s.id,
              s.name,
              NULLIF(s.code, '') AS code,
              ARRAY_REMOVE(ARRAY_AGG(DISTINCT tu.full_name), NULL) AS teacher_names
         FROM public.at_subject ats
         JOIN public.a_subject s ON s.id = ats.subject_id
         LEFT JOIN public.u_users tu ON tu.id = ats.teacher_id
        WHERE ats.class_id = $1
          AND s.id = $2
          AND s.homebase_id = $3
        GROUP BY s.id, s.name, s.code`,
      [ctx.class_id, subjectId, ctx.homebase_id],
    );
    const subject = subjectResult.rows[0];
    if (!subject) {
      return res.status(404).json({ message: "Mata pelajaran tidak ditemukan di kelasmu." });
    }

    const chapterResult = await db.query(
      `SELECT ch.id, ch.title, ch.description
         FROM lms.l_chapter ch
        WHERE ch.subject_id = $3
          AND ${CHAPTER_VISIBLE}
        ORDER BY COALESCE(ch.order_number, 9999), ch.title ASC`,
      [ctx.class_id, ctx.grade_id, subjectId],
    );
    const chapterIds = chapterResult.rows.map((row) => row.id);
    const contentResult = chapterIds.length
      ? await db.query(
          `SELECT c.id, c.chapter_id, c.title, c.body, c.video_url, c.attachment_url, c.attachment_name
             FROM lms.l_content c
            WHERE c.chapter_id = ANY($1::int[])
            ORDER BY COALESCE(c.order_number, 9999), c.created_at DESC`,
          [chapterIds],
        )
      : { rows: [] };

    return res.json({
      subject: {
        id: subject.id,
        name: subject.name,
        code: subject.code,
        teacher_name: subject.teacher_names?.length ? subject.teacher_names.join(", ") : null,
      },
      chapters: chapterResult.rows.map((chapter) => ({
        id: chapter.id,
        title: chapter.title,
        description: chapter.description || null,
        contents: contentResult.rows
          .filter((row) => row.chapter_id === chapter.id)
          .map(toAppContent),
      })),
    });
  }),
);

export default router;
