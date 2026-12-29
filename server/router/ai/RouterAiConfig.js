import { Router } from "express";
import crypto from "crypto";
import multer from "multer";
import { withTransaction, withQuery } from "../../utils/wrapper.js";
import { authorize } from "../../middleware/authorize.js";
import { findRate, getUsdIdrRates } from "../../utils/exchangeRate.js";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 25 * 1024 * 1024,
  },
});

const FEATURE_CODES = [
  "question_generator",
  "essay_grader",
  "speech_to_text",
];

const DEFAULT_CONFIG = {
  provider: "openai",
  has_api_key: false,
  api_key_hint: null,
  default_model_text: "gpt-4.1-mini",
  default_model_audio: "gpt-4o-mini-transcribe",
  default_language: "id",
  default_mode: "live",
  max_audio_duration_seconds: 300,
  max_audio_file_size_mb: 20,
  is_active: true,
  last_test_at: null,
  last_test_status: null,
  last_test_message: null,
  features: {
    question_generator: true,
    essay_grader: true,
    speech_to_text: true,
  },
};

const getCipherSecret = () =>
  process.env.AI_CONFIG_CIPHER_KEY ||
  process.env.STT_CONFIG_CIPHER_KEY ||
  process.env.JWT ||
  "lms-ai-config-local-secret";

const getAesKey = () =>
  crypto.createHash("sha256").update(getCipherSecret()).digest();

const encryptApiKey = (plainText) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", getAesKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(String(plainText), "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${authTag.toString("hex")}:${encrypted.toString("hex")}`;
};

const decryptApiKey = (encryptedValue) => {
  if (!encryptedValue) return "";

  const [ivHex, authTagHex, dataHex] = String(encryptedValue).split(":");
  if (!ivHex || !authTagHex || !dataHex) {
    return String(encryptedValue);
  }

  const decipher = crypto.createDecipheriv(
    "aes-256-gcm",
    getAesKey(),
    Buffer.from(ivHex, "hex"),
  );
  decipher.setAuthTag(Buffer.from(authTagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
};

const buildApiKeyHint = (apiKey) => {
  const normalized = String(apiKey || "").trim();
  if (!normalized) return null;
  if (normalized.length <= 8) return normalized;
  return `${normalized.slice(0, 4)}...${normalized.slice(-4)}`;
};

const normalizeFeatureMap = (features = {}) =>
  FEATURE_CODES.reduce((accumulator, featureCode) => {
    accumulator[featureCode] =
      features[featureCode] === undefined ? true : Boolean(features[featureCode]);
    return accumulator;
  }, {});

const toConfigResponse = (configRow, featureRows) => {
  const featureMap = normalizeFeatureMap(
    Object.fromEntries(
      featureRows.map((item) => [item.feature_code, Boolean(item.is_enabled)]),
    ),
  );

  if (!configRow) {
    return {
      ...DEFAULT_CONFIG,
      features: featureMap,
    };
  }

  return {
    id: configRow.id,
    provider: configRow.provider,
    has_api_key: Boolean(configRow.api_key_encrypted),
    api_key_hint: configRow.api_key_hint,
    default_model_text: configRow.default_model_text,
    default_model_audio: configRow.default_model_audio,
    default_language: configRow.default_language,
    default_mode: configRow.default_mode,
    max_audio_duration_seconds: configRow.max_audio_duration_seconds,
    max_audio_file_size_mb: configRow.max_audio_file_size_mb,
    is_active: configRow.is_active,
    last_test_at: configRow.last_test_at,
    last_test_status: configRow.last_test_status,
    last_test_message: configRow.last_test_message,
    features: featureMap,
  };
};

const getTeacherConfigBundle = async (db, teacherId) => {
  const configResult = await db.query(
    `SELECT *
     FROM ai_teacher_config
     WHERE teacher_id = $1
     LIMIT 1`,
    [teacherId],
  );

  const configRow = configResult.rows[0] || null;
  const featureRows = configRow
    ? (
        await db.query(
          `SELECT feature_code, is_enabled
           FROM ai_teacher_feature
           WHERE teacher_config_id = $1`,
          [configRow.id],
        )
      ).rows
    : [];

  return {
    configRow,
    featureRows,
    config: toConfigResponse(configRow, featureRows),
  };
};

router.get(
  "/config",
  authorize("teacher"),
  withQuery(async (req, res, db) => {
    const teacherId = req.user.id;

    const configResult = await db.query(
      `SELECT *
       FROM ai_teacher_config
       WHERE teacher_id = $1
       LIMIT 1`,
      [teacherId],
    );

    const configRow = configResult.rows[0] || null;

    const featureResult = configRow
      ? await db.query(
          `SELECT feature_code, is_enabled
           FROM ai_teacher_feature
           WHERE teacher_config_id = $1`,
          [configRow.id],
        )
      : { rows: [] };

    res.json({
      code: 200,
      message: "OK",
      data: toConfigResponse(configRow, featureResult.rows),
    });
  }),
);

router.put(
  "/config",
  authorize("teacher"),
  withTransaction(async (req, res, client) => {
    const teacherId = req.user.id;
    const {
      provider = "openai",
      api_key,
      default_model_text = DEFAULT_CONFIG.default_model_text,
      default_model_audio = DEFAULT_CONFIG.default_model_audio,
      default_language = DEFAULT_CONFIG.default_language,
      default_mode = DEFAULT_CONFIG.default_mode,
      max_audio_duration_seconds = DEFAULT_CONFIG.max_audio_duration_seconds,
      max_audio_file_size_mb = DEFAULT_CONFIG.max_audio_file_size_mb,
      is_active = true,
      features = DEFAULT_CONFIG.features,
    } = req.body || {};

    const normalizedProvider = String(provider || "openai").trim().toLowerCase();
    if (normalizedProvider !== "openai") {
      return res.status(400).json({
        code: 400,
        message: "Provider saat ini hanya mendukung OpenAI",
      });
    }

    const normalizedMode = ["live", "ai"].includes(default_mode)
      ? default_mode
      : DEFAULT_CONFIG.default_mode;
    const normalizedLanguage = String(default_language || "id").trim() || "id";
    const normalizedTextModel =
      String(default_model_text || DEFAULT_CONFIG.default_model_text).trim() ||
      DEFAULT_CONFIG.default_model_text;
    const normalizedAudioModel =
      String(default_model_audio || DEFAULT_CONFIG.default_model_audio).trim() ||
      DEFAULT_CONFIG.default_model_audio;
    const normalizedDuration = Math.max(
      30,
      Number(max_audio_duration_seconds) || DEFAULT_CONFIG.max_audio_duration_seconds,
    );
    const normalizedFileSize = Math.max(
      1,
      Number(max_audio_file_size_mb) || DEFAULT_CONFIG.max_audio_file_size_mb,
    );
    const normalizedFeatures = normalizeFeatureMap(features);
    const normalizedApiKey = String(api_key || "").trim();

    const existingResult = await client.query(
      `SELECT *
       FROM ai_teacher_config
       WHERE teacher_id = $1
       LIMIT 1`,
      [teacherId],
    );

    let configRow = existingResult.rows[0] || null;

    if (!configRow) {
      const insertResult = await client.query(
        `INSERT INTO ai_teacher_config (
          teacher_id,
          provider,
          api_key_encrypted,
          api_key_hint,
          default_model_text,
          default_model_audio,
          default_language,
          default_mode,
          max_audio_duration_seconds,
          max_audio_file_size_mb,
          is_active
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING *`,
        [
          teacherId,
          normalizedProvider,
          normalizedApiKey ? encryptApiKey(normalizedApiKey) : "",
          buildApiKeyHint(normalizedApiKey),
          normalizedTextModel,
          normalizedAudioModel,
          normalizedLanguage,
          normalizedMode,
          normalizedDuration,
          normalizedFileSize,
          Boolean(is_active),
        ],
      );
      configRow = insertResult.rows[0];
    } else {
      const nextEncryptedApiKey = normalizedApiKey
        ? encryptApiKey(normalizedApiKey)
        : configRow.api_key_encrypted;
      const nextApiKeyHint = normalizedApiKey
        ? buildApiKeyHint(normalizedApiKey)
        : configRow.api_key_hint;

      const updateResult = await client.query(
        `UPDATE ai_teacher_config
         SET provider = $1,
             api_key_encrypted = $2,
             api_key_hint = $3,
             default_model_text = $4,
             default_model_audio = $5,
             default_language = $6,
             default_mode = $7,
             max_audio_duration_seconds = $8,
             max_audio_file_size_mb = $9,
             is_active = $10,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $11
         RETURNING *`,
        [
          normalizedProvider,
          nextEncryptedApiKey,
          nextApiKeyHint,
          normalizedTextModel,
          normalizedAudioModel,
          normalizedLanguage,
          normalizedMode,
          normalizedDuration,
          normalizedFileSize,
          Boolean(is_active),
          configRow.id,
        ],
      );
      configRow = updateResult.rows[0];
    }

    await client.query(`DELETE FROM ai_teacher_feature WHERE teacher_config_id = $1`, [
      configRow.id,
    ]);

    for (const featureCode of FEATURE_CODES) {
      await client.query(
        `INSERT INTO ai_teacher_feature (
          teacher_config_id,
          feature_code,
          is_enabled,
          updated_at
        ) VALUES ($1, $2, $3, CURRENT_TIMESTAMP)`,
        [configRow.id, featureCode, normalizedFeatures[featureCode]],
      );
    }

    const featureResult = await client.query(
      `SELECT feature_code, is_enabled
       FROM ai_teacher_feature
       WHERE teacher_config_id = $1`,
      [configRow.id],
    );

    res.json({
      code: 200,
      message: "Konfigurasi AI berhasil disimpan",
      data: toConfigResponse(configRow, featureResult.rows),
    });
  }),
);

router.post(
  "/test-connection",
  authorize("teacher"),
  withTransaction(async (req, res, client) => {
    const teacherId = req.user.id;
    const { api_key } = req.body || {};

    const configResult = await client.query(
      `SELECT *
       FROM ai_teacher_config
       WHERE teacher_id = $1
       LIMIT 1`,
      [teacherId],
    );

    const configRow = configResult.rows[0] || null;
    const requestApiKey = String(api_key || "").trim();
    const storedApiKey = configRow?.api_key_encrypted
      ? decryptApiKey(configRow.api_key_encrypted)
      : "";
    const resolvedApiKey = requestApiKey || storedApiKey;

    if (!resolvedApiKey) {
      return res.status(400).json({
        code: 400,
        message: "API key belum tersedia. Simpan atau isi API key terlebih dahulu.",
      });
    }

    let nextStatus = "failed";
    let nextMessage = "Koneksi ke OpenAI gagal";

    try {
      const response = await fetch("https://api.openai.com/v1/models", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${resolvedApiKey}`,
        },
      });

      if (!response.ok) {
        const errorPayload = await response.json().catch(() => null);
        nextMessage =
          errorPayload?.error?.message ||
          `OpenAI merespons dengan status ${response.status}`;
      } else {
        nextStatus = "success";
        nextMessage = "Koneksi OpenAI valid dan siap digunakan";
      }
    } catch (error) {
      nextMessage = error.message || nextMessage;
    }

    if (configRow) {
      await client.query(
        `UPDATE ai_teacher_config
         SET last_test_at = CURRENT_TIMESTAMP,
             last_test_status = $1,
             last_test_message = $2,
             updated_at = CURRENT_TIMESTAMP
         WHERE id = $3`,
        [nextStatus, nextMessage, configRow.id],
      );
    }

    if (nextStatus === "failed") {
      return res.status(400).json({
        code: 400,
        message: nextMessage,
        data: {
          status: nextStatus,
          message: nextMessage,
        },
      });
    }

    res.json({
      code: 200,
      message: nextMessage,
      data: {
        status: nextStatus,
        message: nextMessage,
      },
    });
  }),
);

router.post(
  "/transcribe",
  authorize("teacher"),
  upload.single("file"),
  withTransaction(async (req, res, client) => {
    const teacherId = req.user.id;
    const { configRow, config } = await getTeacherConfigBundle(client, teacherId);
    const file = req.file;

    if (!file) {
      return res.status(400).json({
        code: 400,
        message: "File audio wajib diunggah.",
      });
    }

    if (!configRow || !config.has_api_key) {
      return res.status(403).json({
        code: 403,
        message: "API key OpenAI guru belum tersedia.",
      });
    }

    if (!config.is_active) {
      return res.status(403).json({
        code: 403,
        message: "Konfigurasi AI guru sedang dinonaktifkan.",
      });
    }

    if (!config.features?.speech_to_text) {
      return res.status(403).json({
        code: 403,
        message: "Fitur speech to text tidak aktif untuk akun guru ini.",
      });
    }

    const maxFileSizeBytes = Number(config.max_audio_file_size_mb || 20) * 1024 * 1024;
    if (file.size > maxFileSizeBytes) {
      return res.status(400).json({
        code: 400,
        message: `Ukuran file melebihi batas ${config.max_audio_file_size_mb} MB.`,
      });
    }

    const resolvedApiKey = decryptApiKey(configRow.api_key_encrypted);
    const formData = new FormData();
    formData.append(
      "file",
      new Blob([file.buffer], { type: file.mimetype || "audio/webm" }),
      file.originalname || "audio.webm",
    );
    formData.append(
      "model",
      config.default_model_audio || DEFAULT_CONFIG.default_model_audio,
    );
    formData.append(
      "language",
      String(config.default_language || DEFAULT_CONFIG.default_language),
    );

    let transcriptText = "";
    let usageStatus = "failed";
    let errorMessage = null;

    try {
      const response = await fetch("https://api.openai.com/v1/audio/transcriptions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resolvedApiKey}`,
        },
        body: formData,
      });

      const payload = await response.json().catch(() => null);

      if (!response.ok) {
        errorMessage =
          payload?.error?.message ||
          `OpenAI merespons dengan status ${response.status}`;
      } else {
        transcriptText = payload?.text || "";
        usageStatus = "success";
      }
    } catch (error) {
      errorMessage = error.message || "Gagal memproses transkripsi audio.";
    }

    await client.query(
      `INSERT INTO ai_usage_log (
        teacher_id,
        teacher_config_id,
        feature_code,
        provider,
        model,
        request_type,
        mode,
        input_units,
        transcript_text,
        estimated_cost_usd,
        status,
        error_message
      ) VALUES ($1, $2, 'speech_to_text', $3, $4, 'audio', 'ai', $5, $6, $7, $8, $9)`,
      [
        teacherId,
        configRow.id,
        config.provider,
        config.default_model_audio || DEFAULT_CONFIG.default_model_audio,
        file.size,
        transcriptText || null,
        null,
        usageStatus,
        errorMessage,
      ],
    );

    if (usageStatus !== "success") {
      return res.status(400).json({
        code: 400,
        message: errorMessage || "Gagal mentranskrip audio.",
      });
    }

    res.json({
      code: 200,
      message: "Audio berhasil ditranskrip",
      data: {
        text: transcriptText,
        model: config.default_model_audio || DEFAULT_CONFIG.default_model_audio,
      },
    });
  }),
);

/**
 * Biaya rupiah per job, memakai kurs pada tanggal tiap pemakaian (bukan kurs hari ini).
 * Null bila kurs tidak tersedia; laporan tetap tampil dalam USD.
 */
const getUsageCostIdr = async (db, teacherId) => {
  const { rows } = await db.query(
    `SELECT
       log.feature_code,
       log.job_id,
       to_char(log.created_at, 'YYYY-MM-DD') AS usage_date,
       SUM(log.total_cost_usd)::float8 AS cost_usd
     FROM ai_usage_log log
     WHERE log.teacher_id = $1
       AND log.job_id IS NOT NULL
       AND log.total_cost_usd > 0
       AND (
         (log.feature_code = 'essay_grader' AND EXISTS (
           SELECT 1 FROM cbt.c_ai_grading_job job
           WHERE job.id = log.job_id AND job.requested_by = $1
         ))
         OR (log.feature_code = 'question_generator' AND EXISTS (
           SELECT 1 FROM cbt.c_ai_question_job job
           WHERE job.id = log.job_id AND job.requested_by = $1
         ))
       )
     GROUP BY log.feature_code, log.job_id, usage_date
     ORDER BY usage_date`,
    [teacherId],
  );

  const today = new Date().toISOString().slice(0, 10);
  const rates = await getUsdIdrRates(rows[0]?.usage_date || today);
  if (!rates) return null;

  const byJob = {};
  const byFeature = {};
  let total = 0;
  for (const row of rows) {
    const cost = row.cost_usd * findRate(rates, row.usage_date);
    const jobKey = `${row.feature_code}:${row.job_id}`;
    byJob[jobKey] = (byJob[jobKey] || 0) + cost;
    byFeature[row.feature_code] = (byFeature[row.feature_code] || 0) + cost;
    total += cost;
  }
  return { byJob, byFeature, total, latestRate: rates.at(-1) };
};

router.get(
  "/usage-report",
  authorize("teacher"),
  withQuery(async (req, res, db) => {
    const teacherId = req.user.id;
    const limit = Math.max(1, Math.min(200, Number(req.query.limit) || 50));

    const rowsResult = await db.query(
      `
        WITH usage_per_job AS (
          SELECT
            log.feature_code,
            log.job_id,
            COUNT(log.id)::int AS total_requests,
            COALESCE(SUM(log.total_tokens), 0)::bigint AS total_tokens,
            COALESCE(SUM(log.total_cost_usd), 0)::numeric(18,6) AS total_cost_usd,
            COALESCE(
              STRING_AGG(DISTINCT log.model, ', ' ORDER BY log.model)
                FILTER (WHERE log.model IS NOT NULL AND log.model <> ''),
              ''
            ) AS models
          FROM ai_usage_log log
          WHERE log.teacher_id = $1
            AND log.feature_code IN ('question_generator', 'essay_grader')
            AND log.job_id IS NOT NULL
          GROUP BY log.feature_code, log.job_id
        )
        SELECT
          usage.feature_code,
          usage.job_id,
          CASE
            WHEN usage.feature_code = 'essay_grader' THEN 'Koreksi Essay'
            WHEN usage.feature_code = 'question_generator' THEN 'Generator Soal'
            ELSE usage.feature_code
          END AS task_name,
          COALESCE(grade_job.status, question_job.status, 'unknown') AS status,
          COALESCE(grade_job.error_message, question_job.error_message) AS error_message,
          COALESCE(grade_job.requested_at, question_job.requested_at) AS requested_at,
          COALESCE(grade_job.started_at, question_job.started_at) AS started_at,
          COALESCE(grade_job.finished_at, question_job.finished_at) AS finished_at,
          CASE
            WHEN usage.feature_code = 'essay_grader'
              THEN COALESCE(exam.name, CONCAT('Ujian #', grade_job.exam_id::text))
            WHEN usage.feature_code = 'question_generator'
              THEN COALESCE(bank.title, CONCAT('Bank #', question_job.bank_id::text))
            ELSE '-'
          END AS reference_name,
          CASE
            WHEN usage.feature_code = 'essay_grader'
              THEN COALESCE(grade_job.total_items, 0)
            WHEN usage.feature_code = 'question_generator'
              THEN COALESCE(question_job.total_requested, 0)
            ELSE 0
          END::bigint AS total_units,
          CASE
            WHEN usage.feature_code = 'essay_grader'
              THEN COALESCE(grade_job.processed_items, 0)
            WHEN usage.feature_code = 'question_generator'
              THEN COALESCE(question_job.total_generated, 0)
            ELSE 0
          END::bigint AS processed_units,
          usage.total_requests,
          usage.total_tokens,
          usage.total_cost_usd,
          usage.models
        FROM usage_per_job usage
        LEFT JOIN cbt.c_ai_grading_job grade_job
          ON usage.feature_code = 'essay_grader'
          AND grade_job.id = usage.job_id
          AND grade_job.requested_by = $1
        LEFT JOIN cbt.c_exam exam ON exam.id = grade_job.exam_id
        LEFT JOIN cbt.c_ai_question_job question_job
          ON usage.feature_code = 'question_generator'
          AND question_job.id = usage.job_id
          AND question_job.requested_by = $1
        LEFT JOIN cbt.c_bank bank ON bank.id = question_job.bank_id
        WHERE (usage.feature_code = 'essay_grader' AND grade_job.id IS NOT NULL)
           OR (usage.feature_code = 'question_generator' AND question_job.id IS NOT NULL)
        ORDER BY COALESCE(grade_job.requested_at, question_job.requested_at) DESC, usage.job_id DESC
        LIMIT $2
      `,
      [teacherId, limit],
    );

    const summaryResult = await db.query(
      `
        WITH usage_per_job AS (
          SELECT
            log.feature_code,
            log.job_id,
            COALESCE(SUM(log.total_tokens), 0)::bigint AS total_tokens,
            COALESCE(SUM(log.total_cost_usd), 0)::numeric(18,6) AS total_cost_usd
          FROM ai_usage_log log
          WHERE log.teacher_id = $1
            AND log.feature_code IN ('question_generator', 'essay_grader')
            AND log.job_id IS NOT NULL
          GROUP BY log.feature_code, log.job_id
        ),
        usage_with_status AS (
          SELECT
            usage.feature_code,
            usage.job_id,
            usage.total_tokens,
            usage.total_cost_usd,
            CASE
              WHEN usage.feature_code = 'essay_grader' THEN grade_job.status
              WHEN usage.feature_code = 'question_generator' THEN question_job.status
              ELSE 'unknown'
            END AS status
          FROM usage_per_job usage
          LEFT JOIN cbt.c_ai_grading_job grade_job
            ON usage.feature_code = 'essay_grader'
            AND grade_job.id = usage.job_id
            AND grade_job.requested_by = $1
          LEFT JOIN cbt.c_ai_question_job question_job
            ON usage.feature_code = 'question_generator'
            AND question_job.id = usage.job_id
            AND question_job.requested_by = $1
          WHERE (usage.feature_code = 'essay_grader' AND grade_job.id IS NOT NULL)
             OR (usage.feature_code = 'question_generator' AND question_job.id IS NOT NULL)
        ),
        feature_summary AS (
          SELECT
            feature_code,
            COUNT(*)::int AS total_jobs,
            COUNT(*) FILTER (WHERE status = 'completed')::int AS completed_jobs,
            COUNT(*) FILTER (WHERE status = 'failed')::int AS failed_jobs,
            COUNT(*) FILTER (WHERE status IN ('queued', 'running'))::int AS active_jobs,
            COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
            COALESCE(SUM(total_cost_usd), 0)::numeric(18,6) AS total_cost_usd,
            CASE
              WHEN COUNT(*) > 0
                THEN (COALESCE(SUM(total_cost_usd), 0) / COUNT(*))::numeric(18,6)
              ELSE 0::numeric(18,6)
            END AS avg_cost_per_run_usd
          FROM usage_with_status
          GROUP BY feature_code
        )
        SELECT
          COALESCE(SUM(total_jobs), 0)::int AS total_jobs,
          COALESCE(SUM(completed_jobs), 0)::int AS completed_jobs,
          COALESCE(SUM(failed_jobs), 0)::int AS failed_jobs,
          COALESCE(SUM(active_jobs), 0)::int AS active_jobs,
          COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens,
          COALESCE(SUM(total_cost_usd), 0)::numeric(18,6) AS total_cost_usd,
          COALESCE(
            (
              SELECT jsonb_object_agg(
                feature_code,
                jsonb_build_object(
                  'total_jobs', total_jobs,
                  'completed_jobs', completed_jobs,
                  'failed_jobs', failed_jobs,
                  'active_jobs', active_jobs,
                  'total_tokens', total_tokens,
                  'total_cost_usd', total_cost_usd,
                  'avg_cost_per_run_usd', avg_cost_per_run_usd
                )
              )
              FROM feature_summary
            ),
            '{}'::jsonb
          ) AS by_feature
        FROM feature_summary
      `,
      [teacherId],
    );

    const summary = summaryResult.rows[0];
    const costIdr = await getUsageCostIdr(db, teacherId);

    if (costIdr) {
      summary.total_cost_idr = costIdr.total;
      for (const [featureCode, item] of Object.entries(summary.by_feature)) {
        item.avg_cost_per_run_idr =
          (costIdr.byFeature[featureCode] || 0) / item.total_jobs;
      }
      for (const row of rowsResult.rows) {
        row.total_cost_idr = costIdr.byJob[`${row.feature_code}:${row.job_id}`] || 0;
      }
    }

    res.json({
      code: 200,
      message: "OK",
      data: {
        summary,
        rows: rowsResult.rows,
        exchange_rate: costIdr?.latestRate || null,
      },
    });
  }),
);

export default router;
