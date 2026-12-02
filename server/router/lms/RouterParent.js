import { Router } from "express";
import bcrypt from "bcrypt";
import { withTransaction, withQuery } from "../../utils/wrapper.js";
import { authorize } from "../../middleware/authorize.js";
import { SEMESTER_MONTHS, buildSubjectReports, round2 } from "./academicReport.js";

const router = Router();

const normalizeNisList = (value) => {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return Array.from(
    new Set(
      items
        .map((item) => String(item || "").trim())
        .filter(Boolean),
    ),
  );
};

const ensureParentStudentTable = async (client) => {
  await client.query(`
    CREATE TABLE IF NOT EXISTS u_parent_students (
      id SERIAL PRIMARY KEY,
      parent_user_id integer NOT NULL REFERENCES u_users(id) ON DELETE CASCADE,
      student_id integer NOT NULL REFERENCES u_students(user_id) ON DELETE CASCADE,
      homebase_id integer NOT NULL REFERENCES a_homebase(id) ON DELETE CASCADE,
      created_at timestamp DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT uq_parent_student_pair UNIQUE (parent_user_id, student_id)
    )
  `);

  await client.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_parent_student_pair
    ON u_parent_students(parent_user_id, student_id)
  `);

  // Constraint uq_parent_student_owner (1 siswa = 1 akun) dipasang oleh
  // database/patches/20261125_parent_students.sql; jangan diubah dari sini.

  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_parent_students_parent_homebase
    ON u_parent_students(parent_user_id, homebase_id)
  `);

  await client.query(`
    CREATE INDEX IF NOT EXISTS idx_parent_students_homebase
    ON u_parent_students(homebase_id)
  `);
};

const syncLegacyParentLinks = async (client, homebaseId) => {
  await client.query(
    `INSERT INTO u_parent_students (parent_user_id, student_id, homebase_id)
     SELECT up.user_id, up.student_id, s.homebase_id
     FROM u_parents up
     JOIN u_users pu ON pu.id = up.user_id AND pu.role = 'parent'
     JOIN u_students s ON s.user_id = up.student_id
     WHERE up.student_id IS NOT NULL
       AND up.user_id IS NOT NULL
       AND s.homebase_id = $1
       -- Lewati siswa yang sudah dimiliki akun mana pun (1 siswa = 1 akun).
       AND NOT EXISTS (
         SELECT 1
         FROM u_parent_students existing
         WHERE existing.student_id = up.student_id
       )
     ON CONFLICT DO NOTHING`,
    [homebaseId],
  );
};

const getActivePeriode = async (client, homebaseId) => {
  const result = await client.query(
    `SELECT id, name
     FROM a_periode
     WHERE homebase_id = $1
       AND is_active = true
     ORDER BY id DESC
     LIMIT 1`,
    [homebaseId],
  );

  return result.rows[0] || null;
};

const resolveStudentsByNis = async (client, homebaseId, nisList, activePeriodeId) => {
  if (!nisList.length) return { rows: [], missingNis: [] };

  const studentRes = await client.query(
    `SELECT s.user_id AS student_id, s.nis, u.full_name
     FROM u_students s
     JOIN u_users u ON u.id = s.user_id
     WHERE s.homebase_id = $1
       AND s.current_periode_id = $2
       AND s.nis = ANY($3::text[])`,
    [homebaseId, activePeriodeId, nisList],
  );

  const foundNis = new Set(studentRes.rows.map((row) => String(row.nis).trim()));
  const missingNis = nisList.filter((nis) => !foundNis.has(nis));

  return { rows: studentRes.rows, missingNis };
};

const parseParentId = (value) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
};

const parsePositiveInt = (value) => {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return null;
  }
  return parsed;
};

const parseSemester = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || ![1, 2].includes(parsed)) return null;
  return parsed;
};

const parseMonth = (value) => {
  if (value === undefined || value === null || value === "") return null;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1 || parsed > 12) return null;
  return parsed;
};

const monthFilterSql = (columnRef, paramIndex) => `
  (
    $${paramIndex}::int IS NULL
    OR (
      CASE
        WHEN ${columnRef} ~ '^[0-9]+$' THEN ${columnRef}::int
        ELSE NULL
      END
    ) = $${paramIndex}::int
    OR lower(${columnRef}) = lower(trim(to_char(make_date(2000, $${paramIndex}::int, 1), 'FMMonth')))
  )
`;


const loadFinanceFeatureAvailability = async (client) => {
  const result = await client.query(`
    SELECT
      to_regclass('finance.savings_transactions') IS NOT NULL AS savings_exists,
      to_regclass('finance.class_cash_transactions') IS NOT NULL AS class_cash_exists
  `);

  return result.rows[0] || {
    savings_exists: false,
    class_cash_exists: false,
  };
};

const getTableColumnPresence = async (
  client,
  tableName,
  columnNames = [],
  schemaName = "public",
) => {
  if (!columnNames.length) return {};

  const result = await client.query(
    `SELECT column_name
     FROM information_schema.columns
     WHERE table_schema = $1
       AND table_name = $2
       AND column_name = ANY($3::text[])`,
    [schemaName, tableName, columnNames],
  );

  const existing = new Set(result.rows.map((row) => String(row.column_name)));
  return columnNames.reduce((acc, columnName) => {
    acc[columnName] = existing.has(columnName);
    return acc;
  }, {});
};

router.get(
  "/parent/dashboard",
  authorize("parent"),
  withQuery(async (req, res, pool) => {
    const parentUserId = req.user.id;
    const homebaseId = parsePositiveInt(req.user.homebase_id);

    await ensureParentStudentTable(pool);

    const parentRes = await pool.query(
      `SELECT
         u.id,
         u.full_name,
         u.img_url,
         p.phone,
         p.email
       FROM u_users u
       LEFT JOIN u_parents p ON p.user_id = u.id
       WHERE u.id = $1
         AND u.role = 'parent'
       LIMIT 1`,
      [parentUserId],
    );

    if (parentRes.rowCount === 0) {
      return res.status(404).json({
        status: "error",
        message: "Data orang tua tidak ditemukan.",
      });
    }

    const studentsRes = await pool.query(
      `SELECT
         s.user_id AS student_id,
         su.full_name AS student_name,
         s.nis,
         ce.class_id AS class_id,
         ap.id AS periode_id,
         c.name AS class_name,
         g.name AS grade_name,
         hb.id AS homebase_id,
         hb.name AS homebase_name
       FROM (
         SELECT parent_user_id, student_id
         FROM u_parent_students
         WHERE parent_user_id = $1
         UNION
         SELECT user_id AS parent_user_id, student_id
         FROM u_parents
         WHERE user_id = $1
           AND student_id IS NOT NULL
       ) links
       JOIN u_students s ON s.user_id = links.student_id
       JOIN u_users su ON su.id = s.user_id
       JOIN LATERAL (
         SELECT p.id, p.name
         FROM a_periode p
         WHERE p.homebase_id = s.homebase_id
           AND p.is_active = true
         ORDER BY p.id DESC
         LIMIT 1
       ) ap ON true
       JOIN u_class_enrollments ce
         ON ce.student_id = s.user_id
        AND ce.periode_id = ap.id
       LEFT JOIN a_class c ON c.id = ce.class_id
       LEFT JOIN a_grade g ON g.id = c.grade_id
       LEFT JOIN a_homebase hb ON hb.id = s.homebase_id
       ORDER BY su.full_name ASC`,
      [parentUserId],
    );

    const students = studentsRes.rows;
    const studentIds = Array.from(
      new Set(students.map((item) => Number(item.student_id)).filter(Boolean)),
    );
    const classIds = Array.from(
      new Set(students.map((item) => Number(item.class_id)).filter(Boolean)),
    );

    const activePeriodeHomebaseId =
      homebaseId ||
      (students[0]?.homebase_id && Number.isInteger(Number(students[0].homebase_id))
        ? Number(students[0].homebase_id)
        : null);
    const activePeriode = activePeriodeHomebaseId
      ? await getActivePeriode(pool, activePeriodeHomebaseId)
      : null;

    const financeAvailability = await loadFinanceFeatureAvailability(pool);

    const [savingsRes, classCashRes] = await Promise.all([
      financeAvailability.savings_exists && studentIds.length > 0
        ? pool.query(
            `SELECT
               student_id,
               COUNT(*)::int AS transactions_total,
               MAX(transaction_date) AS last_transaction_date,
               COALESCE(
                 SUM(
                   CASE
                     WHEN lower(transaction_type) = 'deposit' THEN amount
                     WHEN lower(transaction_type) = 'withdrawal' THEN -amount
                     ELSE 0
                   END
                 ),
                 0
               )::numeric AS balance
             FROM finance.savings_transactions
             WHERE student_id = ANY($1::int[])
             GROUP BY student_id`,
            [studentIds],
          )
        : Promise.resolve({ rows: [] }),
      financeAvailability.class_cash_exists && classIds.length > 0
        ? pool.query(
            `SELECT
               class_id,
               COUNT(*)::int AS transactions_total,
               MAX(transaction_date) AS last_transaction_date,
               COALESCE(
                 SUM(
                   CASE
                     WHEN lower(transaction_type) = 'income' THEN amount
                     WHEN lower(transaction_type) = 'expense' THEN -amount
                     ELSE 0
                   END
                 ),
                 0
               )::numeric AS balance
             FROM finance.class_cash_transactions
             WHERE class_id = ANY($1::int[])
             GROUP BY class_id`,
            [classIds],
          )
        : Promise.resolve({ rows: [] }),
    ]);

    const savingsMap = new Map(
      savingsRes.rows.map((row) => [
        Number(row.student_id),
        {
          balance: round2(row.balance),
          transactions_total: Number(row.transactions_total || 0),
          last_transaction_date: row.last_transaction_date || null,
        },
      ]),
    );

    const classCashMap = new Map(
      classCashRes.rows.map((row) => [
        Number(row.class_id),
        {
          balance: round2(row.balance),
          transactions_total: Number(row.transactions_total || 0),
          last_transaction_date: row.last_transaction_date || null,
        },
      ]),
    );

    const attendanceColumns = await getTableColumnPresence(pool, "l_attendance", [
      "periode_id",
      "class_id",
    ], "lms");

    const studentCards = await Promise.all(
      students.map(async (student) => {
        const studentId = Number(student.student_id);
        const classId = Number(student.class_id);
        const periodeId = Number(student.periode_id);
        const attendanceQuery = attendanceColumns.periode_id
          ? {
              sql: `SELECT
                      COUNT(*)::int AS total_sessions,
                      COUNT(*) FILTER (WHERE status IN ('Hadir', 'Telat'))::int AS hadir_sessions
                    FROM lms.l_attendance
                    WHERE student_id = $1
                      AND ($2::int IS NULL OR periode_id = $2)`,
              params: [studentId, Number.isInteger(periodeId) ? periodeId : null],
            }
          : attendanceColumns.class_id
            ? {
                sql: `SELECT
                        COUNT(*)::int AS total_sessions,
                        COUNT(*) FILTER (WHERE status IN ('Hadir', 'Telat'))::int AS hadir_sessions
                      FROM lms.l_attendance
                      WHERE student_id = $1
                        AND ($2::int IS NULL OR class_id = $2)`,
                params: [studentId, Number.isInteger(classId) ? classId : null],
              }
            : {
                sql: `SELECT
                        COUNT(*)::int AS total_sessions,
                        COUNT(*) FILTER (WHERE status IN ('Hadir', 'Telat'))::int AS hadir_sessions
                      FROM lms.l_attendance
                      WHERE student_id = $1`,
                params: [studentId],
              };

        const [lmsRes, attendanceRes] = await Promise.all([
          Number.isInteger(classId)
            ? pool.query(
                `SELECT
                   COUNT(DISTINCT ats.subject_id)::int AS subjects_total,
                   COUNT(DISTINCT ct.id)::int AS materials_total
                 FROM at_subject ats
                 LEFT JOIN lms.l_chapter ch
                   ON ch.subject_id = ats.subject_id
                  AND (
                    ch.class_id = $1
                    OR $1 = ANY(COALESCE(ch.class_ids, ARRAY[]::integer[]))
                  )
                 LEFT JOIN lms.l_content ct ON ct.chapter_id = ch.id
                 WHERE ats.class_id = $1`,
                [classId],
              )
            : Promise.resolve({
                rows: [{ subjects_total: 0, materials_total: 0 }],
              }),
          pool.query(attendanceQuery.sql, attendanceQuery.params),
        ]);

        const lms = lmsRes.rows[0] || {};
        const attendance = attendanceRes.rows[0] || {};
        const savings = savingsMap.get(studentId) || {
          balance: 0,
          transactions_total: 0,
          last_transaction_date: null,
        };
        const classCash = classCashMap.get(classId) || {
          balance: 0,
          transactions_total: 0,
          last_transaction_date: null,
        };

        return {
          student_id: studentId,
          student_name: student.student_name,
          nis: student.nis,
          class_name: student.class_name,
          grade_name: student.grade_name,
          homebase_name: student.homebase_name,
          lms: {
            subjects_total: Number(lms.subjects_total || 0),
            materials_total: Number(lms.materials_total || 0),
            attendance: {
              hadir_sessions: Number(attendance.hadir_sessions || 0),
              total_sessions: Number(attendance.total_sessions || 0),
            },
          },
          finance: {
            savings,
            class_cash: classCash,
          },
        };
      }),
    );

    const recentMaterialsRes =
      classIds.length > 0
        ? await pool.query(
            `SELECT
               ct.id,
               ct.title,
               ct.created_at,
               ch.title AS chapter_title,
               sbj.name AS subject_name
             FROM lms.l_content ct
             JOIN lms.l_chapter ch ON ch.id = ct.chapter_id
             JOIN a_subject sbj ON sbj.id = ch.subject_id
             WHERE
               ch.class_id = ANY($1::int[])
               OR EXISTS (
                 SELECT 1
                 FROM unnest(COALESCE(ch.class_ids, ARRAY[]::int[])) AS cid
                 WHERE cid = ANY($1::int[])
               )
             ORDER BY ct.created_at DESC
             LIMIT 8`,
            [classIds],
          )
        : { rows: [] };

    const summary = studentCards.reduce(
      (acc, item) => {
        acc.students_total += 1;
        acc.lms_subjects_total += item.lms.subjects_total;
        acc.lms_materials_total += item.lms.materials_total;
        acc.lms_attendance_total += item.lms.attendance.total_sessions;
        acc.lms_attendance_hadir += item.lms.attendance.hadir_sessions;
        acc.total_savings_balance += Number(item.finance?.savings?.balance || 0);
        acc.total_class_cash_balance += Number(item.finance?.class_cash?.balance || 0);
        return acc;
      },
      {
        students_total: 0,
        lms_subjects_total: 0,
        lms_materials_total: 0,
        lms_attendance_total: 0,
        lms_attendance_hadir: 0,
        total_savings_balance: 0,
        total_class_cash_balance: 0,
      },
    );

    const attendanceRate =
      summary.lms_attendance_total > 0
        ? Math.round(
            (summary.lms_attendance_hadir / summary.lms_attendance_total) * 100,
          )
        : 0;

    res.json({
      status: "success",
      data: {
        parent: parentRes.rows[0],
        active_periode: activePeriode,
        summary: {
          students_total: summary.students_total,
          lms_subjects_total: summary.lms_subjects_total,
          lms_materials_total: summary.lms_materials_total,
          lms_attendance_rate: attendanceRate,
          total_savings_balance: round2(summary.total_savings_balance),
          total_class_cash_balance: round2(summary.total_class_cash_balance),
        },
        students: studentCards,
        recent_lms: recentMaterialsRes.rows,
      },
    });
  }),
);

router.get(
  "/parent/academic-report",
  authorize("parent"),
  withQuery(async (req, res, pool) => {
    const parentUserId = req.user.id;
    const homebaseId = parsePositiveInt(req.user.homebase_id);
    await ensureParentStudentTable(pool);
    if (homebaseId) {
      await syncLegacyParentLinks(pool, homebaseId);
    }

    const semester = parseSemester(req.query.semester);
    const month = parseMonth(req.query.month);

    if (req.query.semester && semester === null) {
      return res.status(400).json({
        status: "error",
        message: "Semester tidak valid. Gunakan 1 atau 2.",
      });
    }

    if (req.query.month && month === null) {
      return res.status(400).json({
        status: "error",
        message: "Bulan tidak valid. Gunakan 1 sampai 12.",
      });
    }

    const studentsRes = await pool.query(
      `SELECT
         s.user_id AS student_id,
         su.full_name AS student_name,
         s.nis,
         ce.class_id AS class_id,
         ap.id AS periode_id,
         c.name AS class_name
       FROM (
         SELECT parent_user_id, student_id
         FROM u_parent_students
         WHERE parent_user_id = $1
         UNION
         SELECT user_id AS parent_user_id, student_id
         FROM u_parents
         WHERE user_id = $1
           AND student_id IS NOT NULL
       ) links
       JOIN u_students s ON s.user_id = links.student_id
       JOIN u_users su ON su.id = s.user_id
       JOIN LATERAL (
         SELECT p.id
         FROM a_periode p
         WHERE p.homebase_id = s.homebase_id
           AND p.is_active = true
         ORDER BY p.id DESC
         LIMIT 1
       ) ap ON true
       JOIN u_class_enrollments ce
         ON ce.student_id = s.user_id
        AND ce.periode_id = ap.id
       LEFT JOIN a_class c ON c.id = ce.class_id
       ORDER BY su.full_name ASC`,
      [parentUserId],
    );

    if (studentsRes.rowCount === 0) {
      return res.json({
        status: "success",
        data: {
          filters: {
            selected_student_id: null,
            selected_semester: semester || null,
            selected_month: month || null,
          },
          students: [],
          reports: [],
        },
      });
    }

    const ownedStudentIds = studentsRes.rows.map((row) => Number(row.student_id));
    const requestedStudentId = parsePositiveInt(req.query.student_id);
    const selectedStudentId = requestedStudentId || ownedStudentIds[0];

    if (!ownedStudentIds.includes(selectedStudentId)) {
      return res.status(403).json({
        status: "error",
        message: "Akses siswa tidak diizinkan.",
      });
    }

    const selectedStudent = studentsRes.rows.find(
      (item) => Number(item.student_id) === Number(selectedStudentId),
    );
    const classId = parsePositiveInt(selectedStudent?.class_id);
    const periodeId = parsePositiveInt(selectedStudent?.periode_id);

    if (!classId || !periodeId || !semester || !month) {
      return res.json({
        status: "success",
        data: {
          filters: {
            selected_student_id: selectedStudentId,
            selected_semester: semester || null,
            selected_month: month || null,
          },
          students: studentsRes.rows,
          reports: [],
        },
      });
    }

    const activePeriode = await getActivePeriode(pool, req.user.homebase_id);
    const effectivePeriodeId = parsePositiveInt(activePeriode?.id || periodeId);
    const semesterMonths = SEMESTER_MONTHS[semester] || [];

    if (!semesterMonths.includes(month)) {
      return res.status(400).json({
        status: "error",
        message: "Filter semester/bulan tidak valid pada periode aktif ini.",
      });
    }

    const reports = await buildSubjectReports(pool, {
      studentId: selectedStudentId,
      classId,
      periodeId: effectivePeriodeId,
      periodeName: activePeriode?.name || null,
      semester,
      month,
    });

    res.json({
      status: "success",
      data: {
        filters: {
          selected_student_id: selectedStudentId,
          selected_semester: semester || null,
          selected_month: month || null,
        },
        students: studentsRes.rows,
        reports,
      },
    });
  }),
);

router.get(
  "/parents/meta",
  authorize("satuan"),
  withQuery(async (req, res, pool) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(pool);
    await syncLegacyParentLinks(pool, homebaseId);

    const activePeriode = await getActivePeriode(pool, homebaseId);
    let students = [];

    if (activePeriode?.id) {
      const studentsRes = await pool.query(
        `SELECT
           s.user_id AS student_id,
           s.nis,
           u.full_name,
           c.id AS class_id,
           s.current_class_id,
           g.id AS grade_id,
           c.name AS class_name,
           g.name AS grade_name,
           ups.parent_user_id AS owner_parent_id,
           pu.full_name AS owner_parent_name
         FROM u_students s
         JOIN u_users u ON u.id = s.user_id
         LEFT JOIN a_class c ON c.id = s.current_class_id
         LEFT JOIN a_grade g ON g.id = c.grade_id
         LEFT JOIN u_parent_students ups
           ON ups.student_id = s.user_id
          AND ups.homebase_id = $1
         LEFT JOIN u_users pu ON pu.id = ups.parent_user_id
         WHERE s.homebase_id = $1
           AND s.current_periode_id = $2
         ORDER BY u.full_name ASC`,
        [homebaseId, activePeriode.id],
      );
      students = studentsRes.rows;
    }

    res.json({
      status: "success",
      data: {
        active_periode: activePeriode,
        students,
      },
    });
  }),
);

router.get(
  "/parents",
  authorize("satuan"),
  withQuery(async (req, res, pool) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(pool);
    await syncLegacyParentLinks(pool, homebaseId);
    const activePeriode = await getActivePeriode(pool, homebaseId);

    const pageNum = parseInt(req.query.page, 10) || 1;
    const limitNum = parseInt(req.query.limit, 10) || 10;
    const offset = (pageNum - 1) * limitNum;
    const search = String(req.query.search || "").trim();
    const gradeId = parsePositiveInt(req.query.grade_id);
    const classId = parsePositiveInt(req.query.class_id);

    if (!activePeriode?.id) {
      return res.json({
        status: "success",
        data: [],
        totalData: 0,
        totalPages: 0,
        page: pageNum,
        limit: limitNum,
      });
    }

    const whereParts = [];
    const baseParams = [homebaseId, activePeriode.id];

    if (search) {
      baseParams.push(`%${search}%`);
      const searchParamIndex = baseParams.length;
      whereParts.push(`(
          u.full_name ILIKE $${searchParamIndex}
          OR u.username ILIKE $${searchParamIndex}
          OR COALESCE(up.email, '') ILIKE $${searchParamIndex}
          OR EXISTS (
            SELECT 1
            FROM u_parent_students ex_ups
            JOIN u_students ex_s ON ex_s.user_id = ex_ups.student_id
            WHERE ex_ups.parent_user_id = u.id
              AND ex_ups.homebase_id = $1
              AND ex_s.current_periode_id = $2
              AND ex_s.nis ILIKE $${searchParamIndex}
          )
        )`);
    }

    if (gradeId) {
      baseParams.push(gradeId);
      const gradeParamIndex = baseParams.length;
      whereParts.push(`EXISTS (
          SELECT 1
          FROM u_parent_students fg_ups
          JOIN u_students fg_s ON fg_s.user_id = fg_ups.student_id
          LEFT JOIN a_class fg_c ON fg_c.id = fg_s.current_class_id
          WHERE fg_ups.parent_user_id = u.id
            AND fg_ups.homebase_id = $1
            AND fg_s.current_periode_id = $2
            AND fg_c.grade_id = $${gradeParamIndex}
        )`);
    }

    if (classId) {
      baseParams.push(classId);
      const classParamIndex = baseParams.length;
      whereParts.push(`EXISTS (
          SELECT 1
          FROM u_parent_students fc_ups
          JOIN u_students fc_s ON fc_s.user_id = fc_ups.student_id
          WHERE fc_ups.parent_user_id = u.id
            AND fc_ups.homebase_id = $1
            AND fc_s.current_periode_id = $2
            AND fc_s.current_class_id = $${classParamIndex}
        )`);
    }

    const whereFilter = whereParts.length
      ? `AND ${whereParts.join("\n        AND ")}`
      : "";

    const limitParamIndex = baseParams.length + 1;
    const offsetParamIndex = baseParams.length + 2;
    const params = [...baseParams, limitNum, offset];
    const countParams = [...baseParams];

    const dataQuery = `
      SELECT
        u.id,
        u.username,
        u.full_name,
        u.is_active,
        up.phone,
        up.email,
        COALESCE(children.students, '[]'::json) AS students,
        COALESCE(children.student_count, 0) AS student_count
      FROM u_users u
      JOIN u_parents up ON up.user_id = u.id
      LEFT JOIN LATERAL (
        SELECT
          COUNT(*)::int AS student_count,
          json_agg(
            json_build_object(
              'student_id', s.user_id,
              'nis', s.nis,
              'full_name', su.full_name,
              'class_name', c.name
            )
            ORDER BY su.full_name ASC
          ) AS students
        FROM u_parent_students ups
        JOIN u_students s ON s.user_id = ups.student_id
        JOIN u_users su ON su.id = s.user_id
        LEFT JOIN a_class c ON c.id = s.current_class_id
        WHERE ups.parent_user_id = u.id
          AND ups.homebase_id = $1
          AND s.current_periode_id = $2
      ) children ON true
      WHERE u.role = 'parent'
        AND COALESCE(children.student_count, 0) > 0
        ${whereFilter}
      ORDER BY u.full_name ASC
      LIMIT $${limitParamIndex} OFFSET $${offsetParamIndex}
    `;

    const countQuery = `
      SELECT COUNT(*)::int AS total
      FROM u_users u
      JOIN u_parents up ON up.user_id = u.id
      WHERE u.role = 'parent'
        AND EXISTS (
          SELECT 1
          FROM u_parent_students ups
          JOIN u_students s ON s.user_id = ups.student_id
          WHERE ups.parent_user_id = u.id
            AND ups.homebase_id = $1
            AND s.current_periode_id = $2
        )
        ${whereFilter}
    `;

    const [dataRes, countRes] = await Promise.all([
      pool.query(dataQuery, params),
      pool.query(countQuery, countParams),
    ]);

    const totalData = parseInt(countRes.rows[0]?.total || 0, 10);

    res.json({
      status: "success",
      data: dataRes.rows,
      totalData,
      totalPages: Math.ceil(totalData / limitNum),
      page: pageNum,
      limit: limitNum,
      active_periode: activePeriode,
    });
  }),
);

router.delete(
  "/parents",
  authorize("satuan"),
  withTransaction(async (req, res, client) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(client);
    await syncLegacyParentLinks(client, homebaseId);

    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const parentIds = Array.from(
      new Set(
        ids
          .map((value) => Number(value))
          .filter((value) => Number.isInteger(value) && value > 0),
      ),
    );

    if (parentIds.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Daftar ID orang tua tidak valid.",
      });
    }

    const ownedParentsRes = await client.query(
      `SELECT DISTINCT ups.parent_user_id AS id
       FROM u_parent_students ups
       JOIN u_users u ON u.id = ups.parent_user_id
       WHERE ups.homebase_id = $1
         AND u.role = 'parent'
         AND ups.parent_user_id = ANY($2::int[])`,
      [homebaseId, parentIds],
    );

    const deletableIds = ownedParentsRes.rows.map((row) => Number(row.id));
    if (deletableIds.length === 0) {
      return res.status(404).json({
        status: "error",
        message: "Tidak ada data orang tua yang dapat dihapus.",
      });
    }

    const deleteRes = await client.query(
      `DELETE FROM u_users
       WHERE id = ANY($1::int[])
         AND role = 'parent'`,
      [deletableIds],
    );

    res.json({
      status: "success",
      message: `${deleteRes.rowCount || 0} data orang tua berhasil dihapus.`,
      deleted: deleteRes.rowCount || 0,
    });
  }),
);

router.get(
  "/parents/student-links",
  authorize("satuan"),
  withQuery(async (req, res, pool) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(pool);
    await syncLegacyParentLinks(pool, homebaseId);

    const pageNum = parseInt(req.query.page, 10) || 1;
    const limitNum = parseInt(req.query.limit, 10) || 20;
    const offset = (pageNum - 1) * limitNum;
    const search = String(req.query.search || "").trim();

    const whereSearch = search
      ? `AND (
           su.full_name ILIKE $2
           OR COALESCE(s.nis, '') ILIKE $2
           OR COALESCE(pu.full_name, '') ILIKE $2
           OR COALESCE(up.email, '') ILIKE $2
         )`
      : "";

    const params = search
      ? [homebaseId, `%${search}%`, limitNum, offset]
      : [homebaseId, limitNum, offset];
    const countParams = search ? [homebaseId, `%${search}%`] : [homebaseId];

    const activePeriode = await getActivePeriode(pool, homebaseId);

    const dataQuery = `
      SELECT
        s.user_id AS student_id,
        s.nis,
        su.full_name AS student_name,
        g.name AS grade_name,
        c.name AS class_name,
        ups.parent_user_id AS parent_id,
        pu.full_name AS parent_name,
        up.email AS parent_email
      FROM u_students s
      JOIN u_users su ON su.id = s.user_id
      LEFT JOIN a_class c ON c.id = s.current_class_id
      LEFT JOIN a_grade g ON g.id = c.grade_id
      LEFT JOIN u_parent_students ups
        ON ups.student_id = s.user_id
       AND ups.homebase_id = $1
      LEFT JOIN u_users pu ON pu.id = ups.parent_user_id
      LEFT JOIN u_parents up ON up.user_id = ups.parent_user_id
      WHERE s.homebase_id = $1
      ${whereSearch}
      ORDER BY su.full_name ASC
      LIMIT $${search ? 3 : 2} OFFSET $${search ? 4 : 3}
    `;

    const countQuery = `
      SELECT COUNT(*)::int AS total
      FROM u_students s
      JOIN u_users su ON su.id = s.user_id
      LEFT JOIN u_parent_students ups
        ON ups.student_id = s.user_id
       AND ups.homebase_id = $1
      LEFT JOIN u_users pu ON pu.id = ups.parent_user_id
      LEFT JOIN u_parents up ON up.user_id = ups.parent_user_id
      WHERE s.homebase_id = $1
      ${whereSearch}
    `;

    const [dataRes, countRes] = await Promise.all([
      pool.query(dataQuery, params),
      pool.query(countQuery, countParams),
    ]);

    const totalData = parseInt(countRes.rows[0]?.total || 0, 10);

    res.json({
      status: "success",
      data: dataRes.rows,
      totalData,
      totalPages: Math.ceil(totalData / limitNum),
      page: pageNum,
      limit: limitNum,
      active_periode: activePeriode,
    });
  }),
);

router.get(
  "/parents/:id",
  authorize("satuan"),
  withQuery(async (req, res, pool) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(pool);
    await syncLegacyParentLinks(pool, homebaseId);

    const parentId = parseParentId(req.params.id);
    if (!parentId) {
      return res.status(400).json({
        status: "error",
        message: "ID orang tua tidak valid.",
      });
    }

    const parentRes = await pool.query(
      `SELECT
         u.id,
         u.username,
         u.full_name,
         u.is_active,
         up.phone,
         up.email,
         COALESCE(children.students, '[]'::json) AS students
       FROM u_users u
       LEFT JOIN u_parents up ON up.user_id = u.id
       LEFT JOIN LATERAL (
         SELECT
           json_agg(
             json_build_object(
               'student_id', s.user_id,
               'nis', s.nis,
               'full_name', su.full_name,
               'class_name', c.name
             )
             ORDER BY su.full_name ASC
           ) AS students
         FROM u_parent_students ups
         JOIN u_students s ON s.user_id = ups.student_id
         JOIN u_users su ON su.id = s.user_id
         LEFT JOIN a_class c ON c.id = s.current_class_id
         WHERE ups.parent_user_id = u.id
           AND ups.homebase_id = $2
       ) children ON true
       WHERE u.id = $1
         AND u.role = 'parent'
         AND EXISTS (
           SELECT 1
           FROM u_parent_students ups
           WHERE ups.parent_user_id = u.id
             AND ups.homebase_id = $2
         )
       LIMIT 1`,
      [parentId, homebaseId],
    );

    if (parentRes.rowCount === 0) {
      return res.status(404).json({
        status: "error",
        message: "Data orang tua tidak ditemukan.",
      });
    }

    res.json({
      status: "success",
      data: parentRes.rows[0],
    });
  }),
);

router.post(
  "/parents",
  authorize("satuan"),
  withTransaction(async (req, res, client) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(client);
    await syncLegacyParentLinks(client, homebaseId);

    const {
      username,
      password,
      full_name,
      phone,
      email,
      is_active = true,
      nis_list,
    } = req.body;

    const nisList = normalizeNisList(nis_list);

    if (!username || !full_name || !password) {
      return res.status(400).json({
        status: "error",
        message: "username, password, dan full_name wajib diisi.",
      });
    }

    if (nisList.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Minimal 1 NIS siswa wajib dipilih.",
      });
    }

    const activePeriode = await getActivePeriode(client, homebaseId);
    if (!activePeriode?.id) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif tidak ditemukan.",
      });
    }

    const existingUser = await client.query(
      "SELECT id FROM u_users WHERE username = $1",
      [String(username).trim()],
    );
    if (existingUser.rowCount > 0) {
      return res.status(400).json({
        status: "error",
        message: "Username sudah digunakan.",
      });
    }

    const { rows: students, missingNis } = await resolveStudentsByNis(
      client,
      homebaseId,
      nisList,
      activePeriode.id,
    );

    if (missingNis.length > 0) {
      return res.status(400).json({
        status: "error",
        message: `NIS tidak ditemukan pada periode aktif: ${missingNis.join(", ")}`,
      });
    }

    const studentIds = students.map((row) => row.student_id);
    const conflictRes = await client.query(
      `SELECT s.nis, pu.full_name AS parent_name
       FROM u_parent_students ups
       JOIN u_students s ON s.user_id = ups.student_id
       JOIN u_users pu ON pu.id = ups.parent_user_id
       WHERE ups.student_id = ANY($1::int[])
         AND ups.homebase_id = $2`,
      [studentIds, homebaseId],
    );

    if (conflictRes.rowCount > 0) {
      const details = conflictRes.rows
        .map((row) => `${row.nis} (milik ${row.parent_name})`)
        .join(", ");
      return res.status(400).json({
        status: "error",
        message: `Siswa sudah terhubung ke orang tua lain: ${details}`,
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(String(password), salt);

    const userRes = await client.query(
      `INSERT INTO u_users (username, password, full_name, role, is_active)
       VALUES ($1, $2, $3, 'parent', $4)
       RETURNING id`,
      [String(username).trim(), hashedPassword, String(full_name).trim(), !!is_active],
    );
    const parentUserId = userRes.rows[0].id;

    await client.query(
      `INSERT INTO u_parents (user_id, student_id, phone, email)
       VALUES ($1, $2, $3, $4)`,
      [
        parentUserId,
        students[0].student_id,
        phone ? String(phone).trim() : null,
        email ? String(email).trim() : null,
      ],
    );

    for (const student of students) {
      await client.query(
        `INSERT INTO u_parent_students (parent_user_id, student_id, homebase_id)
         VALUES ($1, $2, $3)`,
        [parentUserId, student.student_id, homebaseId],
      );
    }

    res.status(201).json({
      status: "success",
      message: "Orang tua berhasil ditambahkan.",
    });
  }),
);

router.put(
  "/parents/:id",
  authorize("satuan"),
  withTransaction(async (req, res, client) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(client);
    await syncLegacyParentLinks(client, homebaseId);

    const parentId = parseParentId(req.params.id);
    if (!parentId) {
      return res.status(400).json({
        status: "error",
        message: "ID orang tua tidak valid.",
      });
    }
    const {
      username,
      password,
      full_name,
      phone,
      email,
      is_active,
      nis_list,
    } = req.body;

    if (!username || !full_name) {
      return res.status(400).json({
        status: "error",
        message: "username dan full_name wajib diisi.",
      });
    }

    const ownerCheck = await client.query(
      `SELECT 1
       FROM u_users u
       WHERE u.id = $1
         AND u.role = 'parent'
         AND EXISTS (
           SELECT 1
           FROM u_parent_students ups
           WHERE ups.parent_user_id = u.id
             AND ups.homebase_id = $2
         )`,
      [parentId, homebaseId],
    );
    if (ownerCheck.rowCount === 0) {
      return res.status(404).json({
        status: "error",
        message: "Data orang tua tidak ditemukan.",
      });
    }

    const userExists = await client.query(
      "SELECT id FROM u_users WHERE username = $1 AND id <> $2",
      [String(username).trim(), parentId],
    );
    if (userExists.rowCount > 0) {
      return res.status(400).json({
        status: "error",
        message: "Username sudah digunakan.",
      });
    }

    const nisList = normalizeNisList(nis_list);
    if (nisList.length === 0) {
      return res.status(400).json({
        status: "error",
        message: "Minimal 1 NIS siswa wajib dipilih.",
      });
    }

    const activePeriode = await getActivePeriode(client, homebaseId);
    if (!activePeriode?.id) {
      return res.status(400).json({
        status: "error",
        message: "Periode aktif tidak ditemukan.",
      });
    }

    const { rows: students, missingNis } = await resolveStudentsByNis(
      client,
      homebaseId,
      nisList,
      activePeriode.id,
    );

    if (missingNis.length > 0) {
      return res.status(400).json({
        status: "error",
        message: `NIS tidak ditemukan pada periode aktif: ${missingNis.join(", ")}`,
      });
    }

    const studentIds = students.map((row) => row.student_id);
    const conflictRes = await client.query(
      `SELECT s.nis, pu.full_name AS parent_name
       FROM u_parent_students ups
       JOIN u_students s ON s.user_id = ups.student_id
       JOIN u_users pu ON pu.id = ups.parent_user_id
       WHERE ups.student_id = ANY($1::int[])
         AND ups.parent_user_id <> $2
         AND ups.homebase_id = $3`,
      [studentIds, parentId, homebaseId],
    );

    if (conflictRes.rowCount > 0) {
      const details = conflictRes.rows
        .map((row) => `${row.nis} (milik ${row.parent_name})`)
        .join(", ");
      return res.status(400).json({
        status: "error",
        message: `Siswa sudah terhubung ke orang tua lain: ${details}`,
      });
    }

    if (password && String(password).trim() !== "") {
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(String(password), salt);
      await client.query(
        `UPDATE u_users
         SET username = $1, full_name = $2, password = $3, is_active = $4
         WHERE id = $5`,
        [
          String(username).trim(),
          String(full_name).trim(),
          hashedPassword,
          typeof is_active === "boolean" ? is_active : true,
          parentId,
        ],
      );
    } else {
      await client.query(
        `UPDATE u_users
         SET username = $1, full_name = $2, is_active = $3
         WHERE id = $4`,
        [
          String(username).trim(),
          String(full_name).trim(),
          typeof is_active === "boolean" ? is_active : true,
          parentId,
        ],
      );
    }

    await client.query(
      `INSERT INTO u_parents (user_id, student_id, phone, email)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (user_id)
       DO UPDATE SET student_id = EXCLUDED.student_id, phone = EXCLUDED.phone, email = EXCLUDED.email`,
      [
        parentId,
        students[0].student_id,
        phone ? String(phone).trim() : null,
        email ? String(email).trim() : null,
      ],
    );

    await client.query(
      `DELETE FROM u_parent_students
       WHERE parent_user_id = $1 AND homebase_id = $2`,
      [parentId, homebaseId],
    );

    for (const student of students) {
      await client.query(
        `INSERT INTO u_parent_students (parent_user_id, student_id, homebase_id)
         VALUES ($1, $2, $3)`,
        [parentId, student.student_id, homebaseId],
      );
    }

    res.json({
      status: "success",
      message: "Orang tua berhasil diperbarui.",
    });
  }),
);

router.delete(
  "/parents/:id",
  authorize("satuan"),
  withTransaction(async (req, res, client) => {
    const homebaseId = req.user.homebase_id;
    await ensureParentStudentTable(client);
    await syncLegacyParentLinks(client, homebaseId);

    const parentId = parseParentId(req.params.id);
    if (!parentId) {
      return res.status(400).json({
        status: "error",
        message: "ID orang tua tidak valid.",
      });
    }

    const check = await client.query(
      `SELECT 1
       FROM u_users u
       WHERE u.id = $1
         AND u.role = 'parent'
         AND EXISTS (
           SELECT 1
           FROM u_parent_students ups
           WHERE ups.parent_user_id = u.id
             AND ups.homebase_id = $2
         )`,
      [parentId, homebaseId],
    );

    if (check.rowCount === 0) {
      return res.status(404).json({
        status: "error",
        message: "Data orang tua tidak ditemukan.",
      });
    }

    await client.query("DELETE FROM u_users WHERE id = $1", [parentId]);

    res.json({
      status: "success",
      message: "Orang tua berhasil dihapus.",
    });
  }),
);

export default router;
