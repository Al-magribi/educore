import { MENU_ITEMS, visibleMenuItems } from "../menuItems";

const ALL = [
  "attendance_push",
  "academic_report",
  "student_points",
  "finance_bills",
  "finance_savings",
  "tahfiz_report",
  "student_profile",
  "student_documents",
];

describe("visibleMenuItems", () => {
  it("menampilkan menu orang tua yang fiturnya ada di server", () => {
    const keys = visibleMenuItems({ role: "parent", features: ALL }).map((i) => i.key);
    expect(keys).toEqual([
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
    const keys = visibleMenuItems({
      role: "parent",
      features: ["academic_report", "student_points"],
    }).map((i) => i.key);
    expect(keys).toEqual(["attendance", "academic", "points"]);
  });

  it("menyembunyikan menu yang fiturnya tidak diumumkan server", () => {
    const keys = visibleMenuItems({ role: "parent", features: ["academic_report"] }).map(
      (i) => i.key,
    );
    expect(keys).toEqual(["attendance", "academic"]);
  });

  it("siswa hanya mendapat Absensi; kosong sebelum role diketahui", () => {
    expect(visibleMenuItems({ role: "student", features: ALL }).map((i) => i.key)).toEqual([
      "attendance",
    ]);
    expect(visibleMenuItems({ role: "parent", features: [] }).map((i) => i.key)).toEqual([
      "attendance",
    ]);
    expect(visibleMenuItems({ role: null, features: ALL })).toEqual([]);
  });

  it("setiap menu punya rute di bawah /menu", () => {
    for (const item of MENU_ITEMS) expect(item.href.startsWith("/menu/")).toBe(true);
  });
});
