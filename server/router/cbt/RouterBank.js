import { Router } from "express";
import { withTransaction, withQuery } from "../../utils/wrapper.js";
import { authorize } from "../../middleware/authorize.js";

const router = Router();

// 1. GET List Bank Soal (Filtered by Role & Homebase)
router.get(
  "/get-banks",
  authorize("satuan", "teacher"),
  // UBAH DISINI: Argumen ke-3 adalah 'pool', bukan fungsi 'query'
  withQuery(async (req, res, pool) => {
    const { page = 1, limit = 10, search = "" } = req.query;
    const { id: userId, role, homebase_id } = req.user;
    const normalizedSearch = String(search || "").trim();

    const offset = (page - 1) * limit;

    // --- 1. Dynamic Query Builder ---
    const params = [];
    const conditions = [];
    let paramIndex = 1;

    if (normalizedSearch) {
      params.push(`%${normalizedSearch}%`);
      conditions.push(`(
        b.title ILIKE $${paramIndex}
        OR s.name ILIKE $${paramIndex}
        OR t.full_name ILIKE $${paramIndex}
      )`);
      paramIndex++;
    }

    // Logika Filter
    if (role === "teacher") {
      // Guru: Hanya melihat bank soal miliknya
      conditions.push(`b.teacher_id = $${paramIndex}`);
      params.push(userId);
      paramIndex++;
    } else if (role === "admin" && homebase_id) {
      // Admin Satuan: Melihat bank soal milik guru di homebase yg sama
      // Join ke u_teachers (ut) diperlukan untuk cek homebase guru pembuat soal
      conditions.push(`ut.homebase_id = $${paramIndex}`);
      params.push(homebase_id);
      paramIndex++;
    }

    const whereClause =
      conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // --- 2. Main Query ---
    const sql = `
      SELECT 
        b.id, 
        b.title, 
        b.type, 
        b.created_at,
        b.subject_id,  -- PENTING: Diperlukan untuk Default Value Dropdown Mapel
        b.teacher_id,  -- PENTING: Diperlukan untuk Default Value Dropdown Guru
        s.name as subject_name,
        s.code as subject_code,
        t.full_name as teacher_name
      FROM cbt.c_bank b
      LEFT JOIN a_subject s ON b.subject_id = s.id
      LEFT JOIN u_users t ON b.teacher_id = t.id
      LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id 
      ${whereClause}
      ORDER BY b.created_at DESC
      LIMIT $${paramIndex} OFFSET $${paramIndex + 1}
    `;
    // --- 3. Count Query ---
    const countSql = `
      SELECT COUNT(*) as total 
      FROM cbt.c_bank b
      LEFT JOIN a_subject s ON b.subject_id = s.id
      LEFT JOIN u_users t ON b.teacher_id = t.id
      LEFT JOIN u_teachers ut ON b.teacher_id = ut.user_id
      ${whereClause}
    `;

    const queryParams = [...params, limit, offset];
    const countParams = [...params];

    // UBAH DISINI: Gunakan pool.query() dan ambil .rows
    const resultData = await pool.query(sql, queryParams);
    const data = resultData.rows;

    const resultCount = await pool.query(countSql, countParams);
    const countResult = resultCount.rows;

    const total = parseInt(countResult[0]?.total || 0);
    const hasMore = offset + data.length < total;

    res.json({
      data,
      page: parseInt(page),
      total,
      hasMore,
    });
  }),
);

// 2. GET Subjects (Untuk Dropdown di Form)
router.get(
  "/get-subjects",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    // Ubah argumen jadi pool
    const sql = `SELECT id, name, code FROM a_subject ORDER BY name ASC`;
    // Gunakan pool.query dan ambil .rows
    const result = await pool.query(sql);
    res.json(result.rows);
  }),
);

// 3. CREATE Bank Soal
router.post(
  "/create-bank",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { title, subject_id, type, teacher_id } = req.body;
    const { id: userId, role } = req.user;

    // LOGIKA PENENTUAN GURU
    let finalTeacherId = userId; // Default: Diri sendiri (untuk guru)

    if (role === "admin") {
      if (!teacher_id) {
        return res.status(400).json({ message: "Admin wajib memilih guru" });
      }
      finalTeacherId = teacher_id;
    }

    const sql = `
      INSERT INTO cbt.c_bank (teacher_id, subject_id, title, type)
      VALUES ($1, $2, $3, $4) RETURNING id
    `;
    const result = await client.query(sql, [
      finalTeacherId,
      subject_id,
      title,
      type,
    ]);

    res.json({ message: "Bank soal berhasil dibuat", id: result.rows[0].id });
  }),
);

// 4. UPDATE Bank Soal
router.put(
  "/update-bank/:id",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id } = req.params;
    const { title, subject_id, type, teacher_id } = req.body;
    const { role } = req.user;

    // Query dulu data lama untuk cek kepemilikan (jika perlu validasi ketat)
    // Untuk simplifikasi, kita update field yang dikirim saja

    let sql, params;

    if (role === "admin") {
      // Admin bisa ganti teacher_id
      sql = `
            UPDATE cbt.c_bank
            SET title = $1, subject_id = $2, type = $3, teacher_id = $4
            WHERE id = $5
         `;
      params = [title, subject_id, type, teacher_id, id];
    } else {
      // Guru TIDAK BISA ganti teacher_id (tetap punya dia)
      sql = `
            UPDATE cbt.c_bank
            SET title = $1, subject_id = $2, type = $3
            WHERE id = $4
         `;
      params = [title, subject_id, type, id];
    }

    await client.query(sql, params);
    res.json({ message: "Bank soal berhasil diperbarui" });
  }),
);

// 5. DELETE Bank Soal
router.delete(
  "/delete-bank/:id",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { id } = req.params;
    // Fallback untuk database lama yang constraint FK-nya belum memakai
    // ON DELETE CASCADE secara penuh di rantai c_bank -> c_exam -> c_student_answer.
    await client.query(
      `
        DELETE FROM cbt.c_student_answer a
        USING cbt.c_exam e,
              cbt.c_question q
        WHERE a.exam_id = e.id
          AND a.question_id = q.id
          AND e.bank_id = $1
          AND q.bank_id = $1
      `,
      [id],
    );

    await client.query(
      `
        DELETE FROM cbt.c_student_answer a
        USING cbt.c_question q
        WHERE a.question_id = q.id
          AND q.bank_id = $1
      `,
      [id],
    );

    await client.query(
      `
        DELETE FROM cbt.c_student_session s
        USING cbt.c_exam e
        WHERE s.exam_id = e.id
          AND e.bank_id = $1
      `,
      [id],
    );

    await client.query(`DELETE FROM cbt.c_exam WHERE bank_id = $1`, [id]);

    const deleteResult = await client.query(
      `DELETE FROM cbt.c_bank WHERE id = $1 RETURNING id`,
      [id],
    );

    if (deleteResult.rowCount === 0) {
      return res.status(404).json({ message: "Bank soal tidak ditemukan" });
    }

    res.json({ message: "Bank soal berhasil dihapus" });
  }),
);

router.get(
  "/get-teachers",
  authorize("satuan", "admin"),
  withQuery(async (req, res, pool) => {
    const { homebase_id } = req.user;

    // Ambil guru yang satu homebase dengan admin
    const sql = `
        SELECT 
          u.id, 
          u.full_name,
          COALESCE(
            json_agg(DISTINCT ats.subject_id) FILTER (WHERE ats.subject_id IS NOT NULL),
            '[]'
          ) AS subject_ids,
          COALESCE(
            json_agg(
              DISTINCT jsonb_build_object('id', s.id, 'name', s.name)
            ) FILTER (WHERE s.id IS NOT NULL),
            '[]'
          ) AS subjects
        FROM u_users u
        JOIN u_teachers t ON u.id = t.user_id
        LEFT JOIN at_subject ats ON ats.teacher_id = u.id
        LEFT JOIN a_subject s ON s.id = ats.subject_id
        WHERE t.homebase_id = $1 AND u.is_active = true
        GROUP BY u.id, u.full_name
        ORDER BY u.full_name ASC
    `;
    const result = await pool.query(sql, [homebase_id]);
    res.json(result.rows);
  }),
);

// 6. GET Banks for Grouping (Filtered by Teacher)
router.get(
  "/get-banks-for-group",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { teacher_id } = req.query;

    let finalTeacherId = userId;

    if (role === "admin") {
      if (!teacher_id) {
        return res
          .status(400)
          .json({ message: "Admin wajib memilih guru" });
      }
      finalTeacherId = parseInt(teacher_id, 10);

      const checkTeacher = await pool.query(
        `
          SELECT 1
          FROM u_teachers 
          WHERE user_id = $1 AND homebase_id = $2
          LIMIT 1
        `,
        [finalTeacherId, homebase_id],
      );

      if (checkTeacher.rowCount === 0) {
        return res
          .status(403)
          .json({ message: "Guru tidak sesuai homebase" });
      }
    }

    const sql = `
      SELECT 
        b.id,
        b.title,
        b.type,
        b.subject_id,
        b.created_at,
        s.name as subject_name,
        s.code as subject_code,
        t.full_name as teacher_name,
        COALESCE(COUNT(q.id), 0) as total_questions,
        COALESCE(SUM(q.score_point), 0) as total_points
      FROM cbt.c_bank b
      LEFT JOIN cbt.c_question q ON q.bank_id = b.id
      LEFT JOIN a_subject s ON b.subject_id = s.id
      LEFT JOIN u_users t ON b.teacher_id = t.id
      WHERE b.teacher_id = $1
      GROUP BY b.id, s.name, s.code, t.full_name
      ORDER BY b.created_at DESC
    `;

    const result = await pool.query(sql, [finalTeacherId]);
    res.json(result.rows);
  }),
);

// 7. GROUP Banks and Create New Bank
router.post(
  "/group-bank",
  authorize("satuan", "teacher"),
  withTransaction(async (req, res, client) => {
    const { title, teacher_id, bank_ids = [], questions = [] } = req.body;
    const { id: userId, role, homebase_id } = req.user;

    if (!title) {
      return res.status(400).json({ message: "Nama bank soal wajib diisi" });
    }

    if (!Array.isArray(bank_ids) || bank_ids.length < 2) {
      return res
        .status(400)
        .json({ message: "Minimal pilih 2 bank soal" });
    }

    let finalTeacherId = userId;

    if (role === "admin") {
      if (!teacher_id) {
        return res
          .status(400)
          .json({ message: "Admin wajib memilih guru" });
      }
      finalTeacherId = parseInt(teacher_id, 10);

      const checkTeacher = await client.query(
        `
          SELECT 1
          FROM u_teachers 
          WHERE user_id = $1 AND homebase_id = $2
          LIMIT 1
        `,
        [finalTeacherId, homebase_id],
      );

      if (checkTeacher.rowCount === 0) {
        return res
          .status(403)
          .json({ message: "Guru tidak sesuai homebase" });
      }
    }

    const bankIds = bank_ids.map((id) => parseInt(id, 10)).filter(Boolean);

    if (bankIds.length < 2) {
      return res
        .status(400)
        .json({ message: "Minimal pilih 2 bank soal" });
    }

    const bankCheck = await client.query(
      `SELECT id, subject_id FROM cbt.c_bank WHERE id = ANY($1::int[]) AND teacher_id = $2`,
      [bankIds, finalTeacherId],
    );

    if (bankCheck.rowCount !== bankIds.length) {
      return res
        .status(400)
        .json({ message: "Bank soal tidak valid atau bukan milik guru" });
    }

    const subjectIds = [
      ...new Set(bankCheck.rows.map((row) => row.subject_id).filter(Boolean)),
    ];
    const finalSubjectId = subjectIds.length === 1 ? subjectIds[0] : null;

    if (!Array.isArray(questions) || questions.length < 1) {
      return res
        .status(400)
        .json({ message: "Pilih minimal 1 soal untuk digabungkan" });
    }

    const normalizedQuestions = questions
      .map((q) => ({
        question_id: parseInt(q.question_id, 10),
        score_point: parseInt(q.score_point, 10),
      }))
      .filter((q) => q.question_id && q.score_point);

    if (normalizedQuestions.length !== questions.length) {
      return res
        .status(400)
        .json({ message: "Poin soal wajib diisi" });
    }

    const totalPoints = normalizedQuestions.reduce(
      (acc, q) => acc + q.score_point,
      0,
    );

    if (totalPoints !== 100) {
      return res.status(400).json({
        message: "Total poin gabungan harus 100",
      });
    }

    const questionIds = normalizedQuestions.map((q) => q.question_id);

    const questionResult = await client.query(
      `
        SELECT
          q.id,
          q.bank_id,
          q.q_type,
          q.bloom_level,
          q.content,
          q.media_url,
          q.audio_url,
          q.group_id,
          q.group_order,
          g.title AS group_title,
          g.stimulus AS group_stimulus
        FROM cbt.c_question q
        LEFT JOIN cbt.c_question_group g ON g.id = q.group_id
        WHERE q.id = ANY($1::int[])
      `,
      [questionIds],
    );

    if (questionResult.rowCount !== questionIds.length) {
      return res
        .status(400)
        .json({ message: "Soal tidak valid atau tidak ditemukan" });
    }

    const questionById = new Map(
      questionResult.rows.map((row) => [row.id, row]),
    );

    const bankSet = new Set(bankIds);
    const bankCoverage = new Set();

    for (const q of questionResult.rows) {
      if (!bankSet.has(q.bank_id)) {
        return res
          .status(400)
          .json({ message: "Soal tidak berasal dari bank terpilih" });
      }
      bankCoverage.add(q.bank_id);
    }

    if (bankCoverage.size !== bankIds.length) {
      return res.status(400).json({
        message: "Setiap bank soal harus memiliki minimal 1 soal terpilih",
      });
    }

    const optionsResult = await client.query(
      `
        SELECT question_id, label, content, media_url, is_correct, score_point
        FROM cbt.c_question_options
        WHERE question_id = ANY($1::int[])
        ORDER BY id ASC
      `,
      [questionIds],
    );

    const optionsByQuestionId = optionsResult.rows.reduce((acc, opt) => {
      if (!acc[opt.question_id]) acc[opt.question_id] = [];
      acc[opt.question_id].push(opt);
      return acc;
    }, {});

    const insertBankResult = await client.query(
      `
        INSERT INTO cbt.c_bank (teacher_id, subject_id, title, type)
        VALUES ($1, $2, $3, $4)
        RETURNING id
      `,
      [finalTeacherId, finalSubjectId, title, "GB"],
    );

    const newBankId = insertBankResult.rows[0].id;

    const pointByQuestion = new Map(
      normalizedQuestions.map((q) => [q.question_id, q.score_point]),
    );
    const copiedQuestionIds = new Map();

    for (const q of questionResult.rows) {
      const forcedPoint = pointByQuestion.get(q.id) || 1;
      const insertQuestion = await client.query(
        `
          INSERT INTO cbt.c_question (bank_id, q_type, bloom_level, content, media_url, audio_url, score_point)
          VALUES ($1, $2, $3, $4, $5, $6, $7)
          RETURNING id
        `,
        [
          newBankId,
          q.q_type,
          q.bloom_level,
          q.content,
          q.media_url,
          q.audio_url,
          forcedPoint,
        ],
      );

      const newQuestionId = insertQuestion.rows[0].id;
      copiedQuestionIds.set(q.id, newQuestionId);
      const options = optionsByQuestionId[q.id] || [];

      // Pernyataan Benar/Salah: poin per pernyataan diskalakan agar jumlahnya
      // tetap sama dengan bobot soal di bank gabungan.
      const statementTotal = options.reduce(
        (sum, opt) => sum + (Number(opt.score_point) || 0),
        0,
      );
      const statementFactor =
        statementTotal > 0 ? Number(forcedPoint) / statementTotal : 1;

      for (const opt of options) {
        const optionPoint =
          opt.score_point === null || opt.score_point === undefined
            ? null
            : Number((Number(opt.score_point) * statementFactor).toFixed(2));
        await client.query(
          `
            INSERT INTO cbt.c_question_options (question_id, label, content, media_url, is_correct, score_point)
            VALUES ($1, $2, $3, $4, $5, $6)
          `,
          [newQuestionId, opt.label, opt.content, opt.media_url, opt.is_correct, optionPoint],
        );
      }
    }

    const copiedGroups = new Map();
    for (const q of questionResult.rows) {
      if (!q.group_id || !copiedQuestionIds.has(q.id)) continue;
      if (!copiedGroups.has(q.group_id)) {
        copiedGroups.set(q.group_id, {
          title: q.group_title || "Grup soal",
          stimulus: q.group_stimulus || "",
          members: [],
        });
      }
      copiedGroups.get(q.group_id).members.push(q);
    }

    for (const group of copiedGroups.values()) {
      if (group.members.length < 2) continue;
      group.members.sort(
        (left, right) => (left.group_order || 0) - (right.group_order || 0),
      );
      const newMemberIds = group.members.map((member) =>
        copiedQuestionIds.get(member.id),
      );
      const insertedGroup = await client.query(
        `
          INSERT INTO cbt.c_question_group (bank_id, title, stimulus, order_no)
          VALUES ($1, $2, $3, $4)
          RETURNING id
        `,
        [newBankId, group.title, group.stimulus, Math.min(...newMemberIds)],
      );
      const newGroupId = insertedGroup.rows[0].id;
      for (let index = 0; index < newMemberIds.length; index += 1) {
        await client.query(
          `
            UPDATE cbt.c_question
            SET group_id = $1, group_order = $2
            WHERE id = $3
          `,
          [newGroupId, index + 1, newMemberIds[index]],
        );
      }
    }

    res.json({
      message: "Bank soal gabungan berhasil dibuat",
      id: newBankId,
      total_questions: questionResult.rows.length,
      total_points: totalPoints,
    });
  }),
);

// 8. GET Questions for Grouping
router.get(
  "/get-questions-for-group",
  authorize("satuan", "teacher"),
  withQuery(async (req, res, pool) => {
    const { id: userId, role, homebase_id } = req.user;
    const { bank_ids = "" } = req.query;

    const bankIds = bank_ids
      .split(",")
      .map((id) => parseInt(id, 10))
      .filter(Boolean);

    if (bankIds.length === 0) {
      return res.json([]);
    }

    let teacherId = userId;

    if (role === "admin") {
      const bankCheck = await pool.query(
        `
          SELECT b.id
          FROM cbt.c_bank b
          JOIN u_teachers t ON b.teacher_id = t.user_id
          WHERE b.id = ANY($1::int[]) AND t.homebase_id = $2
        `,
        [bankIds, homebase_id],
      );

      if (bankCheck.rowCount !== bankIds.length) {
        return res
          .status(403)
          .json({ message: "Bank soal tidak sesuai homebase" });
      }
    }

    if (role === "teacher") {
      const bankCheck = await pool.query(
        `SELECT id FROM cbt.c_bank WHERE id = ANY($1::int[]) AND teacher_id = $2`,
        [bankIds, teacherId],
      );

      if (bankCheck.rowCount !== bankIds.length) {
        return res
          .status(403)
          .json({ message: "Bank soal bukan milik guru" });
      }
    }

    const sql = `
      SELECT 
        q.id,
        q.bank_id,
        q.q_type,
        q.bloom_level,
        q.content,
        q.score_point,
        b.title as bank_title
      FROM cbt.c_question q
      JOIN cbt.c_bank b ON q.bank_id = b.id
      WHERE q.bank_id = ANY($1::int[])
      ORDER BY b.title ASC, q.id ASC
    `;

    const result = await pool.query(sql, [bankIds]);
    res.json(result.rows);
  }),
);

export default router;
