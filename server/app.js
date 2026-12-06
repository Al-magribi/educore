import express from "express";
import cookieParser from "cookie-parser";
import path from "path";
import fs from "fs";

import { fileURLToPath } from "url";
import { express as userAgent } from "express-useragent";

import pool from "./config/connection.js";
import registerApiRoutes from "./router/registerApiRoutes.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDistPath = path.join(__dirname, "../client/dist");
const clientIndexPath = path.join(clientDistPath, "index.html");
const hasClientBuild = fs.existsSync(clientIndexPath);

// File ini milik main. Middleware khusus domain dimuat opsional (lihat
// loadOptionalMiddleware) supaya feature tidak perlu mengedit file ini.
const loadOptionalMiddleware = async (relativePath, exportName) => {
  const filePath = path.join(__dirname, relativePath);
  if (!fs.existsSync(filePath)) return null;
  const mod = await import(`./${relativePath}`);
  return mod[exportName] || null;
};

// LMS: lampiran modul ajar hanya untuk guru pemilik / pihak berwenang.
const protectTeachingModuleAssets = await loadOptionalMiddleware(
  "middleware/protectTeachingModuleAssets.js",
  "protectTeachingModuleAssets",
);

const app = express();

app.use(cookieParser());
// Isi modul ajar LMS (rich text multi-bagian) bisa jauh melebihi batas default 100kb.
app.use("/api/lms/teaching-modules", express.json({ limit: "5mb" }));
// CBT: jawaban tertunda dikirim sekaligus (termasuk uraian panjang), dan file
// cadangan jawaban siswa diimpor pengawas.
app.use("/api/cbt/student-exams", express.json({ limit: "2mb" }));
app.use("/api/cbt/exam-attendance", express.json({ limit: "2mb" }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(userAgent());

// Static Folder
if (protectTeachingModuleAssets) {
  app.use("/assets/lms/:teacherId/modul", protectTeachingModuleAssets);
}
app.use("/assets", express.static(path.join(__dirname, "assets")));
const backupPath = path.join(process.cwd(), "temp_backup");
const ensureDir = (dirPath) => {
  if (!fs.existsSync(dirPath)) fs.mkdirSync(dirPath, { recursive: true });
};
ensureDir(backupPath);
ensureDir(path.join(__dirname, "assets", "db")); // dokumen siswa (modul database)

if (hasClientBuild) {
  app.use(express.static(clientDistPath));
}
// Vite writes the production bundle to client/dist/assets. This 404 has to
// come after that mount; otherwise /assets/*.js never reaches the build and
// the deployed app stays a blank page.
app.use("/assets", (_req, res) => {
  res.status(404).json({ message: "File tidak ditemukan." });
});

app.use("/temp_backup", express.static(path.join(backupPath)));

registerApiRoutes(app);

pool
  .query("SELECT NOW()")
  .then(() => {
    console.log("[DB] Database Connected Successfully");
  })
  .catch((error) => {
    console.error("[DB] Initial connection check failed", error);
  });

// Handle all routes - send index.html for client-side routing when the build exists.
app.get("/{*splat}", (req, res) => {
  if (!hasClientBuild) {
    res.status(503).json({
      message:
        "Client build not found. Run `npm --prefix client run build` or use the `product/cbt` branch.",
    });
    return;
  }

  res.sendFile(clientIndexPath);
});

export default app;
