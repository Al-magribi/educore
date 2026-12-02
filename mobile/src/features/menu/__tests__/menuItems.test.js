import { groupMenuItems, MENU_GROUPS, MENU_ITEMS, visibleMenuItems } from "../menuItems";

const LMS = [
  "attendance_push",
  "academic_report",
  "student_points",
  "student:academic_report",
  "student:student_points",
  "student:lms_schedule",
  "student:lms_subjects",
];
const CBT = ["student:cbt_exams"];
const FINANCE = [
  "finance_bills",
  "finance_savings",
  "student:finance_savings",
  "student:finance_class_cash",
];
const TAHFIZ = ["tahfiz_report", "student:tahfiz_report"];
const DB = ["student_profile", "student_documents"];
const ALL = [...LMS, ...CBT, ...FINANCE, ...TAHFIZ, ...DB];

const keys = (role, features) => visibleMenuItems({ role, features }).map((i) => i.key);

describe("visibleMenuItems: orang tua", () => {
  it("menampilkan menu orang tua yang fiturnya ada di server", () => {
    expect(keys("parent", ALL)).toEqual([
      "attendance",
      "academic",
      "points",
      "bills",
      "savings",
      "tahfiz",
      "profile",
      "documents",
    ]);
  });

  it("produk tanpa finance tidak menampilkan menu keuangan", () => {
    expect(keys("parent", ["academic_report", "student_points"])).toEqual([
      "attendance",
      "academic",
      "points",
    ]);
  });

  it("menyembunyikan menu yang fiturnya tidak diumumkan server", () => {
    expect(keys("parent", ["academic_report"])).toEqual(["attendance", "academic"]);
  });
});

describe("visibleMenuItems: siswa", () => {
  it("produk lengkap (cbt-db-lms-finance-tahfiz)", () => {
    expect(keys("student", ALL)).toEqual([
      "attendance",
      "schedule",
      "subjects",
      "exams",
      "academic",
      "points",
      "savings",
      "class-cash",
      "tahfiz",
    ]);
  });

  it("produk cbt-db-lms-tahfiz: tanpa menu keuangan", () => {
    const list = keys("student", [...LMS, ...CBT, ...TAHFIZ, ...DB]);
    expect(list).toContain("tahfiz");
    expect(list).not.toContain("savings");
    expect(list).not.toContain("class-cash");
  });

  it("produk cbt-db-lms-finance: tanpa menu tahfiz", () => {
    const list = keys("student", [...LMS, ...CBT, ...FINANCE, ...DB]);
    expect(list).toContain("savings");
    expect(list).not.toContain("tahfiz");
  });

  it("server lama (fitur tanpa awalan student:) hanya memberi Absensi", () => {
    expect(
      keys("student", ["academic_report", "student_points", "finance_savings", "tahfiz_report"]),
    ).toEqual(["attendance"]);
  });

  it("tagihan, data siswa, dan berkas tetap khusus orang tua", () => {
    const list = keys("student", [...ALL, "student:finance_bills", "student:student_profile"]);
    expect(list).not.toContain("bills");
    expect(list).not.toContain("profile");
    expect(list).not.toContain("documents");
  });
});

it("kosong sebelum role diketahui", () => {
  expect(visibleMenuItems({ role: null, features: ALL })).toEqual([]);
  expect(keys("parent", [])).toEqual(["attendance"]);
});

it("groupMenuItems mengikuti urutan grup dan membuang grup kosong", () => {
  const groups = groupMenuItems(visibleMenuItems({ role: "student", features: [...LMS, ...TAHFIZ] }));
  expect(groups.map((g) => g.key)).toEqual(["learning", "tahfiz"]);
  expect(groups[0].title).toBe(MENU_GROUPS.learning);
});

it("setiap menu punya rute di bawah /menu dan grup yang dikenal", () => {
  for (const item of MENU_ITEMS) {
    expect(item.href.startsWith("/menu/")).toBe(true);
    expect(MENU_GROUPS[item.group]).toBeTruthy();
  }
});
