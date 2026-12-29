// Notifikasi aplikasi mobile (milik main). Dipakai domain lewat
//   import { sendPushToUsers } from "../../../services/push/index.js";
// Alur (mobile/docs/RANCANGAN.md §5.1):
//   1. sendPushToUsers menulis inbox u_mobile_notifications (idempoten per
//      user_id + category + ref_key), lalu memasukkan job pg-boss.
//   2. Worker mobile.push_send mengirim ke Expo per batch <= 100 dan
//      menjadwalkan pengecekan receipt.
//   3. Worker mobile.push_receipts menonaktifkan token DeviceNotRegistered.
//   4. Job harian mobile.cleanup menghapus riwayat lama.
import pool from "../../config/connection.js";
import { getPgBoss } from "../../config/pgBoss.js";
import {
  PUSH_BATCH_SIZE,
  RECEIPT_BATCH_SIZE,
  TransientPushError,
  chunk,
  getExpoReceipts,
  sendExpoMessages,
} from "./expo.js";
import { mobileSchemaReady } from "./schema.js";

export { mobileSchemaReady } from "./schema.js";

export const PUSH_SEND_QUEUE = "mobile.push_send";
export const PUSH_RECEIPTS_QUEUE = "mobile.push_receipts";
export const CLEANUP_QUEUE = "mobile.cleanup";

const RETRY_OPTIONS = { retryLimit: 3, retryDelay: 30, retryBackoff: true };
// Bawaan pg-boss satu job per 2 detik: terlalu lambat saat satu sekolah tap
// bersamaan. Ambil banyak job sekaligus.
const SEND_WORK_OPTIONS = { batchSize: 200, pollingIntervalSeconds: 1 };
// Expo menyarankan cek receipt sekitar 15 menit setelah kirim.
const RECEIPT_DELAY_SECONDS = 15 * 60;

// Saklar per server: MOBILE_APP_ENABLED=false mematikan aplikasi & push.
export const mobileAppEnabledByEnv = () =>
  String(process.env.MOBILE_APP_ENABLED ?? "true").toLowerCase() !== "false";

// Channel Android dibuat aplikasi (RANCANGAN.md §5.2).
const channelFor = (category) =>
  String(category).startsWith("attendance_") ? "absensi" : undefined;

const toText = (value, max) => String(value ?? "").trim().slice(0, max);

/**
 * Simpan notifikasi ke inbox dan antrekan push-nya.
 *
 * Panggil SETELAH transaksi perubahan data commit, dengan `pool` (bawaan),
 * bukan client transaksi: job bisa jalan sebelum transaksi selesai.
 *
 * @param {Array<{ userId: number, category: string, refKey: string,
 *   title: string, body: string, data?: object }>} items
 * @param {{ db?: import("pg").Pool, throttleKey?: string, throttleSeconds?: number }} [options]
 *   throttleKey: maksimal satu job per key dalam throttleSeconds (bawaan 300),
 *   mis. `attendance_update:<student_id>:<date>` untuk hapus massal (§5.3).
 *   Inbox tetap ditulis; hanya push yang diredam.
 * @returns {Promise<{ queued: number[], skipped?: string }>} id inbox baru.
 */
export const sendPushToUsers = async (items, options = {}) => {
  const db = options.db || pool;
  if (!mobileAppEnabledByEnv()) return { queued: [], skipped: "disabled" };
  if (!Array.isArray(items) || items.length === 0) return { queued: [] };
  if (!(await mobileSchemaReady(db))) return { queued: [], skipped: "schema" };

  const rows = items
    .filter((item) => Number.isInteger(Number(item?.userId)) && item.category && item.refKey)
    .map((item) => ({
      user_id: Number(item.userId),
      category: toText(item.category, 64),
      ref_key: toText(item.refKey, 200),
      title: toText(item.title, 120),
      body: toText(item.body, 400),
      data: item.data && typeof item.data === "object" ? item.data : {},
    }));
  if (rows.length === 0) return { queued: [] };

  const inserted = await db.query(
    `INSERT INTO u_mobile_notifications (user_id, category, ref_key, title, body, data)
     SELECT r.user_id, r.category, r.ref_key, r.title, r.body, COALESCE(r.data, '{}'::jsonb)
       FROM jsonb_to_recordset($1::jsonb)
            AS r(user_id int, category text, ref_key text, title text, body text, data jsonb)
     ON CONFLICT (user_id, category, ref_key) DO NOTHING
     RETURNING id`,
    [JSON.stringify(rows)],
  );
  const ids = inserted.rows.map((row) => Number(row.id));
  if (ids.length === 0) return { queued: [] }; // semua duplikat (scan ganda)

  // Aplikasi memakai notification_id untuk menandai dibaca saat notifikasi diketuk.
  await db.query(
    `UPDATE u_mobile_notifications
        SET data = data || jsonb_build_object('notification_id', id)
      WHERE id = ANY($1::bigint[])`,
    [ids],
  );

  const boss = await ensureQueues();
  const sendOptions = { ...RETRY_OPTIONS };
  if (options.throttleKey) {
    sendOptions.singletonKey = String(options.throttleKey);
    sendOptions.singletonSeconds = Number(options.throttleSeconds) || 300;
  }
  await boss.send(PUSH_SEND_QUEUE, { notification_ids: ids }, sendOptions);
  return { queued: ids };
};

// ---------------------------------------------------------------------------
// Worker
// ---------------------------------------------------------------------------

let queuesPromise = null;
const ensureQueues = () => {
  if (!queuesPromise) {
    queuesPromise = (async () => {
      const boss = await getPgBoss();
      for (const name of [PUSH_SEND_QUEUE, PUSH_RECEIPTS_QUEUE, CLEANUP_QUEUE]) {
        try {
          await boss.createQueue(name);
        } catch (error) {
          if (!String(error?.message || "").toLowerCase().includes("already exists")) {
            throw error;
          }
        }
      }
      return boss;
    })().catch((error) => {
      queuesPromise = null;
      throw error;
    });
  }
  return queuesPromise;
};

const deactivateTokens = async (tokens) => {
  if (tokens.length === 0) return;
  await pool.query(
    `UPDATE u_mobile_devices SET is_active = FALSE
      WHERE expo_push_token = ANY($1::text[]) AND is_active`,
    [tokens],
  );
};

const isDeviceGone = (result) => result?.details?.error === "DeviceNotRegistered";

const buildMessages = async (notificationIds) => {
  const result = await pool.query(
    `SELECT n.category, n.title, n.body, n.data, d.expo_push_token
       FROM u_mobile_notifications n
       JOIN u_mobile_devices d ON d.user_id = n.user_id AND d.is_active
       LEFT JOIN u_mobile_sessions s ON s.id = d.session_id
      WHERE n.id = ANY($1::bigint[])
        AND (s.id IS NULL OR (s.revoked_at IS NULL AND s.expires_at > NOW()))`,
    [notificationIds],
  );
  return result.rows.map((row) => ({
    to: row.expo_push_token,
    title: row.title,
    body: row.body,
    data: row.data,
    sound: "default",
    priority: "high",
    channelId: channelFor(row.category),
  }));
};

/** Kirim semua pesan. `failed`: batch yang belum terkirim dan aman diulang. */
const deliver = async (messages) => {
  const failed = [];
  const tickets = [];
  const gone = [];

  for (const batch of chunk(messages, PUSH_BATCH_SIZE)) {
    let results;
    try {
      results = await sendExpoMessages(batch);
    } catch (error) {
      if (!(error instanceof TransientPushError)) {
        console.error("[mobile] Expo menolak batch notifikasi", error);
      }
      failed.push(batch);
      continue;
    }
    results.forEach((result, index) => {
      const token = batch[index].to;
      if (result?.status === "ok" && result.id) tickets.push({ id: result.id, token });
      else if (isDeviceGone(result)) gone.push(token);
    });
  }
  return { failed, tickets, gone };
};

// Push sudah terkirim: error di sini tidak boleh dilempar, karena retry job
// akan mengirim notifikasi yang sama dua kali.
const recordDelivery = async ({ tickets, gone }, boss) => {
  try {
    await deactivateTokens(gone);
    for (const batch of chunk(tickets, RECEIPT_BATCH_SIZE)) {
      await boss.send(
        PUSH_RECEIPTS_QUEUE,
        { tickets: batch },
        { ...RETRY_OPTIONS, startAfter: RECEIPT_DELAY_SECONDS },
      );
    }
  } catch (error) {
    console.error("[mobile] gagal mencatat hasil pengiriman push", error);
  }
};

// Job baru digabung supaya satu request ke Expo memuat hingga 100 pesan.
const sendNewJobs = async (jobs, boss) => {
  const ids = jobs.flatMap((job) => job.data?.notification_ids || []).map(Number);
  const messages = await buildMessages(ids);
  if (messages.length === 0) return;

  const result = await deliver(messages);
  await recordDelivery(result, boss);
  // Hanya batch yang gagal yang diulang, masing-masing sebagai job tersendiri.
  for (const batch of result.failed) {
    await boss
      .send(PUSH_SEND_QUEUE, { messages: batch }, RETRY_OPTIONS)
      .catch((error) => console.error("[mobile] gagal mengantrekan ulang push", error));
  }
};

// Job ulang selalu berisi satu batch, jadi hasilnya terkirim semua atau gagal semua.
const sendRetryJob = async (job, boss) => {
  const result = await deliver(job.data.messages);
  await recordDelivery(result, boss);
  if (result.failed.length > 0) {
    throw new Error(`Gagal mengirim ${job.data.messages.length} notifikasi ke Expo.`);
  }
};

// pg-boss menggagalkan seluruh batch bila handler melempar error. Tandai gagal
// per kelompok agar push yang sudah terkirim tidak ikut diulang.
const processSendJobs = async (jobs, boss) => {
  const attempt = async (group, run) => {
    try {
      await run();
    } catch (error) {
      console.error("[mobile] gagal mengirim push", error);
      await boss.fail(PUSH_SEND_QUEUE, group.map((job) => job.id), error);
    }
  };
  const isRetry = (job) => Array.isArray(job.data?.messages);
  const newJobs = jobs.filter((job) => !isRetry(job));
  if (newJobs.length > 0) await attempt(newJobs, () => sendNewJobs(newJobs, boss));
  for (const job of jobs.filter(isRetry)) {
    await attempt([job], () => sendRetryJob(job, boss));
  }
};

const processReceiptsJob = async (job) => {
  const tickets = Array.isArray(job.data?.tickets) ? job.data.tickets : [];
  const gone = [];
  for (const batch of chunk(tickets, RECEIPT_BATCH_SIZE)) {
    const receipts = await getExpoReceipts(batch.map((ticket) => ticket.id));
    batch.forEach((ticket) => {
      if (isDeviceGone(receipts[ticket.id])) gone.push(ticket.token);
    });
  }
  await deactivateTokens(gone);
};

const processCleanupJob = async () => {
  if (!(await mobileSchemaReady(pool))) return;
  await pool.query(
    `DELETE FROM u_mobile_notifications WHERE created_at < NOW() - INTERVAL '90 days'`,
  );
  await pool.query(
    `DELETE FROM u_mobile_devices
      WHERE NOT is_active AND last_seen_at < NOW() - INTERVAL '90 days'`,
  );
  await pool.query(
    `DELETE FROM u_mobile_sessions
      WHERE expires_at < NOW() - INTERVAL '30 days'
         OR revoked_at < NOW() - INTERVAL '30 days'`,
  );
};

const forEachJob = (handler) => async (jobs) => {
  for (const job of Array.isArray(jobs) ? jobs : [jobs]) {
    await handler(job);
  }
};

let workersPromise = null;

/** Daftarkan worker push sekali per proses. Aman dipanggil berulang. */
export const startPushWorkers = () => {
  if (!mobileAppEnabledByEnv()) return Promise.resolve(false);
  if (!workersPromise) {
    workersPromise = (async () => {
      const boss = await ensureQueues();
      await boss.work(PUSH_SEND_QUEUE, SEND_WORK_OPTIONS, (jobs) => processSendJobs(jobs, boss));
      await boss.work(PUSH_RECEIPTS_QUEUE, forEachJob(processReceiptsJob));
      await boss.work(CLEANUP_QUEUE, forEachJob(processCleanupJob));
      await boss.schedule(CLEANUP_QUEUE, "30 2 * * *", null, { tz: "Asia/Jakarta" });
      console.log("[pg-boss] mobile push workers registered");
      return true;
    })().catch((error) => {
      workersPromise = null;
      console.error("[pg-boss] failed to register mobile push workers", error);
      return false;
    });
  }
  return workersPromise;
};
