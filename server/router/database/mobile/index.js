// /api/database/mobile/* untuk aplikasi Android orang tua (milik feature/db).
// Kontrak: mobile/docs/RANCANGAN.md §4.5 tahap 4. Data dan logika simpan/hapus
// memakai fungsi yang sama dengan route web di RouterDatabase.js; fungsi itu
// dioper lewat `deps` agar tidak ada import melingkar.
// Wajib kompatibel ke belakang: field hanya boleh ditambah.
import fs from "fs";
import { Router } from "express";

import { authorize } from "../../../middleware/authorize.js";
import { withQuery, withTransaction } from "../../../utils/wrapper.js";

const NO_ACCESS = "Anda tidak memiliki akses ke data siswa ini.";
const MAX_SIZE_BYTES = 5 * 1024 * 1024;
const EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];

const PROFILE_FIELDS = [
  "full_name",
  "gender",
  "nis",
  "nisn",
  "birth_place",
  "birth_date",
  "height",
  "weight",
  "head_circumference",
  "order_number",
  "siblings_count",
  "postal_code",
  "address",
  "father_name",
  "father_nik",
  "father_birth_place",
  "father_birth_date",
  "father_phone",
  "mother_name",
  "mother_nik",
  "mother_birth_place",
  "mother_birth_date",
  "mother_phone",
];
const DATE_FIELDS = new Set(["birth_date", "father_birth_date", "mother_birth_date"]);

const toDateOnly = (value) => {
  if (!value) return null;
  if (value instanceof Date) return value.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
};

const toText = (value) => {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text ? text : null;
};

const badRequest = (message) => Object.assign(new Error(message), { statusCode: 400 });

/** Validasi sama dengan aplikasi: NIK 16 digit, telepon 8–15 digit, tanggal YYYY-MM-DD. */
const validateProfile = (profile, siblings) => {
  for (const key of ["father_nik", "mother_nik"]) {
    if (profile[key] && !/^\d{16}$/.test(profile[key])) {
      throw badRequest(`NIK ${key === "father_nik" ? "ayah" : "ibu"} harus 16 digit angka.`);
    }
  }
  for (const key of ["father_phone", "mother_phone"]) {
    if (profile[key] && !/^\+?\d{8,15}$/.test(profile[key].replace(/[\s-]/g, ""))) {
      throw badRequest(`Nomor telepon ${key === "father_phone" ? "ayah" : "ibu"} harus 8–15 digit.`);
    }
  }
  for (const key of DATE_FIELDS) {
    if (profile[key] && !/^\d{4}-\d{2}-\d{2}$/.test(profile[key])) {
      throw badRequest("Format tanggal harus YYYY-MM-DD.");
    }
  }
  siblings.forEach((sibling) => {
    if (!toText(sibling?.name)) throw badRequest("Nama saudara wajib diisi.");
    if (sibling.birth_date && !/^\d{4}-\d{2}-\d{2}$/.test(sibling.birth_date)) {
      throw badRequest("Format tanggal lahir saudara harus YYYY-MM-DD.");
    }
  });
};

const toAppDocument = (row) => ({
  id: row.id,
  file_name: row.file_name,
  original_file_name: row.original_file_name,
  mime_type: row.mime_type,
  file_size: Number(row.file_size || 0),
  uploader_name: row.uploader_name || null,
  updated_at: row.updated_at,
});

/**
 * @param {object} deps fungsi dari RouterDatabase.js
 */
export const createDatabaseMobileRouter = ({
  STUDENT_DOCUMENT_TYPES,
  calculateCompletion,
  deleteStudentDocument,
  getStudentDocumentById,
  listStudentDocuments,
  loadParentStudentProfiles,
  removeFileIfExists,
  runStudentDocumentUpload,
  saveStudentDocumentUpload,
  toDocumentUploadError,
  updateStudentProfileData,
}) => {
  const router = Router();

  const parseStudentId = (req, res) => {
    const studentId = Number.parseInt(req.query.student_id, 10);
    if (!Number.isInteger(studentId) || studentId <= 0) {
      res.status(400).json({ message: "student_id wajib diisi." });
      return null;
    }
    return studentId;
  };

  /** Profil anak milik orang tua, atau null (403). */
  const loadOwnChild = async (db, req, studentId) => {
    const [row] = await loadParentStudentProfiles(db, req.user.id, studentId);
    return row || null;
  };

  const toProfilePayload = (row) => {
    const completion = calculateCompletion(row);
    const profile = {};
    PROFILE_FIELDS.forEach((key) => {
      const value = row[key];
      profile[key] = DATE_FIELDS.has(key)
        ? toDateOnly(value)
        : value === null || value === undefined
          ? null
          : String(value);
    });
    return {
      student: {
        id: row.student_id,
        full_name: row.full_name,
        nis: row.nis || null,
        class_name: row.class_name || null,
      },
      school: {
        education_unit: row.education_unit || null,
        academic_year: row.academic_year || null,
        class_name: row.class_name || null,
        grade_name: row.grade_name || null,
      },
      completion: { percent: completion.completionPercent, complete: completion.isComplete },
      profile,
      siblings: (row.siblings || []).map((sibling) => ({
        name: sibling.name,
        gender: sibling.gender || null,
        birth_date: toDateOnly(sibling.birth_date),
      })),
    };
  };

  // GET /api/database/mobile/student?student_id=
  router.get(
    "/student",
    authorize("parent"),
    withQuery(async (req, res, db) => {
      const studentId = parseStudentId(req, res);
      if (!studentId) return undefined;
      const row = await loadOwnChild(db, req, studentId);
      if (!row) return res.status(403).json({ message: NO_ACCESS });
      return res.json(toProfilePayload(row));
    }),
  );

  // PUT /api/database/mobile/student?student_id=
  // Body: { profile: { ...field yang berubah }, siblings?: [...] }. Field yang tidak
  // dikirim dipertahankan (updateStudentProfileData milik web menimpa semua kolom).
  router.put(
    "/student",
    authorize("parent"),
    withTransaction(async (req, res, client) => {
      const studentId = parseStudentId(req, res);
      if (!studentId) return undefined;
      const current = await loadOwnChild(client, req, studentId);
      if (!current) return res.status(403).json({ message: NO_ACCESS });

      const existing = toProfilePayload(current);
      const changes = req.body?.profile && typeof req.body.profile === "object" ? req.body.profile : {};
      const merged = { ...existing.profile };
      PROFILE_FIELDS.forEach((key) => {
        if (Object.prototype.hasOwnProperty.call(changes, key)) merged[key] = toText(changes[key]);
      });
      const siblings = Array.isArray(req.body?.siblings)
        ? req.body.siblings.map((sibling) => ({
            name: toText(sibling?.name),
            gender: toText(sibling?.gender),
            birth_date: toText(sibling?.birth_date),
          }))
        : existing.siblings;

      validateProfile(merged, Array.isArray(req.body?.siblings) ? siblings : []);
      await updateStudentProfileData(client, studentId, { ...merged, siblings });

      const updated = await loadOwnChild(client, req, studentId);
      return res.json({ message: "Data siswa berhasil diperbarui.", ...toProfilePayload(updated) });
    }),
  );

  // GET /api/database/mobile/documents?student_id=
  router.get(
    "/documents",
    authorize("parent"),
    withQuery(async (req, res, db) => {
      const studentId = parseStudentId(req, res);
      if (!studentId) return undefined;
      if (!(await loadOwnChild(db, req, studentId))) {
        return res.status(403).json({ message: NO_ACCESS });
      }

      const documents = await listStudentDocuments(db, studentId);
      return res.json({
        types: Object.entries(STUDENT_DOCUMENT_TYPES).map(([type, label]) => {
          const document = documents.find((item) => item.document_type === type);
          return { type, label, document: document ? toAppDocument(document) : null };
        }),
        max_size_bytes: MAX_SIZE_BYTES,
        extensions: EXTENSIONS,
      });
    }),
  );

  // POST /api/database/mobile/documents?student_id=   (multipart: file, document_type)
  router.post(
    "/documents",
    authorize("parent"),
    withTransaction(async (req, res, client) => {
      const studentId = parseStudentId(req, res);
      if (!studentId) return undefined;
      const child = await loadOwnChild(client, req, studentId);
      if (!child) return res.status(403).json({ message: NO_ACCESS });

      // Nama file memakai nama siswa (lihat studentDocumentStorage).
      req.documentAccess = { student_id: studentId, student_name: child.full_name };
      let uploadedFilePath = null;
      try {
        await runStudentDocumentUpload(req, res);
        if (!req.file) {
          return res.status(400).json({ message: "File berkas wajib diunggah." });
        }
        uploadedFilePath = req.file.path;
        const result = await saveStudentDocumentUpload(client, {
          studentId,
          userId: req.user.id,
          file: req.file,
          documentType: req.body?.document_type,
        });
        return res.status(result.created ? 201 : 200).json({
          message: result.message,
          document: toAppDocument(result.document),
        });
      } catch (error) {
        if (uploadedFilePath) removeFileIfExists(uploadedFilePath);
        throw toDocumentUploadError(error);
      }
    }),
  );

  // DELETE /api/database/mobile/documents/:id?student_id=
  router.delete(
    "/documents/:id",
    authorize("parent"),
    withTransaction(async (req, res, client) => {
      const studentId = parseStudentId(req, res);
      if (!studentId) return undefined;
      if (!(await loadOwnChild(client, req, studentId))) {
        return res.status(403).json({ message: NO_ACCESS });
      }
      const documentId = Number.parseInt(req.params.id, 10);
      if (!Number.isInteger(documentId)) {
        return res.status(400).json({ message: "ID dokumen tidak valid." });
      }
      const message = await deleteStudentDocument(client, studentId, documentId);
      if (!message) return res.status(404).json({ message: "Dokumen siswa tidak ditemukan." });
      return res.json({ message });
    }),
  );

  // GET /api/database/mobile/documents/:id/file?student_id=
  router.get(
    "/documents/:id/file",
    authorize("parent"),
    withQuery(async (req, res, db) => {
      const studentId = parseStudentId(req, res);
      if (!studentId) return undefined;
      if (!(await loadOwnChild(db, req, studentId))) {
        return res.status(403).json({ message: NO_ACCESS });
      }
      const documentId = Number.parseInt(req.params.id, 10);
      const document = Number.isInteger(documentId)
        ? await getStudentDocumentById(db, studentId, documentId)
        : null;
      if (!document || !fs.existsSync(document.file_path)) {
        return res.status(404).json({ message: "Dokumen siswa tidak ditemukan." });
      }
      return res.download(document.file_path, document.file_name);
    }),
  );

  return router;
};
