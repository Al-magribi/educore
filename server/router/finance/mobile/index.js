// /api/finance/mobile/* untuk aplikasi Android siswa & orang tua (milik feature/finance).
// Kontrak: mobile/docs/RANCANGAN.md §4.5 tahap 2 (orang tua) dan §4.6 (siswa). Perhitungan memakai fungsi yang
// sama dengan halaman web orang tua; di sini hanya bentuk datanya yang disusun
// ulang. Wajib kompatibel ke belakang: field hanya boleh ditambah.
import { Router } from "express";
import multer from "multer";

import { authorize } from "../../../middleware/authorize.js";
import { withQuery, withTransaction } from "../../../utils/wrapper.js";
import { ensureFinalFinanceTables, getLinkedParentStudents } from "../financeHelpers.js";
import {
  buildSummary,
  getOtherItems,
  getParentPaymentSetup,
  getSppItems,
  proofStorage,
  resolveParentScopedContext,
  submitParentPayment,
} from "../RouterParentTransaction.js";
import { loadStudentSavings } from "../RouterSaving.js";
import {
  ensureContributionFinanceTables,
  getClassStudents,
  getContributionTransactions,
  getStudentContributionAccessContext,
} from "../RouterContribution.js";

const router = Router();

const NO_ACCESS = "Anda tidak memiliki akses ke data siswa ini.";
const NO_CLASS_NOTICE = "Siswa belum terdaftar di kelas pada periode aktif.";
const MAX_PROOF_BYTES = 5 * 1024 * 1024;

const toDateOnly = (value) => {
  if (!value) return null;
  if (value instanceof Date) {
    return value.toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  }
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}$/.test(text)
    ? text
    : new Date(text).toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
};

/** Anak milik orang tua dari student_id, atau null (403). Endpoint web memakai anak pertama; mobile tidak. */
const findOwnChild = async (db, parentUserId, rawStudentId) => {
  const studentId = Number.parseInt(rawStudentId, 10);
  if (!Number.isInteger(studentId) || studentId <= 0) return { invalid: true };
  const children = await getLinkedParentStudents(db, parentUserId);
  const child = children.find((item) => Number(item.student_id) === studentId);
  return child ? { child } : { forbidden: true };
};

/** Siswa yang login sebagai "anak" dengan bentuk yang sama dengan getLinkedParentStudents. */
const findSelf = async (db, user) => {
  const result = await db.query(
    `SELECT s.user_id AS student_id,
            u.full_name AS student_name,
            s.nis,
            c.name AS current_class_name,
            s.homebase_id
       FROM u_students s
       JOIN u_users u ON u.id = s.user_id
       LEFT JOIN a_class c ON c.id = s.current_class_id
      WHERE s.user_id = $1
      LIMIT 1`,
    [user.id],
  );
  const child = result.rows[0];
  if (!child) return { forbidden: true };
  return { child: { ...child, homebase_id: child.homebase_id || user.homebase_id } };
};

const sendChildError = (res, lookup) => {
  if (lookup.invalid) return res.status(400).json({ message: "student_id wajib diisi." });
  return res.status(403).json({ message: NO_ACCESS });
};

const toAppItem = (item) => {
  const isOther = item.item_type === "other";
  const title = isOther ? item.type_name : item.description;
  const subtitle = isOther && item.description && item.description !== item.type_name
    ? item.description
    : null;

  return {
    key: item.key,
    type: item.item_type,
    title,
    subtitle,
    amount_due: item.amount_due,
    paid_amount: item.paid_amount,
    remaining_amount: item.remaining_amount,
    pending_amount: item.pending_amount,
    status: item.status,
    can_pay: Boolean(item.can_pay),
    // SPP dibayar sebesar sisa tagihan; tagihan lain boleh dicicil (sama dengan web).
    allow_partial: isOther,
    has_scholarship: Boolean(item.has_scholarship),
    scholarship_cover: Number(item.scholarship_cover || 0),
    last_paid_at: item.last_paid_at || null,
    pay: {
      item_type: item.item_type,
      bill_month: item.bill_month ?? null,
      charge_id: item.charge_id ?? null,
      component_id: item.component_id ?? null,
    },
    installments: (item.installments || []).map((installment) => ({
      date: toDateOnly(installment.payment_date),
      amount: installment.allocated_amount,
      reference_no: installment.reference_no,
    })),
  };
};

// GET /api/finance/mobile/bills?student_id=
router.get(
  "/bills",
  authorize("parent"),
  withQuery(async (req, res, db) => {
    await ensureFinalFinanceTables(db);
    const lookup = await findOwnChild(db, req.user.id, req.query.student_id);
    if (!lookup.child) return sendChildError(res, lookup);

    const { selectedStudent, selectedPeriode, enrollment } = await resolveParentScopedContext({
      db,
      parentUserId: req.user.id,
      requestedStudentId: Number(lookup.child.student_id),
      requestedPeriodeId: null, // selalu periode aktif
    });

    const scope = {
      db,
      homebaseId: selectedStudent.homebase_id,
      periodeId: selectedPeriode?.id || null,
      studentId: selectedStudent.student_id,
      gradeId: enrollment?.grade_id || selectedStudent.current_grade_id,
    };
    const [sppItems, otherItems, paymentSetup] = await Promise.all([
      enrollment ? getSppItems(scope) : [],
      enrollment ? getOtherItems(scope) : [],
      getParentPaymentSetup(db, selectedStudent.homebase_id),
    ]);
    const summary = buildSummary({ sppItems, otherItems });

    return res.json({
      student: {
        id: Number(selectedStudent.student_id),
        full_name: enrollment?.student_name || selectedStudent.student_name,
        nis: enrollment?.nis || selectedStudent.nis || null,
        class_name: enrollment?.class_name || selectedStudent.current_class_name || null,
      },
      periode_name: selectedPeriode?.name || null,
      payment: {
        mode: paymentSetup.mode,
        bank_accounts: paymentSetup.bank_accounts,
      },
      summary: {
        total_due: summary.total_due,
        total_paid: summary.total_paid,
        total_remaining: summary.total_remaining,
        paid_count: summary.paid_count,
        partial_count: summary.partial_count,
        pending_count: summary.pending_count,
        unpaid_count: summary.unpaid_count,
      },
      items: [...sppItems, ...otherItems].map(toAppItem),
      ...(enrollment ? {} : { notice: NO_CLASS_NOTICE }),
    });
  }),
);

// Bukti transfer dari galeri: hanya gambar, maks. 5 MB.
const uploadProof = multer({
  storage: proofStorage,
  limits: { fileSize: MAX_PROOF_BYTES },
  fileFilter: (_req, file, cb) => {
    if (String(file.mimetype || "").startsWith("image/")) return cb(null, true);
    return cb(Object.assign(new Error("Bukti transfer harus berupa gambar."), { statusCode: 400 }));
  },
}).single("proof_file");

const parseProof = (req, res, next) =>
  uploadProof(req, res, (error) => {
    if (!error) return next();
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Ukuran bukti transfer maksimal 5 MB."
        : error.statusCode
          ? error.message
          : "Bukti transfer gagal diunggah.";
    return res.status(400).json({ message });
  });

// POST /api/finance/mobile/payments
// JSON (midtrans) atau multipart (bank_transfer, file di field proof_file).
router.post(
  "/payments",
  authorize("parent"),
  parseProof,
  withTransaction(async (req, res, client) => {
    const lookup = await findOwnChild(client, req.user.id, req.body?.student_id);
    if (!lookup.child) return sendChildError(res, lookup);

    return submitParentPayment(
      client,
      {
        user: req.user,
        body: { ...req.body, periode_id: undefined }, // selalu periode aktif
        file: req.file,
      },
      (status, payload) => {
        if (status >= 400) {
          return res.status(status).json({ message: payload?.message || "Pembayaran gagal dibuat." });
        }
        const data = payload?.data || {};
        return res.status(status).json({
          message: payload?.message,
          payment_id: data.payment_id,
          method: data.method,
          redirect_url: data.snap_redirect_url || null,
        });
      },
    );
  }),
);

// GET /api/finance/mobile/savings?student_id= (siswa: tanpa student_id, datanya sendiri)
router.get(
  "/savings",
  authorize("student", "parent"),
  withQuery(async (req, res, db) => {
    const lookup =
      req.user.role === "student"
        ? await findSelf(db, req.user)
        : await findOwnChild(db, req.user.id, req.query.student_id);
    if (!lookup.child) return sendChildError(res, lookup);
    const { child } = lookup;

    const student = {
      id: Number(child.student_id),
      full_name: child.student_name,
      nis: child.nis || null,
      class_name: child.current_class_name || null,
    };
    const empty = {
      balance: 0,
      total_deposit: 0,
      total_withdrawal: 0,
      deposit_count: 0,
      withdrawal_count: 0,
    };

    const tableCheck = await db.query(
      `SELECT to_regclass('finance.savings_transactions') IS NOT NULL AS exists`,
    );
    if (!tableCheck.rows[0]?.exists) {
      return res.json({ student, periode_name: null, summary: empty, transactions: [] });
    }

    const savings = await loadStudentSavings(db, {
      homebaseId: child.homebase_id,
      studentId: Number(child.student_id),
    });
    if (savings.error) {
      return res.json({
        student,
        periode_name: null,
        summary: empty,
        transactions: [],
        notice: savings.error,
      });
    }

    return res.json({
      student: { ...student, class_name: savings.student?.class_name || student.class_name },
      periode_name: savings.activePeriode?.name || null,
      summary: {
        balance: savings.summary.balance,
        total_deposit: savings.summary.total_deposit,
        total_withdrawal: savings.summary.total_withdrawal,
        deposit_count: savings.summary.deposit_count,
        withdrawal_count: savings.summary.withdrawal_count,
      },
      transactions: savings.transactions.map((item) => ({
        id: item.transaction_id,
        type: item.transaction_type,
        amount: item.amount,
        date: toDateOnly(item.transaction_date),
        description: item.description || null,
        processed_by: item.processed_by_name || null,
        created_at: item.created_at,
      })),
    });
  }),
);

// GET /api/finance/mobile/class-cash — uang kas kelas siswa (§4.6), setara
// halaman web Keuangan → Laporan Uang Kas siswa.
router.get(
  "/class-cash",
  authorize("student"),
  withQuery(async (req, res, db) => {
    await ensureContributionFinanceTables(db);
    const context = await getStudentContributionAccessContext(db, req.user);
    if (context.error) {
      return res.json({
        class_name: null,
        periode_name: null,
        summary: { balance: 0, total_income: 0, total_expense: 0 },
        contribution: { paid_total: 0, paid_count: 0, last_paid_at: null },
        transactions: [],
        notice: context.error,
      });
    }

    const [students, transactions] = await Promise.all([
      getClassStudents(db, context),
      getContributionTransactions(db, context),
    ]);
    const own = students.find((item) => Number(item.student_id) === Number(context.ownStudentId));
    const total = (type) =>
      transactions
        .filter((item) => item.transaction_type === type)
        .reduce((sum, item) => sum + item.amount, 0);

    return res.json({
      class_name: context.homeroomClass.name,
      periode_name: context.activePeriode.name || null,
      summary: {
        balance: total("income") - total("expense"),
        total_income: total("income"),
        total_expense: total("expense"),
      },
      contribution: {
        paid_total: own?.total_paid || 0,
        paid_count: own?.payment_count || 0,
        last_paid_at: toDateOnly(own?.last_paid_at),
      },
      transactions: transactions.map((item) => ({
        id: item.transaction_id,
        type: item.transaction_type,
        amount: item.amount,
        date: toDateOnly(item.transaction_date),
        description: item.description || null,
        student_name: item.student_name || null,
      })),
    });
  }),
);

export default router;
