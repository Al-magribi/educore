// Tiket sesi web untuk WebView aplikasi (mobile/docs/RANCANGAN.md §4.7).
//
// Aplikasi memakai Bearer, sedangkan halaman web membaca cookie. Supaya token
// Bearer tidak pernah masuk ke JavaScript halaman:
//   1. POST /api/mobile/web-session (Bearer)  → { code, expires_in }
//   2. WebView membuka GET /api/mobile/web-session/<code>?next=/path
//      → server memasang cookie `token` httpOnly lalu redirect ke `next`.
// Kode berlaku 60 detik dan sekali pakai. Cookie membawa sid sesi mobile, jadi
// ikut mati saat sesi dicabut (logout, ganti kata sandi, akun nonaktif).
import crypto from "crypto";
import jwt from "jsonwebtoken";

import { SESSION_ENDED_MESSAGE, checkMobileSession } from "./sessions.js";

const CODE_TTL_SECONDS = 60;
const COOKIE_HOURS = 12;
const PURPOSE = "web-session";

// Kode ditandatangani dengan kunci turunan, supaya kode tidak bisa dipakai
// sebagai token login biasa.
const codeSecret = () => `${process.env.JWT}:${PURPOSE}`;

// jti kode yang sudah dipakai → waktu kedaluwarsa (ms). Cukup di memori: kode
// hanya hidup 60 detik.
const usedCodes = new Map();

const pruneUsedCodes = () => {
  const now = Date.now();
  for (const [jti, expiresAt] of usedCodes) {
    if (expiresAt <= now) usedCodes.delete(jti);
  }
};

/** Hanya path internal halaman web; selain itu ke beranda. */
export const safeNextPath = (value) => {
  const path = String(value || "");
  if (
    !path.startsWith("/") ||
    path.startsWith("//") ||
    path.startsWith("/\\") ||
    path.startsWith("/api/") ||
    /[\r\n]/.test(path)
  ) {
    return "/";
  }
  return path;
};

const sendPlain = (res, status, text) =>
  res.status(status).type("text/plain; charset=utf-8").send(text);

/** POST /api/mobile/web-session. Butuh requireMobileUser. */
export const createWebSessionCode = (req, res) => {
  const code = jwt.sign(
    {
      purpose: PURPOSE,
      id: req.user.id,
      role: req.user.role,
      sid: req.mobileSessionId,
      jti: crypto.randomUUID(),
    },
    codeSecret(),
    { expiresIn: CODE_TTL_SECONDS },
  );
  res.set("Cache-Control", "no-store");
  return res.json({ code, expires_in: CODE_TTL_SECONDS });
};

/** GET /api/mobile/web-session/:code?next=/path (publik, kode sebagai bukti). */
export const openWebSession = (db) => async (req, res) => {
  res.set("Cache-Control", "no-store");
  res.set("Referrer-Policy", "no-referrer");

  let decoded = null;
  try {
    decoded = jwt.verify(String(req.params.code || ""), codeSecret());
  } catch {
    decoded = null;
  }
  if (!decoded || decoded.purpose !== PURPOSE || !decoded.jti || !decoded.sid) {
    return sendPlain(res, 401, SESSION_ENDED_MESSAGE);
  }

  pruneUsedCodes();
  if (usedCodes.has(decoded.jti)) {
    return sendPlain(res, 401, "Tautan sudah dipakai. Buka ulang dari aplikasi.");
  }
  usedCodes.set(decoded.jti, decoded.exp * 1000);

  try {
    const valid = await checkMobileSession(db, { sid: decoded.sid, userId: decoded.id });
    if (!valid) return sendPlain(res, 401, SESSION_ENDED_MESSAGE);
  } catch (error) {
    console.error("[mobile] gagal memeriksa sesi web", error);
    return sendPlain(res, 500, "Internal server error.");
  }

  const token = jwt.sign(
    { id: decoded.id, role: decoded.role, sid: decoded.sid },
    process.env.JWT,
    { expiresIn: `${COOKIE_HOURS}h` },
  );
  res.cookie("token", token, {
    httpOnly: true,
    sameSite: "lax",
    maxAge: COOKIE_HOURS * 60 * 60 * 1000,
    secure: process.env.NODE_ENV === "production",
  });
  return res.redirect(302, safeNextPath(req.query.next));
};
