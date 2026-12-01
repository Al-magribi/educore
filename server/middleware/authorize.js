import jwt from "jsonwebtoken";
import pool from "../config/connection.js";
import {
  fetchTeacherAssignments,
  parseAssignmentToken,
} from "../utils/staffAssignment.js";
import {
  SESSION_ENDED_MESSAGE,
  checkMobileSession,
} from "../router/mobile/sessions.js";

// Web mengirim cookie; aplikasi mobile mengirim Authorization: Bearer.
const readToken = (req) => {
  if (req.cookies?.token) return req.cookies.token;
  const match = String(req.get("authorization") || "").match(/^Bearer\s+(\S+)$/i);
  return match ? match[1] : null;
};

export const authorize = (...allowedRolesOrLevels) => {
  return async (req, res, next) => {
    const token = readToken(req);
    let client;

    try {
      // 1. Cek keberadaan token
      if (!token) {
        return res
          .status(401)
          .json({ message: "Akses tidak diizinkan (Token tidak ditemukan)" });
      }

      // 2. Verifikasi Token
      const decode = jwt.verify(token, process.env.JWT);

      // 3. Ambil koneksi DB setelah token valid
      client = await pool.connect();

      // Token aplikasi mobile membawa sid: tolak bila sesinya sudah dicabut
      // (logout, ganti kata sandi, akun nonaktif) atau kedaluwarsa.
      if (decode.sid) {
        const sessionValid = await checkMobileSession(client, {
          sid: decode.sid,
          userId: decode.id,
        });
        if (!sessionValid) {
          return res.status(401).json({ message: SESSION_ENDED_MESSAGE });
        }
      }

      // 3. Query ke u_users DAN JOIN ke u_admin untuk ambil level
      // Kita gunakan LEFT JOIN agar user non-admin tetap bisa login
      const queryText = `
        SELECT 
          u.id, 
          u.username, 
          u.full_name, 
          u.role, 
          u.is_active,
          a.level as admin_level,
          COALESCE(a.homebase_id, t.homebase_id, s.homebase_id) as homebase_id
        FROM u_users u
        LEFT JOIN u_admin a ON u.id = a.user_id
        LEFT JOIN u_teachers t ON u.id = t.user_id
        LEFT JOIN u_students s ON u.id = s.user_id
        WHERE u.id = $1
      `;

      const foundUser = await client.query(queryText, [decode.id]);

      // 4. Cek apakah user ada di database
      if (foundUser.rows.length === 0) {
        return res.status(401).json({ message: "User tidak ditemukan" });
      }

      const user = foundUser.rows[0];
      if (user.role === "staff") {
        const staffResult = await client.query(
          `SELECT homebase_id, is_active FROM public.u_staff WHERE user_id = $1 LIMIT 1`,
          [user.id],
        );
        const staff = staffResult.rows[0];
        user.homebase_id = staff?.homebase_id || null;
        if (!staff || staff.is_active === false) {
          user.is_active = false;
        }
      }
      user.assignments =
        user.role === "teacher"
          ? await fetchTeacherAssignments(client, user.id, user.homebase_id)
          : [];

      // 5. Cek Status Aktif
      if (user.is_active === false) {
        return res
          .status(403)
          .json({ message: "Akun Anda telah dinonaktifkan" });
      }

      // 6. Cek Role, Level, atau penugasan wewenang
      if (allowedRolesOrLevels.length > 0) {
        const allowedAssignments = allowedRolesOrLevels
          .map(parseAssignmentToken)
          .filter(Boolean);
        const plainAllowed = allowedRolesOrLevels.filter(
          (item) => !parseAssignmentToken(item),
        );

        const isRoleAllowed = plainAllowed.includes(user.role);
        const isLevelAllowed =
          user.role === "admin" &&
          user.admin_level &&
          plainAllowed.includes(user.admin_level);
        const isAssignmentAllowed =
          user.role === "teacher" &&
          allowedAssignments.some((type) => user.assignments.includes(type));

        if (!isRoleAllowed && !isLevelAllowed && !isAssignmentAllowed) {
          return res.status(403).json({
            message: `Akses dilarang. Membutuhkan hak akses: ${allowedRolesOrLevels.join(", ")}`,
          });
        }
      }

      req.user = user;
      next();
    } catch (error) {
      if (error.name === "JsonWebTokenError") {
        return res.status(401).json({ message: "Token tidak valid." });
      }
      if (error.name === "TokenExpiredError") {
        return res.status(401).json({ message: "Token kadaluarsa." });
      }
      console.error("[Auth Error]", error);
      return res.status(500).json({ message: "Internal server error." });
    } finally {
      if (client) {
        client.release();
      }
    }
  };
};
