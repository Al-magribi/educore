// /api/mobile/* untuk aplikasi Android siswa & orang tua (milik main).
// Kontrak: mobile/docs/RANCANGAN.md §4.1 & §4.3. Endpoint ini wajib kompatibel
// ke belakang: aplikasi versi lama tetap dipakai di HP pengguna.
//
// Data domain ada di /api/<domain>/mobile/* (milik feature/<domain>). Domain
// mengumumkan fiturnya lewat server/router/<domain>/mobile/features.js:
//   export default ["attendance_push"];
import fs from "fs";
import { Router } from "express";
import { fileURLToPath } from "url";

import pool from "../../config/connection.js";
import { withQuery, withTransaction } from "../../utils/wrapper.js";
import {
  mobileAppEnabledByEnv,
  mobileSchemaReady,
  startPushWorkers,
} from "../../services/push/index.js";
import { isExpoPushToken } from "../../services/push/expo.js";
import { requireMobileUser } from "./sessions.js";
import { createWebSessionCode, openWebSession } from "./webSession.js";

const router = Router();

const API_VERSION = 1;
// Domain yang wajib ada agar aplikasi bisa dipakai (absensi lms). Menu domain lain
// (finance, tahfiz, database, cbt) disaring lewat mobile.features, jadi produk
// tanpa finance (mis. cbt-db-lms-tahfiz) tetap bisa memakai aplikasi.
const REQUIRED_DOMAINS = ["lms"];
const PLATFORMS = ["android", "ios"];

startPushWorkers();

// ---------------------------------------------------------------------------
// GET /api/mobile/app-info (publik)
// ---------------------------------------------------------------------------

let featuresPromise = null;
const loadDomainFeatures = (domains) => {
  if (!featuresPromise) {
    featuresPromise = (async () => {
      const features = new Set();
      for (const domain of domains) {
        const url = new URL(`../${domain}/mobile/features.js`, import.meta.url);
        if (!fs.existsSync(fileURLToPath(url))) continue;
        try {
          const { default: list } = await import(url.href);
          (Array.isArray(list) ? list : []).forEach((f) => features.add(String(f)));
        } catch (error) {
          console.error(`[mobile] gagal memuat fitur domain ${domain}`, error);
        }
      }
      return [...features].sort();
    })();
  }
  return featuresPromise;
};

router.get(
  "/app-info",
  withQuery(async (req, res, db) => {
    const domains = req.app.locals.apiDomains || [];

    const config = await db.query(
      `SELECT key, value FROM configurations
        WHERE category = 'app' AND key IN ('app_name', 'app_logo')`,
    );
    const values = Object.fromEntries(config.rows.map((row) => [row.key, row.value]));

    const enabled =
      mobileAppEnabledByEnv() &&
      REQUIRED_DOMAINS.every((domain) => domains.includes(domain)) &&
      (await mobileSchemaReady(db));

    res.set("Cache-Control", "no-store");
    return res.json({
      app: "educore",
      api_version: API_VERSION,
      school: {
        name: values.app_name || "Sekolah",
        logo_url: values.app_logo || null,
      },
      domains,
      mobile: {
        enabled,
        min_app_version: process.env.MOBILE_MIN_APP_VERSION || "1.0.0",
        features: enabled ? await loadDomainFeatures(domains) : [],
      },
    });
  }),
);

// GET /api/mobile/web-session/:code?next=/path (publik; kodenya yang jadi bukti).
// Memasang cookie login untuk WebView aplikasi lalu redirect (§4.7).
router.get("/web-session/:code", openWebSession(pool));

// ---------------------------------------------------------------------------
// Endpoint berikut hanya untuk sesi aplikasi siswa / orang tua.
// ---------------------------------------------------------------------------

router.use(requireMobileUser(pool));

// POST /api/mobile/web-session → { code, expires_in }
router.post("/web-session", createWebSessionCode);

// POST /api/mobile/devices  { expo_push_token, platform, app_version, device_name }
router.post(
  "/devices",
  withTransaction(async (req, res, client) => {
    const token = String(req.body?.expo_push_token || "").trim();
    if (!isExpoPushToken(token)) {
      return res.status(400).json({ message: "Token notifikasi tidak valid." });
    }
    const platform = String(req.body?.platform || "android").toLowerCase();
    if (!PLATFORMS.includes(platform)) {
      return res.status(400).json({ message: "Platform tidak didukung." });
    }
    const appVersion = String(req.body?.app_version || req.get("x-app-version") || "")
      .trim()
      .slice(0, 32);
    const deviceName = String(req.body?.device_name || "").trim().slice(0, 120);

    // Token yang sudah dipakai user lain (HP dipinjamkan/ganti akun) dipindah ke user ini.
    await client.query(
      `INSERT INTO u_mobile_devices
         (user_id, session_id, expo_push_token, platform, app_version, device_name)
       VALUES ($1, $2, $3, $4, $5, $6)
       ON CONFLICT (expo_push_token) DO UPDATE SET
         user_id = EXCLUDED.user_id,
         session_id = EXCLUDED.session_id,
         platform = EXCLUDED.platform,
         app_version = EXCLUDED.app_version,
         device_name = EXCLUDED.device_name,
         is_active = TRUE,
         last_seen_at = NOW()`,
      [req.user.id, req.mobileSessionId, token, platform, appVersion || null, deviceName || null],
    );

    return res.json({ message: "Perangkat terdaftar." });
  }),
);

// DELETE /api/mobile/devices/:token
router.delete(
  "/devices/:token",
  withTransaction(async (req, res, client) => {
    await client.query(
      `UPDATE u_mobile_devices SET is_active = FALSE
        WHERE expo_push_token = $1 AND user_id = $2`,
      [String(req.params.token || ""), req.user.id],
    );
    return res.json({ message: "Perangkat dinonaktifkan." });
  }),
);

const countUnread = async (db, userId) => {
  const result = await db.query(
    `SELECT COUNT(*)::int AS total FROM u_mobile_notifications
      WHERE user_id = $1 AND read_at IS NULL`,
    [userId],
  );
  return result.rows[0].total;
};

// GET /api/mobile/notifications?cursor=&limit=20
router.get(
  "/notifications",
  withQuery(async (req, res, db) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const cursor = Number.parseInt(req.query.cursor, 10);
    const hasCursor = Number.isInteger(cursor) && cursor > 0;

    const result = await db.query(
      `SELECT id, category, title, body, data, created_at, read_at
         FROM u_mobile_notifications
        WHERE user_id = $1 AND ($2::bigint IS NULL OR id < $2)
        ORDER BY id DESC
        LIMIT $3`,
      [req.user.id, hasCursor ? cursor : null, limit + 1],
    );

    const items = result.rows.slice(0, limit).map((row) => ({
      ...row,
      id: Number(row.id),
    }));
    const hasMore = result.rows.length > limit;

    return res.json({
      items,
      next_cursor: hasMore ? items[items.length - 1].id : null,
      unread_count: await countUnread(db, req.user.id),
    });
  }),
);

// POST /api/mobile/notifications/read  { ids: [...] } | { all: true }
router.post(
  "/notifications/read",
  withTransaction(async (req, res, client) => {
    const all = req.body?.all === true;
    const ids = Array.isArray(req.body?.ids)
      ? req.body.ids.map((id) => Number.parseInt(id, 10)).filter((id) => id > 0).slice(0, 500)
      : [];

    if (!all && ids.length === 0) {
      return res.status(400).json({ message: "Kirim ids atau all: true." });
    }

    const result = await client.query(
      `UPDATE u_mobile_notifications SET read_at = NOW()
        WHERE user_id = $1 AND read_at IS NULL
          AND ($2::boolean OR id = ANY($3::bigint[]))`,
      [req.user.id, all, ids],
    );

    return res.json({
      updated: result.rowCount,
      unread_count: await countUnread(client, req.user.id),
    });
  }),
);

export default router;
