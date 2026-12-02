// Integrasi: store + endpoint asli terhadap mock server (mock/server.js).
// Membuktikan alur login → data → notifikasi → sesi dicabut → keluar.
import { spawn } from "node:child_process";
import http from "node:http";
import path from "node:path";

import { api } from "../../api/api";
import { makeStore } from "../../api/store";
import { getToken } from "../../storage/authToken";
import { academicApi } from "../academic/api";
import { attendanceApi } from "../attendance/api";
import { authApi } from "../auth/api";
import { cbtApi } from "../cbt/api";
import { financeApi } from "../finance/api";
import { ROLE_DENIED_MESSAGE } from "../auth/roles";
import { signIn, signOut } from "../auth/session";
import { homeApi } from "../home/api";
import { lmsApi } from "../lms/api";
import { notificationsApi } from "../notifications/api";
import { pointsApi } from "../points/api";
import { documentsApi } from "../documents/api";
import { profileApi } from "../profile/api";
import { tahfizApi } from "../tahfiz/api";
import { schoolApi } from "../school/api";
import { evaluateAppInfo } from "../school/appInfo";
import { schoolInfoUpdated, schoolSelected } from "../school/schoolSlice";
import { loadPushDevice } from "../../push/pushStorage";
import { registerPushDevice } from "../../push/registerDevice";
import { routeForNotification } from "../../push/pushData";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

const mockSecureStore = new Map();
jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key, value) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key) => {
    mockSecureStore.delete(key);
  }),
}));

// Modul native expo-notifications diganti: izin & token bisa diatur per tes.
const mockPush = { permission: "granted", token: "ExponentPushToken[uji-1]" };
jest.mock("../../push/notifications", () => ({
  getPushPermission: jest.fn(async () => mockPush.permission),
  ensureAttendanceChannel: jest.fn(async () => {}),
  getExpoPushToken: jest.fn(async () =>
    mockPush.token ? { token: mockPush.token } : { token: null, reason: "emulator" },
  ),
  deviceName: () => "Pixel Uji",
}));

jest.setTimeout(30000);

const PORT = 4600 + Math.floor(Math.random() * 300);
const BASE_URL = `http://127.0.0.1:${PORT}`;
let server;

// jest-expo mengganti fetch global dengan expo/fetch yang butuh modul native.
// Untuk tes ini, fetch diganti versi node:http yang mengembalikan Response biasa.
// fetchBaseQuery memanggil fetch global saat request, jadi kode aplikasi tidak berubah.
async function nodeHttpFetch(input, init = {}) {
  const request = typeof input === "string" ? new Request(input, init) : input;
  const headers = {};
  request.headers.forEach((value, key) => {
    headers[key] = value;
  });
  const body = ["GET", "HEAD"].includes(request.method) ? null : await request.text();
  return new Promise((resolve, reject) => {
    const req = http.request(
      request.url,
      { method: request.method, headers, agent: false },
      (res) => {
        let text = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          text += chunk;
        });
        res.on("end", () =>
          resolve(new Response(text, { status: res.statusCode, headers: res.headers })),
        );
      },
    );
    req.on("error", () => reject(new TypeError("Network request failed")));
    if (body) req.write(body);
    req.end();
  });
}

const originalFetch = global.fetch;

beforeAll(async () => {
  global.fetch = nodeHttpFetch;
  // Jest dijalankan dari folder mobile/.
  server = spawn(process.execPath, [path.join(process.cwd(), "mock", "server.js")], {
    env: { ...process.env, PORT: String(PORT), MOCK_DELAY_MS: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("mock server tidak mulai")), 15000);
    server.stdout.on("data", (chunk) => {
      if (String(chunk).includes("berjalan")) {
        clearTimeout(timer);
        resolve();
      }
    });
    server.on("exit", (code) => reject(new Error(`mock server keluar (${code})`)));
  });
});

afterAll(async () => {
  // autoBatch RTK menjadwalkan requestAnimationFrame setelah dispatch terakhir;
  // tunggu agar tidak berjalan setelah lingkungan jest dibongkar.
  await new Promise((resolve) => setTimeout(resolve, 50));
  global.fetch = originalFetch;
  server?.kill();
});

const setupStore = async () => {
  const store = makeStore();
  const appInfo = await store.dispatch(schoolApi.endpoints.getAppInfo.initiate(BASE_URL)).unwrap();
  const result = evaluateAppInfo(appInfo, "1.0.0");
  expect(result.ok).toBe(true);
  store.dispatch(
    schoolSelected({
      host: `127.0.0.1:${PORT}`,
      baseUrl: BASE_URL,
      school: result.school,
      features: result.features,
      apiVersion: result.apiVersion,
    }),
  );
  return store;
};

const run = (store, endpoint, arg) => store.dispatch(endpoint.initiate(arg, { forceRefetch: true }));

describe("alur aplikasi terhadap mock server", () => {
  afterEach(async () => {
    mockSecureStore.clear();
  });

  it("app-info: sekolah demo mendukung aplikasi", async () => {
    const store = await setupStore();
    expect(store.getState().school).toMatchObject({
      status: "selected",
      school: { name: "SMA EduCore Demo" },
    });
    // Produk default mock: cbt-db-lms-finance-tahfiz.
    expect(store.getState().school.features).toEqual(
      expect.arrayContaining([
        "attendance_push",
        "academic_report",
        "student_points",
        "finance_bills",
        "finance_savings",
        "tahfiz_report",
        "student_profile",
        "student_documents",
        "student:lms_subjects",
        "student:cbt_exams",
        "student:finance_class_cash",
        "student:tahfiz_report",
      ]),
    );
  });

  it("salah kata sandi → pesan server, tanpa token", async () => {
    const store = await setupStore();
    await expect(
      store.dispatch(signIn({ username: "ortu", password: "salah" })),
    ).rejects.toMatchObject({ status: 401, data: { message: "Password salah." } });
    expect(getToken()).toBeNull();
    expect(store.getState().session.status).not.toBe("signedIn");
  });

  it("akun guru ditolak server tanpa token", async () => {
    const store = await setupStore();
    await expect(
      store.dispatch(signIn({ username: "guru", password: "guru123" })),
    ).rejects.toMatchObject({ status: 403, data: { message: ROLE_DENIED_MESSAGE } });
    expect(getToken()).toBeNull();
    const state = await fetch(`${BASE_URL}/__mock`).then((r) => r.json());
    expect(state.sessions).toBe(0);
  });

  it("orang tua: login, beranda, absensi anak, akses anak lain ditolak", async () => {
    const store = await setupStore();
    const user = await store.dispatch(signIn({ username: "ortu", password: "ortu123" }));
    expect(user.role).toBe("parent");
    expect(store.getState().session.status).toBe("signedIn");
    expect(getToken()).toMatch(/^mock\./);
    expect(mockSecureStore.get("educore.auth_token")).toBe(getToken());

    const home = await run(store, homeApi.endpoints.getHome).unwrap();
    expect(home.role).toBe("parent");
    // Anak 104 sudah lulus (tidak di kelas periode aktif): disembunyikan & ditolak.
    expect(home.children.map((c) => c.student.id)).toEqual([101, 102]);
    const alumni = await run(store, attendanceApi.endpoints.getAttendance, {
      studentId: 104,
      month: "2026-11",
    });
    expect(alumni.error).toMatchObject({ status: 403 });

    const attendance = await run(store, attendanceApi.endpoints.getAttendance, {
      studentId: 102,
      month: "2026-11",
    }).unwrap();
    expect(attendance.student.id).toBe(102);
    expect(attendance.items).toHaveLength(30);

    const denied = await run(store, attendanceApi.endpoints.getAttendance, {
      studentId: 103,
      month: "2026-11",
    });
    expect(denied.error).toMatchObject({ status: 403 });
    // 403 bukan sesi berakhir.
    expect(store.getState().session.status).toBe("signedIn");

    await store.dispatch(signOut());
  });

  it("orang tua: laporan akademik & poin anak; anak lain ditolak", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "ortu", password: "ortu123" }));

    const report = await run(store, academicApi.endpoints.getAcademicReport, {
      studentId: 101,
      month: 9,
    }).unwrap();
    expect(report).toMatchObject({ month: 9, semester: 1 });
    expect(report.months).toHaveLength(12);
    expect(report.subjects.length).toBeGreaterThan(0);
    expect(report.summary.subjects).toBe(report.subjects.length);

    const defaultMonth = await run(store, academicApi.endpoints.getAcademicReport, {
      studentId: 101,
    }).unwrap();
    expect(defaultMonth.month).toBeGreaterThanOrEqual(1);

    const points = await run(store, pointsApi.endpoints.getStudentPoints, {
      studentId: 102,
    }).unwrap();
    expect(points.student.id).toBe(102);
    expect(points.summary.balance).toBe(
      points.summary.reward_total - points.summary.punishment_total,
    );
    expect(points.rules.reward.length).toBeGreaterThan(0);

    const denied = await run(store, pointsApi.endpoints.getStudentPoints, { studentId: 103 });
    expect(denied.error).toMatchObject({ status: 403 });
    await store.dispatch(signOut());

  });

  it("siswa: menu laporan memakai data dirinya sendiri, tagihan tetap khusus orang tua", async () => {
    const store = await setupStore();
    expect(store.getState().school.features).toEqual(
      expect.arrayContaining(["student:academic_report", "student:cbt_exams"]),
    );
    await store.dispatch(signIn({ username: "siswa", password: "siswa123" }));

    // student_id anak lain diabaikan: siswa selalu mendapat datanya sendiri.
    const report = await run(store, academicApi.endpoints.getAcademicReport, {
      studentId: 102,
    }).unwrap();
    expect(report.student.id).toBe(101);
    const points = await run(store, pointsApi.endpoints.getStudentPoints, { studentId: 101 }).unwrap();
    expect(points.student.id).toBe(101);
    const savings = await run(store, financeApi.endpoints.getSavings, { studentId: 101 }).unwrap();
    expect(savings.student.id).toBe(101);
    const tahfiz = await run(store, tahfizApi.endpoints.getTahfizReport, { studentId: 101 }).unwrap();
    expect(tahfiz.summary.target_ayahs).toBeGreaterThan(0);

    const bills = await run(store, financeApi.endpoints.getBills, { studentId: 101 });
    expect(bills.error).toMatchObject({ status: 403 });
    await store.dispatch(signOut());
  });

  it("siswa: jadwal, mata pelajaran, ujian CBT, dan uang kas", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "siswa", password: "siswa123" }));

    const schedule = await run(store, lmsApi.endpoints.getSchedule).unwrap();
    expect(schedule.days.length).toBeGreaterThan(0);
    expect(schedule.today).toBeGreaterThanOrEqual(1);
    expect(schedule.days[0].entries[0]).toMatchObject({ start_time: "07:00:00" });

    const subjects = await run(store, lmsApi.endpoints.getSubjects).unwrap();
    expect(subjects.subjects.length).toBeGreaterThan(0);
    const detail = await run(store, lmsApi.endpoints.getSubjectDetail, {
      subjectId: subjects.subjects[0].id,
    }).unwrap();
    expect(detail.subject.id).toBe(subjects.subjects[0].id);
    expect(detail.chapters[0].contents[0].video_urls.length).toBe(1);
    const missing = await run(store, lmsApi.endpoints.getSubjectDetail, { subjectId: 999 });
    expect(missing.error).toMatchObject({ status: 404 });

    const exams = await run(store, cbtApi.endpoints.getExams).unwrap();
    expect(exams.web_path).toBe("/siswa/jadwal-ujian");
    const statuses = new Set(exams.exams.map((e) => e.status));
    expect(statuses).toEqual(new Set(["active", "finished"]));
    expect(exams.exams.every((e) => e.score === null)).toBe(true);

    const cash = await run(store, financeApi.endpoints.getClassCash).unwrap();
    expect(cash.summary.balance).toBe(cash.summary.total_income - cash.summary.total_expense);
    expect(cash.contribution.paid_count).toBe(2);
    await store.dispatch(signOut());

    // Orang tua tidak punya menu LMS/CBT siswa.
    const parentStore = await setupStore();
    await parentStore.dispatch(signIn({ username: "ortu", password: "ortu123" }));
    const denied = await run(parentStore, cbtApi.endpoints.getExams);
    expect(denied.error).toMatchObject({ status: 403 });
    await parentStore.dispatch(signOut());
  });

  it("orang tua: tagihan, bayar dengan bukti transfer, tabungan", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "ortu", password: "ortu123" }));

    const bills = await run(store, financeApi.endpoints.getBills, { studentId: 101 }).unwrap();
    expect(bills.payment.mode).toBe("bank_transfer");
    expect(bills.payment.bank_accounts.length).toBeGreaterThan(0);
    const target = bills.items.find((item) => item.type === "other" && item.can_pay);
    expect(target.allow_partial).toBe(true);

    // Tanpa bukti → ditolak server.
    const noProof = await store.dispatch(
      financeApi.endpoints.createPayment.initiate({
        studentId: 101,
        pay: target.pay,
        amount: 100000,
        bankAccountId: bills.payment.bank_accounts[0].id,
      }),
    );
    expect(noProof.error).toMatchObject({ status: 400 });

    const paid = await store
      .dispatch(
        financeApi.endpoints.createPayment.initiate({
          studentId: 101,
          pay: target.pay,
          amount: 100000,
          bankAccountId: bills.payment.bank_accounts[0].id,
          notes: "uji",
          proof: new File([new Uint8Array([1, 2, 3])], "bukti.jpg", { type: "image/jpeg" }),
        }),
      )
      .unwrap();
    expect(paid).toMatchObject({ method: "bank_transfer", redirect_url: null });

    const after = await run(store, financeApi.endpoints.getBills, { studentId: 101 }).unwrap();
    const updated = after.items.find((item) => item.key === target.key);
    expect(updated).toMatchObject({ status: "pending", pending_amount: 100000, can_pay: false });

    const savings = await run(store, financeApi.endpoints.getSavings, { studentId: 101 }).unwrap();
    expect(savings.summary.balance).toBe(
      savings.summary.total_deposit - savings.summary.total_withdrawal,
    );

    const denied = await run(store, financeApi.endpoints.getBills, { studentId: 103 });
    expect(denied.error).toMatchObject({ status: 403 });
    await store.dispatch(signOut());
  });

  it("orang tua: laporan tahfiz anak; anak lulus ditolak", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "ortu", password: "ortu123" }));

    const report = await run(store, tahfizApi.endpoints.getTahfizReport, {
      studentId: 101,
    }).unwrap();
    expect(report.targets.length).toBeGreaterThan(0);
    expect(report.records[0]).toHaveProperty("range");
    expect(report.summary.completion_percent).toBeLessThanOrEqual(100);

    const alumni = await run(store, tahfizApi.endpoints.getTahfizReport, { studentId: 104 });
    expect(alumni.error).toMatchObject({ status: 403 });
    await store.dispatch(signOut());
  });

  it("orang tua: data siswa, ubah sebagian tanpa menghapus field lain", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "ortu", password: "ortu123" }));

    const before = await run(store, profileApi.endpoints.getStudentProfile, {
      studentId: 102,
    }).unwrap();
    expect(before.profile.birth_place).toBe("Medan");

    const saved = await store
      .dispatch(
        profileApi.endpoints.updateStudentProfile.initiate({
          studentId: 102,
          profile: { height: "150" },
        }),
      )
      .unwrap();
    expect(saved.profile.height).toBe("150");
    expect(saved.profile.birth_place).toBe("Medan");
    expect(saved.siblings).toEqual(before.siblings);

    const invalid = await store.dispatch(
      profileApi.endpoints.updateStudentProfile.initiate({
        studentId: 102,
        profile: { father_nik: "123" },
      }),
    );
    expect(invalid.error).toMatchObject({ status: 400 });

    const alumni = await run(store, profileApi.endpoints.getStudentProfile, { studentId: 104 });
    expect(alumni.error).toMatchObject({ status: 403 });
    await store.dispatch(signOut());
  });

  it("orang tua: berkas siswa, unggah, ganti, hapus", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "ortu", password: "ortu123" }));

    const list = await run(store, documentsApi.endpoints.getStudentDocuments, {
      studentId: 101,
    }).unwrap();
    expect(list.types.map((item) => item.type)).toEqual([
      "ijazah",
      "akta_kelahiran",
      "kartu_keluarga",
    ]);
    expect(list.types.every((item) => item.document === null)).toBe(true);
    expect(list.max_size_bytes).toBe(5 * 1024 * 1024);

    const pdf = (name) =>
      new File([new Uint8Array([37, 80, 68, 70])], name, {
        type: "application/pdf",
      });
    const created = await store
      .dispatch(
        documentsApi.endpoints.uploadStudentDocument.initiate({
          studentId: 101,
          documentType: "akta_kelahiran",
          file: pdf("akta.pdf"),
        }),
      )
      .unwrap();
    expect(created.message).toBe("Berkas Akta Kelahiran berhasil disimpan.");
    expect(created.document).toMatchObject({
      original_file_name: "akta.pdf",
      file_size: 4,
    });

    // Unggah ulang jenis yang sama mengganti berkas (id tetap).
    const replaced = await store
      .dispatch(
        documentsApi.endpoints.uploadStudentDocument.initiate({
          studentId: 101,
          documentType: "akta_kelahiran",
          file: pdf("akta-baru.pdf"),
        }),
      )
      .unwrap();
    expect(replaced.document.id).toBe(created.document.id);
    expect(replaced.document.original_file_name).toBe("akta-baru.pdf");

    const wrongFormat = await store.dispatch(
      documentsApi.endpoints.uploadStudentDocument.initiate({
        studentId: 101,
        documentType: "ijazah",
        file: new File(["teks"], "catatan.txt", { type: "text/plain" }),
      }),
    );
    expect(wrongFormat.error).toMatchObject({ status: 400 });

    await store
      .dispatch(
        documentsApi.endpoints.deleteStudentDocument.initiate({
          studentId: 101,
          documentId: created.document.id,
        }),
      )
      .unwrap();
    const after = await run(store, documentsApi.endpoints.getStudentDocuments, {
      studentId: 101,
    }).unwrap();
    expect(after.types.every((item) => item.document === null)).toBe(true);

    const alumni = await run(store, documentsApi.endpoints.getStudentDocuments, { studentId: 104 });
    expect(alumni.error).toMatchObject({ status: 403 });
    await store.dispatch(signOut());
  });

  it("notifikasi: halaman berikutnya, tandai dibaca, badge berkurang", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "siswa", password: "siswa123" }));

    const sub = store.dispatch(notificationsApi.endpoints.getNotifications.initiate());
    await sub;
    const select = notificationsApi.endpoints.getNotifications.select();
    let data = select(store.getState()).data;
    expect(data.pages[0].items.length).toBeGreaterThan(0);
    const unreadBefore = data.pages[0].unread_count;

    if (data.pages[0].next_cursor) {
      await store.dispatch(
        notificationsApi.endpoints.getNotifications.initiate(undefined, { direction: "forward" }),
      );
      data = select(store.getState()).data;
      expect(data.pages.length).toBe(2);
      const ids = data.pages.flatMap((p) => p.items.map((i) => i.id));
      expect(new Set(ids).size).toBe(ids.length);
    }

    const firstUnread = data.pages.flatMap((p) => p.items).find((i) => !i.read_at);
    if (firstUnread) {
      await store
        .dispatch(notificationsApi.endpoints.markNotificationsRead.initiate({ ids: [firstUnread.id] }))
        .unwrap();
      data = select(store.getState()).data;
      expect(data.pages[0].unread_count).toBe(unreadBefore - 1);
    }

    await store
      .dispatch(notificationsApi.endpoints.markNotificationsRead.initiate({ all: true }))
      .unwrap();
    expect(select(store.getState()).data.pages[0].unread_count).toBe(0);

    sub.unsubscribe();
    await store.dispatch(signOut());
  });

  it("sesi dicabut server → 401 → sesi berakhir, token dihapus", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "siswa", password: "siswa123" }));
    await fetch(`${BASE_URL}/__mock/revoke-all`, { method: "POST" });

    const result = await run(store, homeApi.endpoints.getHome);
    expect(result.error).toMatchObject({
      status: 401,
      data: { message: "Sesi berakhir, silakan masuk lagi." },
    });
    expect(getToken()).toBeNull();
    expect(mockSecureStore.has("educore.auth_token")).toBe(false);
    expect(store.getState().session).toMatchObject({
      status: "signedOut",
      notice: "Sesi berakhir, silakan masuk lagi.",
    });

    // Cache akun lama dibuang setelah request selesai.
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(Object.keys(store.getState().api.queries)).toHaveLength(0);
  });

  it("keluar & ganti sekolah: sesi dicabut di server, sekolah dilupakan", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "ortu1", password: "ortu123" }));
    const token = getToken();

    await store.dispatch(signOut({ forgetSchool: true }));
    expect(getToken()).toBeNull();
    expect(store.getState().school.status).toBe("none");
    expect(store.getState().session.status).toBe("signedOut");

    const res = await fetch(`${BASE_URL}/api/auth/load-user`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(401);
  });

  it("push: perangkat didaftarkan setelah login dan dilepas saat keluar", async () => {
    mockPush.permission = "granted";
    mockPush.token = "ExponentPushToken[uji-1]";
    const store = await setupStore();
    await store.dispatch(signIn({ username: "siswa", password: "siswa123" }));

    await expect(store.dispatch(registerPushDevice())).resolves.toEqual({ registered: true });
    let state = await fetch(`${BASE_URL}/__mock`).then((r) => r.json());
    expect(state.devices).toContainEqual(
      expect.objectContaining({
        token: "ExponentPushToken[uji-1]",
        user_id: 101,
        is_active: true,
        device_name: "Pixel Uji",
        app_version: expect.any(String),
      }),
    );
    expect(await loadPushDevice()).toEqual({ token: "ExponentPushToken[uji-1]", baseUrl: BASE_URL });

    // Notifikasi scan berisi data untuk membuka Absensi siswa & tanggalnya.
    await fetch(`${BASE_URL}/__mock/scan`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ student_id: 101, event: "checkin" }),
    });
    const page = await run(store, notificationsApi.endpoints.getNotifications).unwrap();
    const route = routeForNotification(page.pages[0].items[0].data);
    expect(route).toEqual({
      pathname: "/menu/attendance",
      params: { student_id: "101", date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
    });

    store.dispatch(api.util.resetApiState());
    await store.dispatch(signOut());
    state = await fetch(`${BASE_URL}/__mock`).then((r) => r.json());
    expect(state.devices.find((d) => d.token === "ExponentPushToken[uji-1]").is_active).toBe(false);
    expect(await loadPushDevice()).toBeNull();
  });

  it("push: tidak mendaftar tanpa izin, tanpa login, atau bila server tidak mendukung", async () => {
    const store = await setupStore();
    await expect(store.dispatch(registerPushDevice())).resolves.toMatchObject({
      registered: false,
      reason: "signed_out",
    });
    await store.dispatch(signIn({ username: "ortu1", password: "ortu123" }));

    mockPush.permission = "denied";
    await expect(store.dispatch(registerPushDevice())).resolves.toMatchObject({
      reason: "permission",
    });

    mockPush.permission = "granted";
    mockPush.token = null;
    await expect(store.dispatch(registerPushDevice())).resolves.toMatchObject({
      reason: "emulator",
    });

    store.dispatch(
      schoolInfoUpdated({ school: { name: "Lama" }, features: [], apiVersion: 1 }),
    );
    await expect(store.dispatch(registerPushDevice())).resolves.toMatchObject({
      reason: "unsupported",
    });
    mockPush.token = "ExponentPushToken[uji-1]";
    store.dispatch(api.util.resetApiState());
    await store.dispatch(signOut());
  });

  it("load-user dengan Bearer mengembalikan profil siswa", async () => {
    const store = await setupStore();
    await store.dispatch(signIn({ username: "siswa", password: "siswa123" }));
    const me = await run(store, authApi.endpoints.loadUser).unwrap();
    expect(me).toMatchObject({ role: "student", nis: "2024001", class_name: "XI IPA 1" });
    store.dispatch(api.util.resetApiState());
    await store.dispatch(signOut());
  });
});
