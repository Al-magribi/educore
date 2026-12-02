// Fungsi murni untuk menu LMS siswa (jadwal & materi).

const ENTITIES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", apos: "'" };

/** Isi materi dari editor web (HTML) → teks biasa yang rapi. */
export function stripHtml(html) {
  if (!html) return "";
  return String(html)
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/\s*(p|div|h[1-6]|li|tr)\s*>/gi, "\n")
    .replace(/<\s*li[^>]*>/gi, "• ")
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|amp|lt|gt|quot|#39|apos);/g, (_m, key) => ENTITIES[key])
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** "07:00" atau "07:00:00" → menit sejak 00.00; null bila tidak valid. */
export function timeToMinutes(value) {
  const match = /^(\d{1,2})[:.](\d{2})/.exec(String(value ?? ""));
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

/** "07:00" → "07.00" (format jam aplikasi). */
export function formatClock(value) {
  const minutes = timeToMinutes(value);
  if (minutes === null) return "–";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(Math.floor(minutes / 60))}.${pad(minutes % 60)}`;
}

/** "07.00–07.45" */
export function formatTimeRange(start, end) {
  return `${formatClock(start)}–${formatClock(end)}`;
}

/** Hari dari respons jadwal; default hari ini dari server. */
export function scheduleDay(data, day = data?.today) {
  return data?.days?.find((d) => d.day === day) ?? null;
}

/**
 * Status tiap jam pelajaran terhadap jam sekarang (menit, WIB):
 * "done" | "now" | "next" (pelajaran berikutnya) | "later".
 */
export function markScheduleEntries(entries, nowMinutes) {
  let nextMarked = false;
  return (entries ?? []).map((entry) => {
    const start = timeToMinutes(entry.start_time);
    const end = timeToMinutes(entry.end_time);
    let state = "later";
    if (end !== null && nowMinutes >= end) state = "done";
    else if (start !== null && nowMinutes >= start) state = "now";
    else if (!nextMarked) {
      state = "next";
      nextMarked = true;
    }
    return { ...entry, state };
  });
}

/** Menit sekarang di Jakarta (UTC+7 tanpa DST). */
export function jakartaMinutes(now = new Date()) {
  const total = now.getUTCHours() * 60 + now.getUTCMinutes() + 7 * 60;
  return total % (24 * 60);
}

/** "3 bab · 8 materi" */
export function subjectContentLabel(subject) {
  const chapters = Number(subject?.chapter_count) || 0;
  const contents = Number(subject?.content_count) || 0;
  if (!chapters && !contents) return "Belum ada materi";
  return `${chapters} bab · ${contents} materi`;
}
