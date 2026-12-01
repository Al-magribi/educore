// Sesi login aplikasi mobile: JWT { id, role, sid } 90 hari yang bisa dicabut
// (mobile/docs/RANCANGAN.md §4.2). Dipakai RouterAuth (signin/logout), router
// /api/mobile, dan authorize.js milik feature/lms (cek pencabutan sesi).
import jwt from "jsonwebtoken";

import { mobileSchemaReady } from "../../services/push/schema.js";

export const MOBILE_CLIENT = "educore-mobile";
export const MOBILE_ROLES = ["student", "parent"];
export const MOBILE_SESSION_DAYS = 90;
export const MOBILE_ROLE_DENIED_MESSAGE =
  "Aplikasi ini untuk siswa dan orang tua. Guru dan staf silakan memakai website sekolah.";
export const SESSION_ENDED_MESSAGE = "Sesi berakhir, silakan masuk lagi.";

// last_seen_at diperbarui paling sering sekali per jam.
const LAST_SEEN_INTERVAL = "1 hour";

export const isMobileClient = (req) =>
  String(req.get("x-client") || "").toLowerCase() === MOBILE_CLIENT;

/** Token dari header Authorization: Bearer (aplikasi) atau cookie (web). */
export const readRequestToken = (req) => {
  const header = String(req.get("authorization") || "");
  const match = header.match(/^Bearer\s+(\S+)$/i);
  if (match) return match[1];
  return req.cookies?.token || null;
};

const limitText = (value, max) => {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, max) : null;
};

/** Buat sesi baru dan JWT-nya. Panggil di dalam transaksi signin. */
export const createMobileSession = async (db, { user, req }) => {
  const result = await db.query(
    `INSERT INTO u_mobile_sessions (user_id, device_name, app_version, expires_at)
     VALUES ($1, $2, $3, NOW() + make_interval(days => $4))
     RETURNING id`,
    [
      user.id,
      limitText(req.body?.device_name, 120),
      limitText(req.get("x-app-version"), 32),
      MOBILE_SESSION_DAYS,
    ],
  );
  const sid = result.rows[0].id;
  const token = jwt.sign({ id: user.id, role: user.role, sid }, process.env.JWT, {
    expiresIn: `${MOBILE_SESSION_DAYS}d`,
  });
  return { sid, token };
};

/** Cabut satu sesi + token push perangkatnya. Abaikan bila tabel belum ada. */
export const revokeMobileSession = async (db, sid, userId) => {
  if (!sid || !(await mobileSchemaReady(db))) return;
  await db.query(
    `UPDATE u_mobile_sessions SET revoked_at = NOW()
      WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`,
    [sid, userId],
  );
  await db.query(
    `UPDATE u_mobile_devices SET is_active = FALSE
      WHERE session_id = $1 AND is_active`,
    [sid],
  );
};

/**
 * Pastikan sesi `sid` masih berlaku untuk user ini. Dipakai juga oleh
 * authorize.js (feature/lms) untuk JWT yang membawa sid.
 * @returns {Promise<boolean>}
 */
export const checkMobileSession = async (db, { sid, userId }) => {
  if (!(await mobileSchemaReady(db))) return false;
  const result = await db.query(
    `UPDATE u_mobile_sessions
        SET last_seen_at = CASE
              WHEN last_seen_at < NOW() - INTERVAL '${LAST_SEEN_INTERVAL}' THEN NOW()
              ELSE last_seen_at
            END
      WHERE id = $1 AND user_id = $2
        AND revoked_at IS NULL AND expires_at > NOW()
      RETURNING id`,
    [sid, userId],
  );
  return result.rowCount > 0;
};

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Middleware untuk /api/mobile/*: hanya token sesi aplikasi (JWT dengan sid)
 * milik siswa/orang tua aktif. Tidak bergantung pada authorize.js, sehingga
 * berjalan sama di semua produk. Mengisi req.user dan req.mobileSessionId.
 */
export const requireMobileUser = (db) => async (req, res, next) => {
  const token = readRequestToken(req);
  if (!token) {
    return res.status(401).json({ message: SESSION_ENDED_MESSAGE });
  }

  let decoded;
  try {
    decoded = jwt.verify(token, process.env.JWT);
  } catch {
    return res.status(401).json({ message: SESSION_ENDED_MESSAGE });
  }

  if (!decoded?.sid || !UUID_PATTERN.test(String(decoded.sid))) {
    return res
      .status(403)
      .json({ message: "Fitur ini hanya untuk aplikasi EduCore." });
  }

  try {
    const valid = await checkMobileSession(db, { sid: decoded.sid, userId: decoded.id });
    if (!valid) {
      return res.status(401).json({ message: SESSION_ENDED_MESSAGE });
    }

    const found = await db.query(
      `SELECT id, username, full_name, role, is_active FROM u_users WHERE id = $1`,
      [decoded.id],
    );
    const user = found.rows[0];
    if (!user) {
      return res.status(401).json({ message: SESSION_ENDED_MESSAGE });
    }
    if (user.is_active === false) {
      return res.status(403).json({ message: "Akun Anda telah dinonaktifkan" });
    }
    if (!MOBILE_ROLES.includes(user.role)) {
      return res.status(403).json({ message: MOBILE_ROLE_DENIED_MESSAGE });
    }

    req.user = user;
    req.mobileSessionId = decoded.sid;
    return next();
  } catch (error) {
    console.error("[mobile] gagal memeriksa sesi", error);
    return res.status(500).json({ message: "Internal server error." });
  }
};
