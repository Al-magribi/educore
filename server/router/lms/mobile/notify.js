// Notifikasi aplikasi untuk absensi harian siswa (mobile/docs/RANCANGAN.md §5).
//
// Pemicu di route absensi hanya memasukkan job pg-boss (cepat, tidak pernah
// melempar error). Worker membaca data SETELAH transaksi commit lalu memanggil
// sendPushToUsers (server/services/push, milik main):
//   - scan gerbang datang/pulang      -> queueGatePush
//   - koreksi / input manual absensi  -> queueAttendanceUpdate
//   - hapus absensi (satu / massal)   -> snapshotDailyAttendance + queueAttendanceDelete
// Bila transaksi batal, data yang dibaca worker tidak berubah sehingga tidak
// ada notifikasi.
import pool from "../../../config/connection.js";
import { ensurePgBossQueue, getPgBoss } from "../../../config/pgBoss.js";
import { JAKARTA_TZ } from "../../../services/attendance/rfidDailyAttendance.js";
import { sendPushToUsers } from "../../../services/push/index.js";
import { STATUS_LABELS, toAppStatus } from "./attendanceView.js";

export const MOBILE_PUSH_FEATURE = "mobile_push";
const NOTIFY_QUEUE = "lms.mobile_attendance_notify";
// Beri waktu transaksi pemicu untuk commit sebelum worker membaca data.
const START_AFTER_SECONDS = 3;
// Koreksi berulang untuk siswa + tanggal yang sama: maksimal 1 push per 5 menit.
const UPDATE_THROTTLE_SECONDS = 300;
// Jam masuk/pulang: ratusan siswa tap hampir bersamaan. Bawaan pg-boss hanya
// satu job per 2 detik, jadi ambil banyak job sekaligus.
const WORK_OPTIONS = { batchSize: 100, pollingIntervalSeconds: 1 };
// Batasi job paralel agar tidak menghabiskan koneksi database untuk scan RFID.
const JOB_CONCURRENCY = 5;

// ---------------------------------------------------------------------------
// Pengaturan: saklar "Kirim notifikasi aplikasi" di konfigurasi absensi.
// Bawaan aktif (tidak ada baris = aktif).
// ---------------------------------------------------------------------------

export const isMobilePushEnabled = async (db, homebaseId) => {
  if (!homebaseId) return true;
  const result = await db.query(
    `SELECT is_enabled FROM attendance.attendance_feature_setting
      WHERE homebase_id = $1 AND feature_code = $2
      LIMIT 1`,
    [homebaseId, MOBILE_PUSH_FEATURE],
  );
  return result.rows[0] ? result.rows[0].is_enabled === true : true;
};

// Database lama: CHECK feature_code belum mengenal mobile_push. Idempoten,
// sekali per proses, di luar transaksi request.
const FEATURE_CODES_SQL = [
  "teacher_daily_attendance",
  "teacher_class_session_attendance",
  "student_daily_attendance",
  "student_checkout_logging",
  "activity_attendance",
  MOBILE_PUSH_FEATURE,
];
let featureSchemaPromise = null;
export const ensureMobilePushFeatureCode = () => {
  if (!featureSchemaPromise) {
    featureSchemaPromise = (async () => {
      const current = await pool.query(
        `SELECT pg_get_constraintdef(oid) AS def
           FROM pg_constraint
          WHERE conrelid = to_regclass('attendance.attendance_feature_setting')
            AND conname = 'attendance_feature_setting_code_check'`,
      );
      const def = current.rows[0]?.def;
      if (def === undefined || def.includes(`'${MOBILE_PUSH_FEATURE}'`)) return;
      const allowed = FEATURE_CODES_SQL.map((code) => `'${code}'`).join(", ");
      await pool.query(
        `ALTER TABLE attendance.attendance_feature_setting
           DROP CONSTRAINT IF EXISTS attendance_feature_setting_code_check,
           ADD CONSTRAINT attendance_feature_setting_code_check
             CHECK (feature_code IN (${allowed}))`,
      );
    })().catch((error) => {
      featureSchemaPromise = null;
      throw error;
    });
  }
  return featureSchemaPromise;
};

// ---------------------------------------------------------------------------
// Isi pesan
// ---------------------------------------------------------------------------

const formatTime = (value) =>
  value
    ? new Intl.DateTimeFormat("id-ID", {
        timeZone: JAKARTA_TZ,
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      })
        .format(new Date(value))
        .replace(":", ".")
    : null;

// "Jumat, 28 November"
const formatDateLabel = (date) =>
  new Intl.DateTimeFormat("id-ID", {
    timeZone: JAKARTA_TZ,
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(new Date(`${date}T12:00:00+07:00`));

const firstName = (fullName) => String(fullName || "").trim().split(/\s+/)[0] || "Siswa";

const gateMessage = ({ event, forStudent, name, row }) => {
  if (event === "checkout") {
    return {
      title: forStudent ? "Kamu sudah tercatat pulang" : `${name} sudah pulang`,
      body: `Pulang ${formatTime(row.checkout_at)}`,
    };
  }
  const late = Number(row.late_minutes || 0) > 0 || row.attendance_status === "late";
  if (late) {
    return {
      title: forStudent ? "Kamu tercatat terlambat" : `${name} tiba terlambat`,
      body: `Masuk ${formatTime(row.checkin_at)} · Terlambat ${Number(row.late_minutes || 0)} menit`,
    };
  }
  return {
    title: forStudent ? "Kamu sudah tercatat masuk" : `${name} sudah tiba di sekolah`,
    body: `Masuk ${formatTime(row.checkin_at)} · Tepat waktu`,
  };
};

const updateMessage = ({ forStudent, name, row, before }) => {
  const title = forStudent ? "Absensimu diperbarui" : `Absensi ${name} diperbarui`;
  const timesChanged =
    before &&
    (String(before.checkin_at || "") !== String(row.checkin_at || "") ||
      String(before.checkout_at || "") !== String(row.checkout_at || ""));
  const status = toAppStatus(row);
  const parts = [];
  if ((timesChanged || !before) && (row.checkin_at || row.checkout_at)) {
    if (row.checkin_at) parts.push(`Masuk ${formatTime(row.checkin_at)}`);
    if (row.checkout_at) parts.push(`Pulang ${formatTime(row.checkout_at)}`);
  }
  const detail = parts.length > 0 ? parts.join(", ") : STATUS_LABELS[status] || "Diperbarui";
  return { title, body: `${formatDateLabel(row.date)} · ${detail}` };
};

const deleteMessage = ({ forStudent, name, dates }) => ({
  title: forStudent ? "Absensimu dihapus" : `Absensi ${name} dihapus`,
  body:
    dates.length === 1
      ? `${formatDateLabel(dates[0])} · Hubungi sekolah bila ada pertanyaan`
      : `${dates.length} hari · Hubungi sekolah bila ada pertanyaan`,
});

// ---------------------------------------------------------------------------
// Penerima: akun siswa + semua orang tua di u_parent_students.
// ---------------------------------------------------------------------------

const loadRecipients = async (db, studentId) => {
  const result = await db.query(
    `SELECT u.id, u.role, su.full_name AS student_name, s.homebase_id
       FROM public.u_students s
       JOIN public.u_users su ON su.id = s.user_id
       JOIN public.u_users u
         ON u.id = s.user_id
         OR u.id IN (SELECT parent_user_id FROM public.u_parent_students WHERE student_id = s.user_id)
      WHERE s.user_id = $1
        AND u.is_active IS DISTINCT FROM false
        AND u.role IN ('student', 'parent')`,
    [studentId],
  );
  return {
    recipients: result.rows.map((row) => ({ userId: Number(row.id), forStudent: row.role === "student" })),
    name: firstName(result.rows[0]?.student_name),
    homebaseId: result.rows[0]?.homebase_id || null,
  };
};

const ROW_SQL = `
  SELECT id, user_id, homebase_id, target_role, attendance_status, late_minutes,
         to_char(attendance_date, 'YYYY-MM-DD') AS date,
         checkin_at, checkout_at, first_gate_scan_id, last_gate_scan_id, updated_at
    FROM attendance.daily_attendance
   WHERE id = $1`;

const fanOut = async ({ studentId, homebaseId, build, category, refKey, data, throttleKey }) => {
  const target = await loadRecipients(pool, studentId);
  if (target.recipients.length === 0) return;
  if (!(await isMobilePushEnabled(pool, homebaseId || target.homebaseId))) return;

  const items = target.recipients.map(({ userId, forStudent }) => ({
    userId,
    category,
    refKey: `${refKey}:${userId}`,
    ...build({ forStudent, name: target.name }),
    data: { type: "attendance", student_id: studentId, ...data },
  }));
  await sendPushToUsers(items, throttleKey ? { throttleKey, throttleSeconds: UPDATE_THROTTLE_SECONDS } : {});
};

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

const handleGate = async ({ scan_log_id: scanLogId, attendance_id: attendanceId, event }) => {
  const row = (await pool.query(ROW_SQL, [attendanceId])).rows[0];
  if (!row || row.target_role !== "student") return;
  // Hanya scan yang benar-benar menjadi jam datang/pulang hari itu (scan
  // ulang yang diabaikan atau transaksi batal tidak mengirim notifikasi).
  const ownScan =
    event === "checkout"
      ? Number(row.last_gate_scan_id) === Number(scanLogId)
      : Number(row.first_gate_scan_id) === Number(scanLogId);
  if (!ownScan) return;

  await fanOut({
    studentId: Number(row.user_id),
    homebaseId: row.homebase_id,
    category: event === "checkout" ? "attendance_checkout" : "attendance_checkin",
    refKey: `rfid:${scanLogId}`,
    build: ({ forStudent, name }) => gateMessage({ event, forStudent, name, row }),
    data: { event, date: row.date },
  });
};

const sameValue = (a, b) => String(a ?? "") === String(b ?? "");

const handleUpdate = async ({ attendance_id: attendanceId, before }) => {
  const row = (await pool.query(ROW_SQL, [attendanceId])).rows[0];
  if (!row || row.target_role !== "student") return;

  const toIso = (value) => (value ? new Date(value).toISOString() : null);
  if (
    before &&
    sameValue(before.attendance_status, row.attendance_status) &&
    sameValue(before.checkin_at, toIso(row.checkin_at)) &&
    sameValue(before.checkout_at, toIso(row.checkout_at))
  ) {
    return; // tidak ada perubahan yang terlihat orang tua (atau transaksi batal)
  }

  const normalizedBefore = before
    ? { checkin_at: before.checkin_at, checkout_at: before.checkout_at }
    : null;
  const current = { ...row, checkin_at: toIso(row.checkin_at), checkout_at: toIso(row.checkout_at) };

  await fanOut({
    studentId: Number(row.user_id),
    homebaseId: row.homebase_id,
    category: "attendance_update",
    refKey: `update:${row.id}:${new Date(row.updated_at).getTime()}`,
    build: ({ forStudent, name }) =>
      updateMessage({ forStudent, name, row: current, before: normalizedBefore }),
    data: { event: "update", date: row.date },
    throttleKey: `attendance_update:${row.user_id}:${row.date}`,
  });
};

const handleDelete = async ({ rows }) => {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length === 0) return;

  // Hanya baris yang benar-benar sudah terhapus (transaksi commit).
  const stillThere = await pool.query(
    `SELECT id FROM attendance.daily_attendance WHERE id = ANY($1::bigint[])`,
    [list.map((row) => row.id)],
  );
  const kept = new Set(stillThere.rows.map((row) => Number(row.id)));

  const byStudent = new Map();
  list
    .filter((row) => !kept.has(Number(row.id)) && row.target_role === "student")
    .forEach((row) => {
      const entry = byStudent.get(row.user_id) || { homebaseId: row.homebase_id, rows: [] };
      entry.rows.push(row);
      byStudent.set(row.user_id, entry);
    });

  for (const [studentId, entry] of byStudent) {
    const dates = [...new Set(entry.rows.map((row) => row.date))].sort().reverse();
    const ids = entry.rows.map((row) => row.id).sort((a, b) => a - b);
    await fanOut({
      studentId: Number(studentId),
      homebaseId: entry.homebaseId,
      category: "attendance_update",
      refKey: `delete:${ids.join(",").slice(0, 120)}`,
      build: ({ forStudent, name }) => deleteMessage({ forStudent, name, dates }),
      data: { event: "delete", date: dates[0] },
    });
  }
};

const HANDLERS = { gate: handleGate, update: handleUpdate, delete: handleDelete };

// pg-boss menggagalkan seluruh batch bila handler melempar error. Job yang gagal
// ditandai sendiri supaya hanya job itu yang di-retry.
const runJobs = async (boss, jobs) => {
  const pending = [...jobs];
  const runNext = async () => {
    for (let job = pending.shift(); job; job = pending.shift()) {
      try {
        await HANDLERS[job.data?.kind]?.(job.data);
      } catch (error) {
        console.error("[mobile] gagal memproses notifikasi absensi", error);
        await boss.fail(NOTIFY_QUEUE, job.id, error);
      }
    }
  };
  await Promise.all(Array.from({ length: JOB_CONCURRENCY }, runNext));
};

let notifierPromise = null;

/** Daftarkan antrean + worker sekali per proses. */
export const startMobileAttendanceNotifier = () => {
  if (!notifierPromise) {
    notifierPromise = (async () => {
      const boss = await getPgBoss();
      await ensurePgBossQueue(boss, NOTIFY_QUEUE);
      await boss.work(NOTIFY_QUEUE, WORK_OPTIONS, (jobs) => runJobs(boss, jobs));
      console.log(`[pg-boss] worker registered for queue "${NOTIFY_QUEUE}"`);
      return boss;
    })().catch((error) => {
      notifierPromise = null;
      console.error("[pg-boss] failed to register mobile attendance notifier", error);
      throw error;
    });
  }
  return notifierPromise;
};

// Pemicu tidak boleh memperlambat atau menggagalkan request (scan RFID).
const enqueue = (data) => {
  startMobileAttendanceNotifier()
    .then((boss) =>
      boss.send(NOTIFY_QUEUE, data, {
        startAfter: START_AFTER_SECONDS,
        retryLimit: 2,
        retryDelay: 30,
      }),
    )
    .catch((error) => {
      console.error("[mobile] gagal mengantrekan notifikasi absensi", error);
    });
};

/** Scan gerbang siswa diterima (daily_checkin / daily_checkout). */
export const queueGatePush = ({ scanLogId, attendanceId, scanAction }) => {
  if (!scanLogId || !attendanceId) return;
  enqueue({
    kind: "gate",
    scan_log_id: Number(scanLogId),
    attendance_id: Number(attendanceId),
    event: scanAction === "daily_checkout" ? "checkout" : "checkin",
  });
};

/**
 * Absensi harian dikoreksi atau diisi manual. `before`: nilai sebelum diubah
 * ({ attendance_status, checkin_at, checkout_at }), null untuk data baru.
 */
export const queueAttendanceUpdate = ({ attendanceId, before = null }) => {
  if (!attendanceId) return;
  const toIso = (value) => (value ? new Date(value).toISOString() : null);
  enqueue({
    kind: "update",
    attendance_id: Number(attendanceId),
    before: before
      ? {
          attendance_status: before.attendance_status ?? null,
          checkin_at: toIso(before.checkin_at),
          checkout_at: toIso(before.checkout_at),
        }
      : null,
  });
};

/** Ambil data baris yang akan dihapus (dipanggil di dalam transaksi, sebelum DELETE). */
export const snapshotDailyAttendance = async (client, attendanceIds) => {
  const ids = [...new Set((attendanceIds || []).map(Number).filter((id) => id > 0))];
  if (ids.length === 0) return [];
  const result = await client.query(
    `SELECT id, user_id, homebase_id, target_role,
            to_char(attendance_date, 'YYYY-MM-DD') AS date
       FROM attendance.daily_attendance
      WHERE id = ANY($1::bigint[]) AND target_role = 'student'`,
    [ids],
  );
  return result.rows.map((row) => ({ ...row, id: Number(row.id), user_id: Number(row.user_id) }));
};

export const queueAttendanceDelete = (rows) => {
  if (!Array.isArray(rows) || rows.length === 0) return;
  enqueue({ kind: "delete", rows });
};
