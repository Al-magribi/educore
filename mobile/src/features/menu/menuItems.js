// Daftar menu tab "Menu". Satu entri per layar, setara menu website siswa dan
// orang tua. Menu tampil bila role cocok DAN (tanpa `feature`, atau server
// sekolah mengumumkan fiturnya untuk role itu di appInfo.mobile.features), karena
// server bisa lebih lama dari aplikasi atau produknya tidak membawa domain itu
// (mobile/CLAUDE.md §2). Aturan kunci per role: src/features/school/features.js.
import {
  Award,
  BookOpen,
  BookOpenText,
  CalendarCheck,
  CalendarClock,
  ClipboardList,
  Coins,
  FileText,
  GraduationCap,
  IdCard,
  PiggyBank,
  Wallet,
} from "../../ui/icons";
import { hasFeature } from "../school/features";

/**
 * @typedef {object} MenuItem
 * @property {string} key
 * @property {string} title
 * @property {string} description
 * @property {import("react").ComponentType<any>} icon
 * @property {string|null} feature   kunci di appInfo.mobile.features; null = fitur inti (selalu ada)
 * @property {string[]} roles
 * @property {keyof typeof MENU_GROUPS} group
 * @property {string} href      rute expo-router
 */

/** Urutan dan judul grup di layar Menu. */
export const MENU_GROUPS = {
  learning: "Pembelajaran",
  finance: "Keuangan",
  tahfiz: "Tahfiz",
  student: "Data Siswa",
};

/** @type {MenuItem[]} */
export const MENU_ITEMS = [
  {
    key: "attendance",
    title: "Absensi",
    description: "Riwayat datang dan pulang per bulan",
    icon: CalendarCheck,
    feature: null,
    roles: ["student", "parent"],
    group: "learning",
    href: "/menu/attendance",
  },
  {
    key: "schedule",
    title: "Jadwal Pelajaran",
    description: "Jadwal pelajaran kelas per hari",
    icon: CalendarClock,
    feature: "lms_schedule",
    roles: ["student"],
    group: "learning",
    href: "/menu/schedule",
  },
  {
    key: "subjects",
    title: "Mata Pelajaran",
    description: "Materi, video, dan lampiran dari guru",
    icon: BookOpenText,
    feature: "lms_subjects",
    roles: ["student"],
    group: "learning",
    href: "/menu/subjects",
  },
  {
    key: "exams",
    title: "Ujian (CBT)",
    description: "Jadwal ujian, status, dan nilai",
    icon: ClipboardList,
    feature: "cbt_exams",
    roles: ["student"],
    group: "learning",
    href: "/menu/exams",
  },
  {
    key: "academic",
    title: "Laporan Akademik",
    description: "Nilai, sikap, dan kehadiran per mata pelajaran",
    icon: GraduationCap,
    feature: "academic_report",
    roles: ["student", "parent"],
    group: "learning",
    href: "/menu/academic",
  },
  {
    key: "points",
    title: "Poin Siswa",
    description: "Catatan prestasi dan pelanggaran",
    icon: Award,
    feature: "student_points",
    roles: ["student", "parent"],
    group: "learning",
    href: "/menu/points",
  },
  {
    key: "bills",
    title: "Pembayaran",
    description: "Tagihan SPP dan pembayaran lain, bayar dari aplikasi",
    icon: Wallet,
    feature: "finance_bills",
    roles: ["parent"],
    group: "finance",
    href: "/menu/bills",
  },
  {
    key: "savings",
    title: "Tabungan",
    description: "Saldo dan riwayat tabungan",
    icon: PiggyBank,
    feature: "finance_savings",
    roles: ["student", "parent"],
    group: "finance",
    href: "/menu/savings",
  },
  {
    key: "class-cash",
    title: "Uang Kas Kelas",
    description: "Saldo kas kelas dan iuran yang sudah dibayar",
    icon: Coins,
    feature: "finance_class_cash",
    roles: ["student"],
    group: "finance",
    href: "/menu/class-cash",
  },
  {
    key: "tahfiz",
    title: "Laporan Tahfiz",
    description: "Target, capaian, dan setoran hafalan",
    icon: BookOpen,
    feature: "tahfiz_report",
    roles: ["student", "parent"],
    group: "tahfiz",
    href: "/menu/tahfiz",
  },
  {
    key: "profile",
    title: "Data Siswa",
    description: "Lihat dan lengkapi data diri serta keluarga anak",
    icon: IdCard,
    feature: "student_profile",
    roles: ["parent"],
    group: "student",
    href: "/menu/profile",
  },
  {
    key: "documents",
    title: "Berkas Siswa",
    description: "Ijazah, akta kelahiran, dan kartu keluarga",
    icon: FileText,
    feature: "student_documents",
    roles: ["parent"],
    group: "student",
    href: "/menu/documents",
  },
];

/**
 * @param {{ role: string|null, features: string[] }} args
 * @returns {MenuItem[]}
 */
export function visibleMenuItems({ role, features }) {
  if (!role) return [];
  return MENU_ITEMS.filter(
    (item) => item.roles.includes(role) && hasFeature(features, role, item.feature),
  );
}

/**
 * Menu dikelompokkan per grup, urut MENU_GROUPS; grup kosong dibuang.
 * @param {MenuItem[]} items
 * @returns {{ key: string, title: string, items: MenuItem[] }[]}
 */
export function groupMenuItems(items) {
  return Object.entries(MENU_GROUPS)
    .map(([key, title]) => ({ key, title, items: items.filter((item) => item.group === key) }))
    .filter((group) => group.items.length > 0);
}
