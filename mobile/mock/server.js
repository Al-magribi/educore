#!/usr/bin/env node
// Mock API server sekolah untuk mengembangkan aplikasi sebelum endpoint asli
// (main + feature/lms) selesai. Meniru kontrak docs/RANCANGAN.md §4 dan pesan
// error server asli (RouterAuth.js, authorize.js). Tanpa dependency: node:http.
//
//   npm run mock                      # port 4000
//   PORT=4100 MOCK_DELAY_MS=1500 npm run mock
//
// Lihat mock/README.md untuk akun contoh dan endpoint simulasi (/__mock/*).

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const os = require("node:os");
const path = require("node:path");

// ---------------------------------------------------------------------------
// Konfigurasi lewat env
// ---------------------------------------------------------------------------
const env = process.env;
const PORT = Number(env.PORT || 4000);
const DELAY_MS = Number(env.MOCK_DELAY_MS ?? 300);
// Fitur mobile per domain, seperti yang diumumkan server/router/<domain>/mobile/features.js.
// Kunci "student:<fitur>" = fitur yang juga dibuka untuk siswa (RANCANGAN.md §4.6).
const DOMAIN_FEATURES = {
  lms: [
    "attendance_push",
    "academic_report",
    "student_points",
    "student:academic_report",
    "student:student_points",
    "student:lms_schedule",
    "student:lms_subjects",
  ],
  cbt: ["student:cbt_exams", "student:cbt_take"],
  finance: [
    "finance_bills",
    "finance_savings",
    "student:finance_savings",
    "student:finance_class_cash",
  ],
  tahfiz: ["tahfiz_report", "student:tahfiz_report"],
  database: ["student_profile", "student_documents"],
};

// MOCK_PRODUCT meniru produk yang di-compose dari release/* (mis. tanpa finance).
const PRODUCT_DOMAINS = {
  "cbt-db-lms-finance-tahfiz": ["cbt", "database", "lms", "finance", "tahfiz"],
  "cbt-db-lms-finance": ["cbt", "database", "lms", "finance"],
  "cbt-db-lms-tahfiz": ["cbt", "database", "lms", "tahfiz"],
};
const DEFAULT_PRODUCT = "cbt-db-lms-finance-tahfiz";
const productDomains = (product) => PRODUCT_DOMAINS[product] ?? PRODUCT_DOMAINS[DEFAULT_PRODUCT];
function productFeatures(product) {
  return productDomains(product).flatMap((domain) => DOMAIN_FEATURES[domain] ?? []);
}

const CONFIG = {
  product: PRODUCT_DOMAINS[env.MOCK_PRODUCT] ? env.MOCK_PRODUCT : DEFAULT_PRODUCT,
  notEducore: env.MOCK_NOT_EDUCORE === "1",
  mobileEnabled: env.MOCK_MOBILE_ENABLED !== "false",
  minAppVersion: env.MOCK_MIN_APP_VERSION || "1.0.0",
  // bank_transfer (default) · midtrans · unavailable
  paymentMode: env.MOCK_PAYMENT_MODE || "bank_transfer",
  features: (env.MOCK_FEATURES ?? productFeatures(env.MOCK_PRODUCT).join(","))
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean),
};

const LOGO_PATH = path.join(__dirname, "..", "assets", "icon.png");

// ---------------------------------------------------------------------------
// Data contoh
// ---------------------------------------------------------------------------
const SCHOOL = { name: "SMA EduCore Demo", logo_url: "/assets/web/logo.png" };

const USERS = [
  {
    id: 101,
    username: "siswa",
    password: "siswa123",
    role: "student",
    full_name: "Ahmad Fauzi",
    gender: "L",
    nis: "2024001",
    class_name: "XI IPA 1",
  },
  {
    id: 102,
    username: "siswa2",
    password: "siswa123",
    role: "student",
    full_name: "Siti Aminah",
    gender: "P",
    nis: "2024002",
    class_name: "X IPS 2",
  },
  {
    id: 103,
    username: "siswa3",
    password: "siswa123",
    role: "student",
    full_name: "Rina Kartika",
    gender: "P",
    nis: "2024003",
    class_name: "XII IPA 2",
  },
  {
    // Sudah lulus: tidak terdaftar di kelas periode aktif, jadi disembunyikan
    // dari akun orang tua (GET /home) dan datanya ditolak (403).
    id: 104,
    username: "alumni",
    password: "siswa123",
    role: "student",
    full_name: "Fajar Ramadhan",
    gender: "L",
    nis: "2021007",
    class_name: null,
    active_periode: false,
  },
  // 1 akun orang tua bisa banyak anak; 1 siswa hanya milik 1 akun (u_parent_students).
  {
    id: 201,
    username: "ortu",
    password: "ortu123",
    role: "parent",
    full_name: "Budi Santoso",
    gender: "L",
    children: [101, 102, 104],
  },
  {
    id: 202,
    username: "ortu1",
    password: "ortu123",
    role: "parent",
    full_name: "Dewi Lestari",
    gender: "P",
    children: [103],
  },
  {
    id: 301,
    username: "guru",
    password: "guru123",
    role: "teacher",
    full_name: "Hendra Wijaya",
    gender: "L",
  },
];

const findUser = (id) => USERS.find((u) => u.id === id);
// Anak yang terdaftar di kelas periode aktif (sama dengan childIdsOf di server).
const activeChildren = (parent) =>
  (parent.children ?? []).filter((id) => findUser(id)?.active_periode !== false);
const parentsOf = (studentId) =>
  USERS.filter((u) => u.role === "parent" && u.children.includes(studentId));

const publicUser = (user) => {
  const { password: _password, children, ...rest } = user;
  const base = { ...rest, img_url: null, is_active: true };
  if (user.role === "parent") {
    // Mirip load-user web: anak utama + jumlah anak.
    const first = findUser(children[0]);
    return {
      ...base,
      student_id: first.id,
      student_name: first.full_name,
      student_nis: first.nis,
      class_name: first.class_name,
    };
  }
  return base;
};

const studentSummary = (s) => ({
  id: s.id,
  full_name: s.full_name,
  nis: s.nis,
  class_name: s.class_name,
  gender: s.gender,
  img_url: null,
});

// ---------------------------------------------------------------------------
// Waktu (Asia/Jakarta = UTC+7, tanpa DST)
// ---------------------------------------------------------------------------
const JKT_MS = 7 * 60 * 60 * 1000;
const pad = (n) => String(n).padStart(2, "0");

const jakartaNow = () => {
  const d = new Date(Date.now() + JKT_MS);
  return {
    date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`,
    month: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`,
    minutes: d.getUTCHours() * 60 + d.getUTCMinutes(),
  };
};

const toIso = (date, minutes, seconds = 0) =>
  `${date}T${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}:${pad(seconds)}+07:00`;

const dayOfWeek = (date) => new Date(`${date}T00:00:00Z`).getUTCDay();

const daysInMonth = (month) => {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
};

const addDays = (date, delta) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

// ---------------------------------------------------------------------------
// Absensi harian (deterministik per siswa + tanggal)
// ---------------------------------------------------------------------------
const seeded = (key) => {
  const hash = crypto.createHash("sha1").update(key).digest();
  return hash.readUInt32BE(0) / 0xffffffff;
};

const CHECKIN_LIMIT = 7 * 60; // 07.00
const CHECKOUT_START = 15 * 60; // 15.00

// Koreksi manual lewat /__mock/scan disimpan di sini dan menimpa data acak.
const overrides = new Map(); // `${studentId}:${date}` -> partial item

function attendanceFor(studentId, date) {
  const now = jakartaNow();
  const base = { date, checkin_at: null, checkout_at: null, late_minutes: 0, note: null };
  const override = overrides.get(`${studentId}:${date}`);

  const dow = dayOfWeek(date);
  if (dow === 0 || dow === 6) return { ...base, status: "libur", note: "Akhir pekan", ...override };

  const r = seeded(`${studentId}:${date}`);
  let item;
  if (r < 0.05) item = { ...base, status: "alpa" };
  else if (r < 0.1) item = { ...base, status: "sakit", note: "Surat dokter" };
  else if (r < 0.15) item = { ...base, status: "izin", note: "Acara keluarga" };
  else {
    const late = r < 0.27;
    const checkin = late
      ? CHECKIN_LIMIT + 5 + Math.floor(seeded(`in:${studentId}:${date}`) * 35)
      : 6 * 60 + 25 + Math.floor(seeded(`in:${studentId}:${date}`) * 34);
    const checkout = CHECKOUT_START + Math.floor(seeded(`out:${studentId}:${date}`) * 30);
    item = {
      ...base,
      status: late ? "terlambat" : "hadir",
      late_minutes: late ? checkin - CHECKIN_LIMIT : 0,
      checkin_at: toIso(date, checkin, Math.floor(r * 59)),
      checkout_at: toIso(date, checkout, Math.floor(r * 47)),
    };
  }

  // Hari ini: belum ada scan sebelum jamnya, dan belum pulang sebelum jam pulang.
  if (date === now.date && !override) {
    if (item.checkin_at) {
      const checkinMin = Number(item.checkin_at.slice(11, 13)) * 60 + Number(item.checkin_at.slice(14, 16));
      const checkoutMin = Number(item.checkout_at.slice(11, 13)) * 60 + Number(item.checkout_at.slice(14, 16));
      if (now.minutes < checkinMin) item = { ...base, status: "belum_absen" };
      else if (now.minutes < checkoutMin) item = { ...item, checkout_at: null };
    } else if (item.status === "alpa") {
      item = { ...base, status: "belum_absen" };
    }
  }

  return { ...item, ...override };
}

function monthAttendance(studentId, month) {
  const today = jakartaNow().date;
  const items = [];
  for (let day = 1; day <= daysInMonth(month); day += 1) {
    const date = `${month}-${pad(day)}`;
    if (date > today) break;
    items.push(attendanceFor(studentId, date));
  }
  items.reverse(); // terbaru dulu
  return items;
}

function summarize(items) {
  const summary = { hadir: 0, terlambat: 0, izin: 0, sakit: 0, alpa: 0, libur: 0, belum_absen: 0 };
  for (const item of items) summary[item.status] = (summary[item.status] ?? 0) + 1;
  summary.school_days = items.filter((i) => i.status !== "libur").length;
  return summary;
}

// ---------------------------------------------------------------------------
// Notifikasi (inbox) & perangkat
// ---------------------------------------------------------------------------
const notifications = []; // { id, user_id, category, ref_key, title, body, data, created_at, read_at }
const devices = new Map(); // expo_push_token -> { user_id, ... }
let nextNotificationId = 1;

const monthNames = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];
const dayNames = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const hhmm = (iso) => `${iso.slice(11, 13)}.${iso.slice(14, 16)}`;
const shortDate = (date) =>
  `${dayNames[dayOfWeek(date)]}, ${Number(date.slice(8, 10))} ${monthNames[Number(date.slice(5, 7)) - 1]}`;

function pushNotification(userId, { category, refKey, title, body, data, createdAt, read }) {
  const exists = notifications.some(
    (n) => n.user_id === userId && n.category === category && n.ref_key === refKey,
  );
  if (exists) return null; // idempoten: UNIQUE (user_id, category, ref_key)
  const id = nextNotificationId;
  nextNotificationId += 1;
  const notification = {
    id,
    user_id: userId,
    category,
    ref_key: refKey,
    title,
    body,
    data: { ...data, notification_id: id },
    created_at: createdAt ?? new Date().toISOString(),
    read_at: read ? createdAt ?? new Date().toISOString() : null,
  };
  notifications.push(notification);
  return notification;
}

// Isi pesan mengikuti RANCANGAN.md §5.2. Akun siswa memakai "Kamu".
function attendanceMessage(recipient, student, event, item) {
  const self = recipient.id === student.id;
  const name = student.full_name.split(" ")[0];
  if (event === "checkout") {
    return {
      title: self ? "Kamu sudah tercatat pulang" : `${name} sudah pulang`,
      body: `Pulang ${hhmm(item.checkout_at)}`,
    };
  }
  if (item.late_minutes > 0) {
    return {
      title: self ? "Kamu tercatat terlambat" : `${name} tiba terlambat`,
      body: `Masuk ${hhmm(item.checkin_at)} · Terlambat ${item.late_minutes} menit`,
    };
  }
  return {
    title: self ? "Kamu sudah tercatat masuk" : `${name} sudah tiba di sekolah`,
    body: `Masuk ${hhmm(item.checkin_at)} · Tepat waktu`,
  };
}

function notifyAttendance(student, event, item, { refKey, read = false } = {}) {
  const recipients = [student, ...parentsOf(student.id)];
  const at = event === "checkout" ? item.checkout_at : item.checkin_at;
  return recipients
    .map((recipient) =>
      pushNotification(recipient.id, {
        category: event === "checkout" ? "attendance_checkout" : "attendance_checkin",
        refKey: `${refKey}:${recipient.id}`,
        ...attendanceMessage(recipient, student, event, item),
        data: { type: "attendance", event, student_id: student.id, date: item.date },
        createdAt: new Date(at).toISOString(),
        read,
      }),
    )
    .filter(Boolean);
}

// Riwayat 7 hari terakhir agar inbox tidak kosong saat pertama dibuka.
function seedNotifications() {
  const today = jakartaNow().date;
  // Siswa yang sudah tidak aktif tidak lagi scan di gerbang.
  const students = USERS.filter((u) => u.role === "student" && u.active_periode !== false);
  const events = [];
  for (let back = 7; back >= 0; back -= 1) {
    const date = addDays(today, -back);
    for (const s of students) {
      const item = attendanceFor(s.id, date);
      if (item.checkin_at) events.push({ s, event: "checkin", item, at: item.checkin_at, back });
      if (item.checkout_at) events.push({ s, event: "checkout", item, at: item.checkout_at, back });
    }
  }
  events.sort((a, b) => a.at.localeCompare(b.at));
  for (const { s, event, item, back } of events) {
    notifyAttendance(s, event, item, { refKey: `seed:${event}:${s.id}:${item.date}`, read: back >= 2 });
  }
}

// ---------------------------------------------------------------------------
// Sesi (Bearer)
// ---------------------------------------------------------------------------
const sessions = new Map(); // token -> { user_id, revoked }

function authorize(req, roles) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  if (!token) return { status: 401, body: { message: "Akses tidak diizinkan (Token tidak ditemukan)" } };
  const session = sessions.get(token);
  if (!session || session.revoked) return { status: 401, body: { message: "Token tidak valid." } };
  const user = findUser(session.user_id);
  if (!user) return { status: 401, body: { message: "User tidak ditemukan" } };
  if (roles && !roles.includes(user.role)) {
    return {
      status: 403,
      body: { message: `Akses dilarang. Membutuhkan hak akses: ${roles.join(", ")}` },
    };
  }
  return { user, token };
}

// ---------------------------------------------------------------------------
// Router
// ---------------------------------------------------------------------------
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const regex = new RegExp(
    `^${pattern.replace(/:(\w+)/g, (_m, key) => {
      keys.push(key);
      return "([^/]+)";
    })}$`,
  );
  routes.push({ method, regex, keys, handler });
};

const MOBILE_ROLES = ["student", "parent"];

route("GET", "/api/mobile/app-info", () => {
  if (CONFIG.notEducore) return { status: 200, body: { app: "wordpress", version: "6.0" } };
  return {
    status: 200,
    body: {
      app: "educore",
      api_version: 1,
      school: SCHOOL,
      domains: productDomains(CONFIG.product),
      mobile: {
        enabled: CONFIG.mobileEnabled,
        min_app_version: CONFIG.minAppVersion,
        features: CONFIG.features,
      },
    },
  };
});

route("POST", "/api/auth/signin", ({ req, body }) => {
  const username = String(body?.username || "").trim();
  const password = String(body?.password || "").trim();
  if (!username || !password) {
    return { status: 400, body: { message: "Username dan password wajib diisi." } };
  }
  const user = USERS.find((u) => u.username === username);
  if (!user) return { status: 401, body: { message: "Username tidak ditemukan." } };
  if (user.password !== password) return { status: 401, body: { message: "Password salah." } };

  const fromApp = req.headers["x-client"] === "educore-mobile";
  // Server asli menolak login aplikasi untuk role selain siswa/orang tua tanpa
  // menerbitkan token (server/router/auth/RouterAuth.js di main).
  if (fromApp && !MOBILE_ROLES.includes(user.role)) {
    return {
      status: 403,
      body: {
        message:
          "Aplikasi ini untuk siswa dan orang tua. Guru dan staf silakan memakai website sekolah.",
      },
    };
  }

  const response = { message: "Login berhasil", user: publicUser(user) };
  // Server asli hanya menambahkan token di body untuk klien mobile (RANCANGAN.md §4.2).
  if (fromApp) {
    const token = `mock.${crypto.randomBytes(24).toString("hex")}`;
    sessions.set(token, { user_id: user.id, revoked: false });
    response.token = token;
  }
  return { status: 200, body: response };
});

route("GET", "/api/auth/load-user", ({ req }) => {
  const auth = authorize(req, ["admin", "student", "teacher", "parent", "tahfiz", "staff"]);
  if (!auth.user) return auth;
  return { status: 200, body: publicUser(auth.user) };
});

route("POST", "/api/auth/logout", ({ req }) => {
  const auth = authorize(req);
  if (auth.token) {
    sessions.get(auth.token).revoked = true;
    for (const device of devices.values()) {
      if (device.session_token === auth.token) device.is_active = false;
    }
  }
  return { status: 200, body: { message: "Berhasil keluar." } };
});

route("POST", "/api/mobile/devices", ({ req, body }) => {
  const auth = authorize(req, MOBILE_ROLES);
  if (!auth.user) return auth;
  const token = String(body?.expo_push_token || "");
  if (!/^Expo(nent)?PushToken\[[^\]\s]+\]$/.test(token)) {
    return { status: 400, body: { message: "Token notifikasi tidak valid." } };
  }
  devices.set(token, {
    user_id: auth.user.id,
    session_token: auth.token,
    platform: body.platform || "android",
    app_version: body.app_version || null,
    device_name: body.device_name || null,
    is_active: true,
    last_seen_at: new Date().toISOString(),
  });
  return { status: 200, body: { message: "Perangkat terdaftar." } };
});

route("DELETE", "/api/mobile/devices/:token", ({ req, params }) => {
  const auth = authorize(req, MOBILE_ROLES);
  if (!auth.user) return auth;
  const device = devices.get(decodeURIComponent(params.token));
  if (device && device.user_id === auth.user.id) device.is_active = false;
  return { status: 200, body: { message: "Perangkat dinonaktifkan." } };
});

route("GET", "/api/mobile/notifications", ({ req, query }) => {
  const auth = authorize(req, MOBILE_ROLES);
  if (!auth.user) return auth;
  const limit = Math.min(Math.max(Number(query.get("limit")) || 20, 1), 50);
  const cursor = Number(query.get("cursor")) || null;
  const mine = notifications
    .filter((n) => n.user_id === auth.user.id)
    .sort((a, b) => b.id - a.id);
  const page = mine.filter((n) => cursor === null || n.id < cursor).slice(0, limit + 1);
  const hasMore = page.length > limit;
  const items = page.slice(0, limit).map(({ user_id: _u, ref_key: _r, ...n }) => n);
  return {
    status: 200,
    body: {
      items,
      next_cursor: hasMore ? items[items.length - 1].id : null,
      unread_count: mine.filter((n) => !n.read_at).length,
    },
  };
});

route("POST", "/api/mobile/notifications/read", ({ req, body }) => {
  const auth = authorize(req, MOBILE_ROLES);
  if (!auth.user) return auth;
  const ids = Array.isArray(body?.ids) ? body.ids.map(Number) : [];
  if (!body?.all && ids.length === 0) {
    return { status: 400, body: { message: "Kirim ids atau all: true." } };
  }
  const now = new Date().toISOString();
  let updated = 0;
  for (const n of notifications) {
    if (n.user_id !== auth.user.id || n.read_at) continue;
    if (body.all || ids.includes(n.id)) {
      n.read_at = now;
      updated += 1;
    }
  }
  const unread = notifications.filter((n) => n.user_id === auth.user.id && !n.read_at).length;
  return { status: 200, body: { updated, unread_count: unread } };
});

route("GET", "/api/lms/mobile/home", ({ req }) => {
  const auth = authorize(req, MOBILE_ROLES);
  if (!auth.user) return auth;
  const now = jakartaNow();
  if (auth.user.role === "student") {
    return {
      status: 200,
      body: {
        role: "student",
        date: now.date,
        student: studentSummary(auth.user),
        today: attendanceFor(auth.user.id, now.date),
        month: now.month,
        month_summary: summarize(monthAttendance(auth.user.id, now.month)),
      },
    };
  }
  return {
    status: 200,
    body: {
      role: "parent",
      date: now.date,
      children: activeChildren(auth.user).map((id) => ({
        student: studentSummary(findUser(id)),
        today: attendanceFor(id, now.date),
      })),
    },
  };
});

route("GET", "/api/lms/mobile/attendance", ({ req, query }) => {
  const auth = authorize(req, MOBILE_ROLES);
  if (!auth.user) return auth;
  const month = query.get("month") || jakartaNow().month;
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    return { status: 400, body: { message: "Format bulan harus YYYY-MM." } };
  }

  let student = auth.user;
  if (auth.user.role === "parent") {
    const requested = Number(query.get("student_id"));
    if (!requested) return { status: 400, body: { message: "student_id wajib diisi." } };
    if (!activeChildren(auth.user).includes(requested)) {
      return { status: 403, body: { message: "Anda tidak memiliki akses ke data siswa ini." } };
    }
    student = findUser(requested);
  }

  const items = monthAttendance(student.id, month);
  return {
    status: 200,
    body: { student: studentSummary(student), month, items, summary: summarize(items) },
  };
});

// ----- Laporan Akademik & Poin (orang tua) ---------------------------------

const MOCK_SUBJECTS = [
  "Matematika",
  "Bahasa Indonesia",
  "Bahasa Inggris",
  "IPA",
  "IPS",
  "Pendidikan Agama Islam",
  "PJOK",
];

/**
 * Siswa yang datanya diminta: orang tua → anak dari ?student_id= (harus miliknya);
 * siswa → dirinya sendiri (student_id diabaikan), hanya bila server mengumumkan
 * "student:<feature>". Tanpa itu siswa ditolak seperti server lama.
 */
function requireChild(auth, query, feature) {
  if (auth.user.role === "student") {
    if (feature && !CONFIG.features.includes(`student:${feature}`)) {
      return { error: { status: 403, body: { message: "Akses dilarang. Membutuhkan hak akses: parent" } } };
    }
    return { student: auth.user };
  }
  const requested = Number(query.get("student_id"));
  if (!requested) return { error: { status: 400, body: { message: "student_id wajib diisi." } } };
  if (!activeChildren(auth.user).includes(requested)) {
    return {
      error: { status: 403, body: { message: "Anda tidak memiliki akses ke data siswa ini." } },
    };
  }
  return { student: findUser(requested) };
}

const round2 = (value) => Math.round(value * 100) / 100;
const averageOf = (values) => {
  const list = values.filter((v) => v !== null);
  return list.length ? round2(list.reduce((a, b) => a + b, 0) / list.length) : null;
};

function mockSubjectReport(studentId, index, month) {
  const key = `${studentId}:${index}:${month}`;
  const name = MOCK_SUBJECTS[index];
  // Sebagian mapel belum diisi guru bulan itu.
  if (seeded(`empty:${key}`) < 0.25) {
    return {
      id: index + 1,
      name,
      code: null,
      attendance: { meetings: 0, percent: null, hadir: 0, sakit: 0, izin: 0, alpa: 0 },
      attitude: { average: null, kinerja: null, kedisiplinan: null, keaktifan: null, percaya_diri: null, note: null },
      formative: { average: null, entries: [] },
      summative: { average: null, entries: [] },
    };
  }
  const score = (salt) => 70 + Math.floor(seeded(`${salt}:${key}`) * 30);
  const meetings = 4;
  const alpa = seeded(`alpa:${key}`) < 0.2 ? 1 : 0;
  const formative = [1, 2].map((n) => ({ chapter: `Bab ${n}`, type: "Tugas", score: score(`f${n}`) }));
  const written = score("sw");
  const skill = score("ss");
  const attitude = {
    kinerja: score("a1"),
    kedisiplinan: score("a2"),
    keaktifan: score("a3"),
    percaya_diri: score("a4"),
  };
  return {
    id: index + 1,
    name,
    code: null,
    attendance: {
      meetings,
      percent: round2(((meetings - alpa) / meetings) * 100),
      hadir: meetings - alpa,
      sakit: 0,
      izin: 0,
      alpa,
    },
    attitude: {
      average: averageOf(Object.values(attitude)),
      ...attitude,
      note: seeded(`note:${key}`) < 0.4 ? "Aktif bertanya di kelas, pertahankan." : null,
    },
    formative: { average: averageOf(formative.map((f) => f.score)), entries: formative },
    summative: {
      average: averageOf([written, skill]),
      entries: [
        { chapter: "Bab 1", type: "Ulangan", written, skill, final: averageOf([written, skill]) },
      ],
    },
  };
}

route("GET", "/api/lms/mobile/academic-report", ({ req, query }) => {
  const auth = authorize(req, ["parent", "student"]);
  if (!auth.user) return auth;

  const now = jakartaNow();
  const raw = query.get("month");
  let month;
  if (raw === null || raw === "") {
    const [, m, d] = now.date.split("-").map(Number);
    month = ((m - (d < 10 ? 2 : 1) - 1 + 12) % 12) + 1;
  } else {
    month = Number.parseInt(raw, 10);
    if (!(month >= 1 && month <= 12)) {
      return { status: 400, body: { message: "Bulan tidak valid. Gunakan 1 sampai 12." } };
    }
  }

  const { student, error } = requireChild(auth, query, "academic_report");
  if (error) return error;

  const thisYear = Number(now.date.slice(0, 4));
  const startYear = Number(now.date.slice(5, 7)) >= 7 ? thisYear : thisYear - 1;
  const months = [
    ...[7, 8, 9, 10, 11, 12].map((m) => ({ month: m, year: startYear, semester: 1 })),
    ...[1, 2, 3, 4, 5, 6].map((m) => ({ month: m, year: startYear + 1, semester: 2 })),
  ];
  const current = months.find((item) => item.month === month);
  const subjects = MOCK_SUBJECTS.map((_, index) => mockSubjectReport(student.id, index, month));
  return {
    status: 200,
    body: {
      student: studentSummary(student),
      month,
      semester: current.semester,
      year: current.year,
      periode_name: `${startYear}/${startYear + 1}`,
      months,
      summary: {
        subjects: subjects.length,
        attendance_percent: averageOf(subjects.map((s) => s.attendance.percent)),
        attitude_average: averageOf(subjects.map((s) => s.attitude.average)),
        formative_average: averageOf(subjects.map((s) => s.formative.average)),
        summative_average: averageOf(subjects.map((s) => s.summative.average)),
      },
      subjects,
    },
  };
});

route("GET", "/api/lms/mobile/points", ({ req, query }) => {
  const auth = authorize(req, ["parent", "student"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query, "student_points");
  if (error) return error;

  const today = jakartaNow().date;
  const entries = [
    { type: "reward", value: 10, title: "Juara 2 lomba pidato", category: "Prestasi lomba" },
    { type: "punishment", value: 5, title: "Terlambat masuk kelas", category: "Kedisiplinan" },
    { type: "reward", value: 5, title: "Membantu kegiatan kebersihan", category: "Kepedulian" },
  ]
    .filter((_, index) => seeded(`point:${student.id}:${index}`) < 0.8)
    .map((entry, index) => ({
      id: student.id * 100 + index,
      ...entry,
      description: null,
      date: addDays(today, -(index * 9 + 3)),
      given_by: "Bu Rahma (Kesiswaan)",
    }));
  const total = (type) =>
    entries.filter((e) => e.type === type).reduce((sum, e) => sum + e.value, 0);
  const count = (type) => entries.filter((e) => e.type === type).length;

  return {
    status: 200,
    body: {
      student: studentSummary(student),
      periode_name: "2026/2027",
      show_balance: true,
      summary: {
        reward_total: total("reward"),
        punishment_total: total("punishment"),
        reward_count: count("reward"),
        punishment_count: count("punishment"),
        balance: total("reward") - total("punishment"),
      },
      entries,
      rules: {
        reward: [
          {
            category: "Prestasi lomba",
            rules: [
              { name: "Juara 1 tingkat kota", value: 20, description: null },
              { name: "Juara 2 lomba pidato", value: 10, description: null },
            ],
          },
        ],
        punishment: [
          {
            category: "Kedisiplinan",
            rules: [
              { name: "Terlambat masuk kelas", value: 5, description: "Lebih dari 15 menit" },
              { name: "Tidak memakai atribut lengkap", value: 3, description: null },
            ],
          },
        ],
      },
    },
  };
});

// ----- Keuangan (orang tua) ------------------------------------------------

const MOCK_BANKS = [
  { id: 1, bank_name: "BSI", account_name: "Yayasan EduCore Demo", account_number: "7123456789", branch: null },
];
const SPP_AMOUNT = 350000;
// Pembayaran yang dibuat lewat aplikasi: `${studentId}:${key}` -> { amount, status }
const mockPayments = new Map();

function mockBillItems(studentId) {
  const now = jakartaNow();
  const thisMonth = Number(now.date.slice(5, 7));
  const academicIndex = (m) => (m >= 7 ? m - 7 : m + 5);
  const months = [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].filter(
    (m) => academicIndex(m) <= academicIndex(thisMonth),
  );
  const make = ({ key, type, title, subtitle, due, paidBefore, pay, cover = 0 }) => {
    const extra = mockPayments.get(`${studentId}:${key}`);
    const confirmed = paidBefore;
    const pending = extra?.status === "pending" ? extra.amount : 0;
    const remaining = Math.max(due - confirmed, 0);
    const status =
      remaining <= 0 ? "paid" : pending > 0 ? "pending" : confirmed > 0 ? "partial" : "unpaid";
    return {
      key,
      type,
      title,
      subtitle,
      amount_due: due,
      paid_amount: confirmed,
      remaining_amount: remaining,
      pending_amount: pending,
      status,
      can_pay: remaining > 0 && pending <= 0,
      allow_partial: type === "other",
      has_scholarship: cover > 0,
      scholarship_cover: cover,
      last_paid_at: confirmed > 0 ? addDays(now.date, -20) : null,
      pay:
        type === "spp"
          ? { item_type: "spp", bill_month: pay, charge_id: null, component_id: null }
          : { item_type: "other", bill_month: null, charge_id: pay, component_id: null },
      installments: [],
    };
  };
  const spp = months.map((m, index) =>
    make({
      key: `spp-${m}`,
      type: "spp",
      title: `SPP ${["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"][m - 1]}`,
      subtitle: null,
      due: studentId === 102 ? SPP_AMOUNT - 100000 : SPP_AMOUNT,
      cover: studentId === 102 ? 100000 : 0,
      // Bulan-bulan awal sudah lunas, dua bulan terakhir belum.
      paidBefore: index < months.length - 2 ? (studentId === 102 ? SPP_AMOUNT - 100000 : SPP_AMOUNT) : 0,
      pay: m,
    }),
  );
  const other = [
    make({ key: "other-11", type: "other", title: "Uang Kegiatan", subtitle: "Study tour semester 1", due: 750000, paidBefore: 250000, pay: 11 }),
    make({ key: "other-12", type: "other", title: "Seragam", subtitle: null, due: 450000, paidBefore: 450000, pay: 12 }),
  ];
  return [...spp, ...other];
}

route("GET", "/api/finance/mobile/bills", ({ req, query }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query);
  if (error) return error;

  const items = mockBillItems(student.id);
  const sum = (field) => items.reduce((total, item) => total + item[field], 0);
  const count = (status) => items.filter((item) => item.status === status).length;
  return {
    status: 200,
    body: {
      student: studentSummary(student),
      periode_name: "2026/2027",
      payment: {
        mode: CONFIG.paymentMode,
        bank_accounts: CONFIG.paymentMode === "bank_transfer" ? MOCK_BANKS : [],
      },
      summary: {
        total_due: sum("amount_due"),
        total_paid: sum("paid_amount"),
        total_remaining: sum("remaining_amount"),
        paid_count: count("paid"),
        partial_count: count("partial"),
        pending_count: count("pending"),
        unpaid_count: count("unpaid"),
      },
      items,
    },
  };
});

route("POST", "/api/finance/mobile/payments", ({ req, body }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const input = body || {};
  const query = new URLSearchParams({ student_id: String(input.student_id ?? "") });
  const { student, error } = requireChild(auth, query);
  if (error) return error;

  if (CONFIG.paymentMode === "unavailable") {
    return { status: 400, body: { message: "Metode pembayaran belum dikonfigurasi untuk satuan siswa ini" } };
  }
  const item = mockBillItems(student.id).find((entry) =>
    input.item_type === "spp"
      ? entry.pay.bill_month === Number(input.bill_month)
      : entry.pay.charge_id === Number(input.charge_id),
  );
  if (!item) return { status: 404, body: { message: "Tagihan tidak ditemukan" } };
  if (!item.can_pay) {
    return {
      status: 400,
      body: { message: "Masih ada pembayaran yang menunggu proses untuk tagihan ini. Selesaikan atau tunggu status sebelumnya terlebih dahulu" },
    };
  }
  const amount = item.allow_partial && input.payment_amount ? Number(input.payment_amount) : item.remaining_amount;
  if (!(amount > 0)) return { status: 400, body: { message: "Nominal pembayaran tidak valid" } };
  if (amount > item.remaining_amount) {
    return { status: 400, body: { message: "Nominal pembayaran melebihi sisa tagihan" } };
  }

  if (CONFIG.paymentMode === "bank_transfer") {
    const proof = input.__files?.proof_file;
    if (!proof || !Number(input.bank_account_id)) {
      return { status: 400, body: { message: "Pilih rekening bank dan unggah bukti transfer terlebih dahulu" } };
    }
    if (!String(proof.type).startsWith("image/")) {
      return { status: 400, body: { message: "Bukti transfer harus berupa foto." } };
    }
  }

  mockPayments.set(`${student.id}:${item.key}`, { amount, status: "pending" });
  const paymentId = mockPayments.size + 1000;
  return {
    status: 201,
    body:
      CONFIG.paymentMode === "midtrans"
        ? {
            message: "Transaksi Midtrans berhasil dibuat",
            payment_id: paymentId,
            method: "midtrans",
            redirect_url: `https://app.sandbox.midtrans.com/snap/v4/redirection/mock-${paymentId}`,
          }
        : {
            message: "Bukti transfer berhasil dikirim dan menunggu verifikasi",
            payment_id: paymentId,
            method: "bank_transfer",
            redirect_url: null,
          },
  };
});

route("GET", "/api/finance/mobile/savings", ({ req, query }) => {
  const auth = authorize(req, ["parent", "student"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query, "finance_savings");
  if (error) return error;

  const today = jakartaNow().date;
  const transactions = [
    { type: "deposit", amount: 50000, description: "Setoran mingguan" },
    { type: "deposit", amount: 75000, description: "Setoran mingguan" },
    { type: "withdrawal", amount: 40000, description: "Beli buku" },
    { type: "deposit", amount: 50000, description: null },
  ].map((tx, index) => ({
    id: student.id * 100 + index,
    ...tx,
    date: addDays(today, -(index * 7 + 2)),
    processed_by: "Bu Sari (Wali kelas)",
    created_at: `${addDays(today, -(index * 7 + 2))}T02:00:00.000Z`,
  }));
  const total = (type) => transactions.filter((t) => t.type === type).reduce((s, t) => s + t.amount, 0);
  return {
    status: 200,
    body: {
      student: studentSummary(student),
      periode_name: "2026/2027",
      summary: {
        balance: total("deposit") - total("withdrawal"),
        total_deposit: total("deposit"),
        total_withdrawal: total("withdrawal"),
        deposit_count: transactions.filter((t) => t.type === "deposit").length,
        withdrawal_count: transactions.filter((t) => t.type === "withdrawal").length,
      },
      transactions,
    },
  };
});

// ----- Laporan Tahfiz (orang tua) -----------------------------------------

route("GET", "/api/tahfiz/mobile/report", ({ req, query }) => {
  const auth = authorize(req, ["parent", "student"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query, "tahfiz_report");
  if (error) return error;

  const today = jakartaNow().date;
  const achieved = student.id === 101 ? 412 : 120;
  const targets = [
    {
      id: 1,
      title: "Target Juz 30",
      target_ayahs: 564,
      achieved_ayahs: achieved,
      percent: Math.round((achieved / 564) * 10000) / 100,
      completed: false,
      items: ["Juz 30"],
      notes: null,
    },
    {
      id: 2,
      title: "Surat pilihan",
      target_ayahs: 30,
      achieved_ayahs: 30,
      percent: 100,
      completed: true,
      items: ["67. Al-Mulk (1-30)"],
      notes: "Murajaah tiap Jumat",
    },
  ];
  const records = [
    { activity: "Ziyadah", range: "79. An-Nazi'at ayat 1-15", fluency: "A", tajweed: "B" },
    { activity: "Murajaah", range: "78. An-Naba ayat 1-40", fluency: "B", tajweed: "B" },
    { activity: "Ziyadah", range: "78. An-Naba:31 s.d. 79. An-Nazi'at:5", fluency: "A", tajweed: "A" },
  ].map((record, index) => ({
    id: student.id * 100 + index,
    date: addDays(today, -(index * 2 + 1)),
    ...record,
    note: index === 0 ? "Lancar, perhatikan mad." : null,
    recorded_by: "Ust. Hasan",
  }));
  const targetAyahs = targets.reduce((sum, t) => sum + t.target_ayahs, 0);
  const achievedAyahs = targets.reduce((sum, t) => sum + t.achieved_ayahs, 0);
  return {
    status: 200,
    body: {
      periode_name: "2026/2027",
      summary: {
        target_ayahs: targetAyahs,
        achieved_ayahs: achievedAyahs,
        completion_percent: Math.round((targets.reduce((s2, t) => s2 + t.percent, 0) / targets.length) * 100) / 100,
        active_plans: targets.length,
        completed_plans: targets.filter((t) => t.completed).length,
        total_records: 24,
        ziyadah_records: 15,
        last_record_date: records[0].date,
      },
      targets,
      records,
    },
  };
});

// ----- Menu siswa: LMS, CBT, uang kas (RANCANGAN.md §4.6) ----------------

/** Siswa yang login, bila server mengumumkan "student:<feature>". */
function requireStudentFeature(req, feature) {
  const auth = authorize(req, ["student"]);
  if (!auth.user) return { error: auth };
  if (!CONFIG.features.includes(`student:${feature}`)) {
    return { error: { status: 404, body: { message: "Endpoint tidak ditemukan." } } };
  }
  return { student: auth.user };
}

const TEACHERS = ["Pak Budi", "Bu Rahma", "Mr. Andi", "Bu Lina", "Pak Joko", "Ust. Hasan", "Pak Rudi"];
const SUBJECT_CODES = ["MTK", "BIN", "BIG", "IPA", "IPS", "PAI", "PJOK"];
const subjectAt = (index) => ({
  id: index + 1,
  name: MOCK_SUBJECTS[index],
  code: SUBJECT_CODES[index] ?? null,
  teacher_name: TEACHERS[index] ?? null,
});

const SLOTS = [
  ["07:00", "07:45"],
  ["07:45", "08:30"],
  ["08:30", "09:15"],
  ["09:30", "10:15"],
  ["10:15", "11:00"],
  ["11:00", "11:45"],
];
const DAY_NAMES = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

route("GET", "/api/lms/mobile/schedule", ({ req }) => {
  const { student, error } = requireStudentFeature(req, "lms_schedule");
  if (error) return error;
  const today = dayOfWeek(jakartaNow().date); // 0 = Minggu
  const days = [1, 2, 3, 4, 5].map((day) => ({
    day,
    day_name: DAY_NAMES[day],
    entries: SLOTS.slice(0, day === 5 ? 4 : 6).map(([start, end], slot) => {
      const subject = subjectAt((day * 2 + slot) % MOCK_SUBJECTS.length);
      return {
        id: day * 10 + slot,
        start_time: `${start}:00`,
        end_time: `${end}:00`,
        subject_id: subject.id,
        subject_name: subject.name,
        teacher_name: subject.teacher_name,
      };
    }),
  }));
  return {
    status: 200,
    body: {
      class_name: student.class_name,
      periode_name: "2026/2027",
      today: today === 0 ? 7 : today,
      days,
    },
  };
});

// Mapel ke-4 (IPA) sengaja tanpa materi untuk menguji tampilan kosong.
const contentCount = (index) => (index === 3 ? 0 : 2 + (index % 3));

route("GET", "/api/lms/mobile/subjects", ({ req }) => {
  const { student, error } = requireStudentFeature(req, "lms_subjects");
  if (error) return error;
  return {
    status: 200,
    body: {
      class_name: student.class_name,
      periode_name: "2026/2027",
      subjects: MOCK_SUBJECTS.map((_, index) => ({
        ...subjectAt(index),
        chapter_count: index === 3 ? 0 : 2,
        content_count: contentCount(index),
      })),
    },
  };
});

route("GET", "/api/lms/mobile/subjects/:id", ({ req, params }) => {
  const { error } = requireStudentFeature(req, "lms_subjects");
  if (error) return error;
  const index = Number(params.id) - 1;
  if (!MOCK_SUBJECTS[index]) {
    return { status: 404, body: { message: "Mata pelajaran tidak ditemukan di kelasmu." } };
  }
  const subject = subjectAt(index);
  const total = contentCount(index);
  const contentsOf = (chapter, count) =>
    Array.from({ length: count }, (_, i) => ({
      id: subject.id * 100 + chapter * 10 + i,
      title: `Materi ${chapter + 1}.${i + 1}`,
      body:
        i === 0
          ? `<p>Pada materi ini kita membahas <b>${subject.name}</b> secara bertahap.</p>` +
            "<ul><li>Baca ringkasan</li><li>Tonton video</li><li>Kerjakan latihan</li></ul>" +
            "<p>Catatan&nbsp;guru: kerjakan latihan di buku tulis lalu kumpulkan hari Senin. " +
            "Bila ada yang belum jelas, tanyakan di kelas atau lewat wali kelas.</p>"
          : "<p>Latihan soal singkat.</p>",
      video_urls: i === 0 ? ["https://www.youtube.com/watch?v=aqz-KE-bpKQ"] : [],
      attachments: i === 0 ? [{ name: `Ringkasan ${subject.name}.png`, url: SCHOOL.logo_url }] : [],
    }));
  const chapters =
    total === 0
      ? []
      : [
          {
            id: subject.id * 10,
            title: `Pengenalan ${subject.name}`,
            description: "<p>Tujuan: memahami konsep dasar.</p>",
            contents: contentsOf(0, Math.ceil(total / 2)),
          },
          {
            id: subject.id * 10 + 1,
            title: "Latihan dan pendalaman",
            description: null,
            contents: contentsOf(1, Math.floor(total / 2)),
          },
        ];
  return { status: 200, body: { subject, chapters } };
});

// ----- Mengerjakan ujian di aplikasi (RANCANGAN.md §4.7) -----------------
// Token semua ujian: MOCK_EXAM_TOKEN (bawaan ABC123). Masa tenggang 10 detik,
// toleransi 3 pelanggaran, seperti pengaturan ujian di server.
const EXAM_TOKEN = (process.env.MOCK_EXAM_TOKEN || "ABC123").toUpperCase();
const EXAM_GRACE_SECONDS = 10;
const EXAM_TOLERANCE = 3;
/** examId → { status: "mengerjakan"|"selesai"|"pelanggaran", violations, awayAt, awayCounted } */
const examSessions = new Map();
const ATTEMPT_TO_STATUS = { in_progress: "mengerjakan", submitted: "selesai", blocked: "pelanggaran" };

const examSessionOf = (examId, seedAttempt) => {
  if (!examSessions.has(examId) && ATTEMPT_TO_STATUS[seedAttempt]) {
    examSessions.set(examId, {
      status: ATTEMPT_TO_STATUS[seedAttempt],
      violations: seedAttempt === "blocked" ? EXAM_TOLERANCE : 0,
      awayAt: null,
      awayCounted: false,
    });
  }
  return examSessions.get(examId) ?? null;
};
const attemptOf = (session) =>
  ({ mengerjakan: "in_progress", selesai: "submitted", pelanggaran: "blocked" })[session?.status] ??
  "not_started";
const violationState = (session, recorded) => ({
  status: session.status,
  violation_count: session.violations,
  violation_baseline: 0,
  strike_count: session.violations,
  violation_tolerance: EXAM_TOLERANCE,
  violation_duration_seconds: EXAM_GRACE_SECONDS,
  recorded,
  kicked: session.status === "pelanggaran",
});

route("POST", "/api/cbt/mobile/exams/:id/enter", ({ req, body, params }) => {
  const { error } = requireStudentFeature(req, "cbt_take");
  if (error) return error;
  const session = examSessions.get(Number(params.id));
  if (String(body?.token || "").trim().toUpperCase() !== EXAM_TOKEN) {
    return { status: 403, body: { message: "Token ujian tidak valid" } };
  }
  if (session?.status === "pelanggaran") {
    return {
      status: 403,
      body: { status: "pelanggaran", message: "Status ujian Anda pelanggaran. Hubungi pengawas untuk izin ulang." },
    };
  }
  if (session?.status === "selesai") {
    return { status: 403, body: { status: "selesai", message: "Ujian sudah selesai dikerjakan." } };
  }
  if (session?.status === "mengerjakan") {
    return {
      status: 403,
      body: { status: "mengerjakan", message: "Anda masih dalam sesi ujian. Lanjutkan ujian yang berjalan." },
    };
  }
  examSessions.set(Number(params.id), { status: "mengerjakan", violations: 0, awayAt: null, awayCounted: false });
  return { status: 200, body: { message: "Berhasil masuk ujian", log_id: 1 } };
});

route("POST", "/api/cbt/mobile/exams/:id/violation", ({ req, body, params }) => {
  const { error } = requireStudentFeature(req, "cbt_take");
  if (error) return error;
  const action = String(body?.action || "");
  if (!["leave", "return", "expire"].includes(action)) {
    return { status: 400, body: { message: "Aksi pelanggaran tidak valid" } };
  }
  const session = examSessions.get(Number(params.id));
  if (!session) {
    return {
      status: 403,
      body: { status: "belum_masuk", message: "Anda belum masuk ujian. Silakan masukkan token." },
    };
  }
  if (session.status === "selesai") {
    return { status: 403, body: { status: "selesai", message: "Ujian sudah selesai dikerjakan." } };
  }
  if (session.status === "pelanggaran") {
    return {
      status: 200,
      body: { message: "Status pelanggaran sudah tercatat.", ...violationState(session, false) },
    };
  }
  if (action === "leave") {
    session.awayAt ??= Date.now();
    return {
      status: 200,
      body: { message: "Status kehadiran ujian diperbarui.", ...violationState(session, false) },
    };
  }
  // Sama dengan recordAwayViolationIfDue: dihitung dari waktu server.
  let incremented = false;
  if (
    session.awayAt &&
    !session.awayCounted &&
    Date.now() - session.awayAt >= EXAM_GRACE_SECONDS * 1000
  ) {
    session.violations += 1;
    session.awayCounted = true;
    incremented = true;
    if (session.violations >= EXAM_TOLERANCE) session.status = "pelanggaran";
  }
  const recorded = incremented || session.awayCounted;
  if (action === "return") {
    session.awayAt = null;
    session.awayCounted = false;
  }
  return {
    status: 200,
    body: {
      message: recorded ? "Pelanggaran ujian tercatat." : "Status kehadiran ujian diperbarui.",
      ...violationState(session, recorded),
    },
  };
});

// Hanya untuk halaman ujian tiruan di bawah (server asli: POST /api/cbt/student-exams/:id/finish).
route("POST", "/__mock/exams/:id/finish", ({ params }) => {
  const session = examSessions.get(Number(params.id));
  if (session) session.status = "selesai";
  return { status: 200, body: { message: "Ujian selesai" } };
});

// Tiket sesi web (server/router/mobile/webSession.js, main). Mock tidak memakai
// cookie: halaman ujian tiruan langsung dibuka.
const webSessionCodes = new Set();
route("POST", "/api/mobile/web-session", ({ req }) => {
  const auth = authorize(req, MOBILE_ROLES);
  if (!auth.user) return auth;
  const code = `mock-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  webSessionCodes.add(code);
  return { status: 200, body: { code, expires_in: 60 } };
});

route("GET", "/api/mobile/web-session/:code", ({ params, query }) => {
  if (!webSessionCodes.delete(params.code)) {
    return { status: 401, text: "Tautan sudah dipakai. Buka ulang dari aplikasi." };
  }
  const next = query.get("next") || "/";
  const safe = next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/api/") ? next : "/";
  return { redirect: safe };
});

// Halaman ujian web tiruan: jembatan sama dengan
// client/src/module/cbt/student/appBridge.js (window.__educoreExam).
route("GET", "/computer-based-test/start", ({ query }) => ({
  status: 200,
  html: mockExamPage(Number(query.get("exam_id")), query.get("exam_name") || "Ujian"),
}));

function mockExamPage(examId, examName) {
  const name = String(examName).replaceAll("-", " ").replace(/[<>&"]/g, "");
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<style>body{font-family:sans-serif;margin:0;padding:16px;background:#fafafa;color:#141414}
.card{background:#fff;border-radius:12px;padding:16px;margin-bottom:16px}
button{height:40px;border:0;border-radius:6px;background:#3730AA;color:#fff;font-weight:600;padding:0 16px}
#away{display:none;position:fixed;inset:0;background:rgba(22,17,94,.9);color:#fff;align-items:center;justify-content:center;flex-direction:column;font-size:18px}
#away b{font-size:48px}</style></head><body>
<div class="card"><h3>${name}</h3><div>Pelanggaran: <span id="strike">0</span>/${EXAM_TOLERANCE}</div></div>
<div class="card"><p>1. Soal contoh dari mock server.</p>
<label><input type="radio" name="q1"> A. Pilihan pertama</label><br>
<label><input type="radio" name="q1"> B. Pilihan kedua</label></div>
<button id="finish">Selesai</button>
<div id="away"><div>Kembali ke ujian dalam</div><b id="count">${EXAM_GRACE_SECONDS}</b><div id="note"></div></div>
<script>
var post = function (m) { window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(m)); };
var away = document.getElementById("away"), count = document.getElementById("count"), note = document.getElementById("note");
var timer = null, left = 0;
window.__educoreExam = { receive: function (m) {
  if (m.type === "leave") {
    left = ${EXAM_GRACE_SECONDS}; count.textContent = left; note.textContent = ""; away.style.display = "flex";
    clearInterval(timer); timer = setInterval(function () { left = Math.max(0, left - 1); count.textContent = left; }, 1000);
  }
  if (m.type === "return") {
    clearInterval(timer); var p = m.payload || {};
    document.getElementById("strike").textContent = p.strike_count || 0;
    note.textContent = p.recorded ? "Pelanggaran tercatat" : "Aman, belum lewat batas";
    setTimeout(function () { away.style.display = "none"; }, 1200);
    if (p.kicked) post({ type: "exam:kicked" });
  }
} };
document.getElementById("finish").onclick = function () {
  fetch("/__mock/exams/${examId}/finish", { method: "POST" }).then(function () { post({ type: "exam:finished" }); });
};
post({ type: "exam:ready" });
</script></body></html>`;
}

route("GET", "/api/cbt/mobile/exams", ({ req }) => {
  const { student, error } = requireStudentFeature(req, "cbt_exams");
  if (error) return error;
  // Sama dengan server (server/router/cbt/mobile, main): ujian dibuka-tutup lewat
  // is_active tanpa jadwal, nilai tidak ditampilkan ke siswa (score null).
  const exams = [
    { name: "Penilaian Harian Bab 2", subject: 0, active: true, attempt: "not_started", duration: 60 },
    { name: "Kuis Kosakata", subject: 2, active: true, attempt: "in_progress", duration: 30 },
    { name: "Kuis Ekosistem", subject: 3, active: true, attempt: "submitted", duration: 45 },
    { name: "Ulangan Harian Bab 1", subject: 1, active: true, attempt: "blocked", duration: 60 },
    { name: "Penilaian Tengah Semester", subject: 0, active: false, attempt: "submitted", duration: 90 },
    { name: "Kuis Fiqih", subject: 5, active: false, attempt: "submitted", duration: 30 },
  ].map((exam, index) => {
    const subject = subjectAt(exam.subject);
    const id = student.id * 100 + index;
    const session = examSessionOf(id, exam.attempt);
    return {
      id,
      name: exam.name,
      subject_name: subject.name,
      teacher_name: subject.teacher_name,
      bank_type: exam.name.startsWith("Kuis") ? "Kuis" : "Ujian",
      duration_minutes: exam.duration,
      start_at: null,
      end_at: null,
      status: exam.active ? "active" : "finished",
      attempt_status: attemptOf(session),
      attempt_started_at: exam.attempt === "not_started" ? null : `${addDays(jakartaNow().date, -index)}T07:30:00+07:00`,
      score: null,
    };
  });
  return {
    status: 200,
    body: { web_path: "/siswa/jadwal-ujian", exam_web_path: "/computer-based-test/start", exams },
  };
});

route("GET", "/api/finance/mobile/class-cash", ({ req }) => {
  const { student, error } = requireStudentFeature(req, "finance_class_cash");
  if (error) return error;
  const today = jakartaNow().date;
  const transactions = [
    { type: "income", amount: 5000, description: "Iuran mingguan", student_name: student.full_name },
    { type: "income", amount: 5000, description: "Iuran mingguan", student_name: "Bayu Saputra" },
    { type: "expense", amount: 25000, description: "Beli spidol dan penghapus", student_name: null },
    { type: "income", amount: 5000, description: "Iuran mingguan", student_name: student.full_name },
    { type: "income", amount: 30000, description: "Iuran satu bulan", student_name: "Nadia Putri" },
  ].map((tx, index) => ({ id: student.id * 100 + index, ...tx, date: addDays(today, -(index * 4 + 1)) }));
  const total = (type) => transactions.filter((t) => t.type === type).reduce((sum, t) => sum + t.amount, 0);
  const mine = transactions.filter((t) => t.type === "income" && t.student_name === student.full_name);
  return {
    status: 200,
    body: {
      class_name: student.class_name,
      periode_name: "2026/2027",
      summary: {
        balance: total("income") - total("expense"),
        total_income: total("income"),
        total_expense: total("expense"),
      },
      contribution: {
        paid_total: mine.reduce((sum, t) => sum + t.amount, 0),
        paid_count: mine.length,
        last_paid_at: mine[0]?.date ?? null,
      },
      transactions,
    },
  };
});

// ----- Data Siswa (orang tua) ---------------------------------------------

const PROFILE_KEYS = [
  "full_name", "gender", "nis", "nisn", "birth_place", "birth_date", "height", "weight",
  "head_circumference", "order_number", "siblings_count", "postal_code", "address",
  "father_name", "father_nik", "father_birth_place", "father_birth_date", "father_phone",
  "mother_name", "mother_nik", "mother_birth_place", "mother_birth_date", "mother_phone",
];
const profiles = new Map(); // studentId -> { profile, siblings }

function mockProfile(student) {
  if (!profiles.has(student.id)) {
    const empty = Object.fromEntries(PROFILE_KEYS.map((key) => [key, null]));
    profiles.set(student.id, {
      profile: {
        ...empty,
        full_name: student.full_name,
        gender: student.gender,
        nis: student.nis,
        birth_place: "Medan",
        birth_date: "2011-04-12",
        father_name: "Budi Santoso",
        mother_name: student.id === 101 ? null : "Rahmawati",
      },
      siblings: student.id === 101 ? [] : [{ name: "Fajar", gender: "L", birth_date: "2014-02-01" }],
    });
  }
  const data = profiles.get(student.id);
  const p = data.profile;
  const required = [p.nis, p.full_name, p.gender, p.birth_place, p.birth_date, p.father_name, p.mother_name];
  const filled = required.filter(Boolean).length + (data.siblings.length > 0 ? 1 : 0);
  const percent = Math.round((filled / (required.length + 1)) * 100);
  return {
    student: studentSummary(student),
    school: {
      education_unit: SCHOOL.name,
      academic_year: "2026/2027",
      class_name: student.class_name,
      grade_name: null,
    },
    completion: { percent, complete: percent === 100 },
    profile: { ...p },
    siblings: data.siblings.map((item) => ({ ...item })),
  };
}

route("GET", "/api/database/mobile/student", ({ req, query }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query);
  if (error) return error;
  return { status: 200, body: mockProfile(student) };
});

route("PUT", "/api/database/mobile/student", ({ req, query, body }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query);
  if (error) return error;

  const data = profiles.get(student.id) ?? (mockProfile(student), profiles.get(student.id));
  const changes = body?.profile && typeof body.profile === "object" ? body.profile : {};
  const next = { ...data.profile };
  for (const key of PROFILE_KEYS) {
    if (Object.prototype.hasOwnProperty.call(changes, key)) {
      next[key] = changes[key] === "" ? null : changes[key];
    }
  }
  if (!next.full_name) next.full_name = data.profile.full_name;
  for (const key of ["father_nik", "mother_nik"]) {
    if (next[key] && !/^\d{16}$/.test(next[key])) {
      return { status: 400, body: { message: "NIK harus 16 digit angka." } };
    }
  }
  const siblings = Array.isArray(body?.siblings) ? body.siblings : data.siblings;
  if (siblings.some((item) => !String(item?.name ?? "").trim())) {
    return { status: 400, body: { message: "Nama saudara wajib diisi." } };
  }
  profiles.set(student.id, { profile: next, siblings });
  return { status: 200, body: { message: "Data siswa berhasil diperbarui.", ...mockProfile(student) } };
});

// ----- Berkas siswa (GET/POST/DELETE /api/database/mobile/documents) ------

const DOCUMENT_TYPES = [
  { type: "ijazah", label: "Ijazah" },
  { type: "akta_kelahiran", label: "Akta Kelahiran" },
  { type: "kartu_keluarga", label: "Kartu Keluarga" },
];
const DOCUMENT_MAX_BYTES = 5 * 1024 * 1024;
const DOCUMENT_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];
let nextDocumentId = 900;
// student_id → Map(document_type → { id, ..., data })
const studentDocuments = new Map();

const documentsOf = (studentId) => {
  if (!studentDocuments.has(studentId)) {
    const docs = new Map();
    // Contoh: anak kedua sudah punya Kartu Keluarga (gambar ikon aplikasi).
    if (studentId === 102) {
      const data = fs.readFileSync(LOGO_PATH);
      docs.set("kartu_keluarga", {
        id: nextDocumentId++,
        file_name: "Kartu_Keluarga_Siti_Aminah.png",
        original_file_name: "kk-keluarga.png",
        mime_type: "image/png",
        file_size: data.length,
        uploader_name: "Bapak Wali",
        updated_at: new Date(Date.now() - 3 * 86400000).toISOString(),
        data,
      });
    }
    studentDocuments.set(studentId, docs);
  }
  return studentDocuments.get(studentId);
};

const toAppDocument = ({ data: _data, ...doc }) => doc;

route("GET", "/api/database/mobile/documents", ({ req, query }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query);
  if (error) return error;
  const docs = documentsOf(student.id);
  return {
    status: 200,
    body: {
      types: DOCUMENT_TYPES.map(({ type, label }) => ({
        type,
        label,
        document: docs.has(type) ? toAppDocument(docs.get(type)) : null,
      })),
      max_size_bytes: DOCUMENT_MAX_BYTES,
      extensions: DOCUMENT_EXTENSIONS,
    },
  };
});

route("POST", "/api/database/mobile/documents", ({ req, query, body }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query);
  if (error) return error;
  const file = body?.__files?.file;
  if (!file) return { status: 400, body: { message: "File berkas wajib diunggah." } };
  const ext = (/\.([a-z0-9]+)$/i.exec(file.filename)?.[1] || "").toLowerCase();
  if (!DOCUMENT_EXTENSIONS.includes(ext)) {
    return { status: 400, body: { message: "Format file tidak didukung. Gunakan PDF, JPG, JPEG, atau PNG." } };
  }
  if (file.size > DOCUMENT_MAX_BYTES) {
    return { status: 400, body: { message: "Ukuran file melebihi 5 MB. Gunakan file yang lebih kecil." } };
  }
  const kind = DOCUMENT_TYPES.find((item) => item.type === body.document_type);
  if (!kind) {
    return { status: 400, body: { message: "Jenis berkas tidak valid. Pilih Ijazah, Akta Kelahiran, atau Kartu Keluarga." } };
  }
  const docs = documentsOf(student.id);
  const replaced = docs.has(kind.type);
  const doc = {
    id: replaced ? docs.get(kind.type).id : nextDocumentId++,
    file_name: `${kind.label.replace(/\s+/g, "_")}_${student.full_name.replace(/\s+/g, "_")}.${ext}`,
    original_file_name: file.filename,
    mime_type: file.type,
    file_size: file.size,
    uploader_name: auth.user.full_name,
    updated_at: new Date().toISOString(),
    data: file.data,
  };
  docs.set(kind.type, doc);
  return {
    status: replaced ? 200 : 201,
    body: { message: `Berkas ${kind.label} berhasil disimpan.`, document: toAppDocument(doc) },
  };
});

const findDocument = (studentId, documentId) =>
  [...documentsOf(studentId).entries()].find(([, doc]) => String(doc.id) === String(documentId));

route("DELETE", "/api/database/mobile/documents/:id", ({ req, query, params }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query);
  if (error) return error;
  const found = findDocument(student.id, params.id);
  if (!found) return { status: 404, body: { message: "Berkas tidak ditemukan." } };
  documentsOf(student.id).delete(found[0]);
  const label = DOCUMENT_TYPES.find((item) => item.type === found[0])?.label || "siswa";
  return { status: 200, body: { message: `Berkas ${label} berhasil dihapus.` } };
});

route("GET", "/api/database/mobile/documents/:id/file", ({ req, query, params }) => {
  const auth = authorize(req, ["parent"]);
  if (!auth.user) return auth;
  const { student, error } = requireChild(auth, query);
  if (error) return error;
  const found = findDocument(student.id, params.id);
  if (!found) return { status: 404, body: { message: "Berkas tidak ditemukan." } };
  const doc = found[1];
  return { status: 200, file: { type: doc.mime_type, name: doc.file_name, data: doc.data } };
});

// ----- Simulasi (bukan bagian kontrak) -------------------------------------

route("GET", "/__mock", () => ({
  status: 200,
  body: {
    config: CONFIG,
    accounts: USERS.map(({ username, password, role, full_name }) => ({
      username,
      password,
      role,
      full_name,
    })),
    sessions: [...sessions.values()].filter((s) => !s.revoked).length,
    devices: [...devices.entries()].map(([token, d]) => ({ token, ...d, session_token: undefined })),
    endpoints: {
      "POST /__mock/scan": '{ "student_id": 101, "event": "checkin" | "checkout" }',
      "POST /__mock/correct": '{ "student_id": 101, "date": "YYYY-MM-DD", "status": "izin" }',
      "POST /__mock/revoke-all": "cabut semua sesi (uji 401)",
    },
  },
}));

route("POST", "/__mock/scan", ({ body }) => {
  const student = findUser(Number(body?.student_id));
  if (!student || student.role !== "student") {
    return { status: 400, body: { message: "student_id tidak dikenal." } };
  }
  const event = body.event === "checkout" ? "checkout" : "checkin";
  const now = jakartaNow();
  const current = attendanceFor(student.id, now.date);
  const key = `${student.id}:${now.date}`;

  let item;
  if (event === "checkin") {
    const late = Math.max(0, now.minutes - CHECKIN_LIMIT);
    item = {
      ...current,
      status: late > 0 ? "terlambat" : "hadir",
      late_minutes: late,
      checkin_at: toIso(now.date, now.minutes),
      checkout_at: null,
      note: null,
    };
  } else {
    if (!current.checkin_at) return { status: 409, body: { message: "Siswa belum scan datang hari ini." } };
    item = { ...current, checkout_at: toIso(now.date, now.minutes) };
  }
  overrides.set(key, item);
  const sent = notifyAttendance(student, event, item, { refKey: `rfid:${Date.now()}` });
  return { status: 200, body: { attendance: item, notifications: sent.length } };
});

route("POST", "/__mock/correct", ({ body }) => {
  const student = findUser(Number(body?.student_id));
  const date = String(body?.date || "");
  const status = String(body?.status || "");
  if (!student || student.role !== "student" || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !status) {
    return { status: 400, body: { message: "Butuh student_id, date (YYYY-MM-DD), status." } };
  }
  const item = { ...attendanceFor(student.id, date), status, note: body.note ?? null };
  if (!["hadir", "terlambat"].includes(status)) {
    Object.assign(item, { checkin_at: null, checkout_at: null, late_minutes: 0 });
  }
  overrides.set(`${student.id}:${date}`, item);
  const label = status.charAt(0).toUpperCase() + status.slice(1).replace(/_/g, " ");
  const refKey = `manual:${Date.now()}`;
  let sent = 0;
  for (const recipient of [student, ...parentsOf(student.id)]) {
    const self = recipient.id === student.id;
    const name = self ? "kamu" : student.full_name.split(" ")[0];
    const created = pushNotification(recipient.id, {
      category: "attendance_update",
      refKey: `${refKey}:${recipient.id}`,
      title: `Absensi ${name} diperbarui`,
      body: `${shortDate(date)} · ${label}`,
      data: { type: "attendance", event: "update", student_id: student.id, date },
    });
    if (created) sent += 1;
  }
  return { status: 200, body: { attendance: item, notifications: sent } };
});

route("POST", "/__mock/revoke-all", () => {
  for (const session of sessions.values()) session.revoked = true;
  return { status: 200, body: { message: "Semua sesi dicabut." } };
});

// ---------------------------------------------------------------------------
// HTTP
// ---------------------------------------------------------------------------
// multipart/form-data sederhana: field teks jadi string, file jadi
// { filename, type, size, data } di body.__files (data = Buffer isi file).
const parseMultipart = (buffer, boundary) => {
  const body = { __files: {} };
  const text = buffer.toString("latin1");
  for (const part of text.split(`--${boundary}`)) {
    const headerEnd = part.indexOf("\r\n\r\n");
    if (headerEnd < 0) continue;
    const headers = part.slice(0, headerEnd);
    const name = /name="([^"]+)"/.exec(headers)?.[1];
    if (!name) continue;
    const value = part.slice(headerEnd + 4).replace(/\r\n$/, "");
    const filename = /filename="([^"]*)"/.exec(headers)?.[1];
    if (filename !== undefined) {
      const type = /Content-Type:\s*([^\r\n]+)/i.exec(headers)?.[1] || "application/octet-stream";
      const data = Buffer.from(value, "latin1");
      body.__files[name] = { filename, type, size: data.length, data };
    } else {
      body[name] = Buffer.from(value, "latin1").toString("utf8");
    }
  }
  return body;
};

const readBody = (req) =>
  new Promise((resolve) => {
    const chunks = [];
    req.on("data", (chunk) => {
      chunks.push(chunk);
    });
    req.on("end", () => {
      const buffer = Buffer.concat(chunks);
      if (buffer.length === 0) return resolve(null);
      const boundary = /multipart\/form-data;\s*boundary=(?:"([^"]+)"|([^;]+))/i.exec(
        req.headers["content-type"] || "",
      );
      if (boundary) return resolve(parseMultipart(buffer, boundary[1] || boundary[2]));
      try {
        resolve(JSON.parse(buffer.toString("utf8")));
      } catch {
        resolve(undefined);
      }
    });
  });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const started = Date.now();

  const send = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(body));
    const who = req.headers["x-client"] ? ` [${req.headers["x-client"]} ${req.headers["x-app-version"] || "?"}]` : "";
    console.log(`${req.method} ${url.pathname}${url.search} → ${status} (${Date.now() - started} ms)${who}`);
  };

  if (req.method === "GET" && url.pathname === SCHOOL.logo_url) {
    res.writeHead(200, { "Content-Type": "image/png" });
    fs.createReadStream(LOGO_PATH).pipe(res);
    return;
  }

  const match = routes
    .map((r) => ({ r, m: r.method === req.method && r.regex.exec(url.pathname) }))
    .find(({ m }) => m);
  if (!match) return send(404, { message: "Endpoint tidak ditemukan." });

  const body = await readBody(req);
  if (body === undefined) return send(400, { message: "Body JSON tidak valid." });

  if (!url.pathname.startsWith("/__mock")) await sleep(DELAY_MS);

  const params = Object.fromEntries(match.r.keys.map((k, i) => [k, match.m[i + 1]]));
  try {
    const result = match.r.handler({ req, body, params, query: url.searchParams });
    if (result.redirect) {
      res.writeHead(302, { Location: result.redirect, "Cache-Control": "no-store" });
      res.end();
      console.log(`${req.method} ${url.pathname} → 302 ${result.redirect} (${Date.now() - started} ms)`);
      return;
    }
    if (result.html !== undefined || result.text !== undefined) {
      const isHtml = result.html !== undefined;
      res.writeHead(result.status, {
        "Content-Type": `${isHtml ? "text/html" : "text/plain"}; charset=utf-8`,
      });
      res.end(isHtml ? result.html : result.text);
      console.log(`${req.method} ${url.pathname}${url.search} → ${result.status} (${Date.now() - started} ms)`);
      return;
    }
    if (result.file) {
      res.writeHead(200, {
        "Content-Type": result.file.type,
        "Content-Disposition": `attachment; filename="${result.file.name}"`,
        "Content-Length": result.file.data.length,
      });
      res.end(result.file.data);
      console.log(`${req.method} ${url.pathname}${url.search} → 200 file (${Date.now() - started} ms)`);
      return;
    }
    send(result.status, result.body);
  } catch (error) {
    console.error(error);
    send(500, { message: "Internal Server Error" });
  }
});

seedNotifications();

server.listen(PORT, "0.0.0.0", () => {
  const lan = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === "IPv4" && !i.internal)
    .map((i) => `${i.address}:${PORT}`);
  console.log(`Mock API EduCore berjalan di port ${PORT} (delay ${DELAY_MS} ms)`);
  console.log(`Domain untuk aplikasi (build development): ${lan.join(", ") || `localhost:${PORT}`}`);
  console.log("Emulator Android: 10.0.2.2:" + PORT);
  console.log(`Akun: siswa/siswa123 · ortu/ortu123 (2 anak) · ortu1/ortu123 · guru/guru123`);
  console.log(`Simulasi: GET http://localhost:${PORT}/__mock`);
});
