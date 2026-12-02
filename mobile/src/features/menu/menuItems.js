// Daftar menu tab "Menu". Satu entri per layar.
// Menu tampil bila role cocok DAN (tanpa `feature`, atau server sekolah mengumumkan fiturnya di
// appInfo.mobile.features, karena server bisa lebih lama dari aplikasi
// atau produknya tidak membawa domain itu (mobile/CLAUDE.md §2).
import {
  Award,
  BookOpen,
  CalendarCheck,
  FileText,
  GraduationCap,
  IdCard,
  PiggyBank,
  Wallet,
} from "../../ui/icons";

/**
 * @typedef {object} MenuItem
 * @property {string} key
 * @property {string} title
 * @property {string} description
 * @property {import("react").ComponentType<any>} icon
 * @property {string|null} feature   kunci di appInfo.mobile.features; null = fitur inti (selalu ada)
 * @property {string[]} roles
 * @property {string} href      rute expo-router
 */

/** @type {MenuItem[]} */
export const MENU_ITEMS = [
  {
    key: "attendance",
    title: "Absensi",
    description: "Riwayat datang dan pulang per bulan",
    icon: CalendarCheck,
    feature: null,
    roles: ["student", "parent"],
    href: "/menu/attendance",
  },
  {
    key: "academic",
    title: "Laporan Akademik",
    description: "Nilai, sikap, dan kehadiran per mata pelajaran",
    icon: GraduationCap,
    feature: "academic_report",
    roles: ["parent"],
    href: "/menu/academic",
  },
  {
    key: "points",
    title: "Poin Siswa",
    description: "Catatan prestasi dan pelanggaran",
    icon: Award,
    feature: "student_points",
    roles: ["parent"],
    href: "/menu/points",
  },
  {
    key: "bills",
    title: "Pembayaran",
    description: "Tagihan SPP dan pembayaran lain, bayar dari aplikasi",
    icon: Wallet,
    feature: "finance_bills",
    roles: ["parent"],
    href: "/menu/bills",
  },
  {
    key: "savings",
    title: "Tabungan",
    description: "Saldo dan riwayat tabungan",
    icon: PiggyBank,
    feature: "finance_savings",
    roles: ["parent"],
    href: "/menu/savings",
  },
  {
    key: "tahfiz",
    title: "Laporan Tahfiz",
    description: "Target, capaian, dan setoran hafalan",
    icon: BookOpen,
    feature: "tahfiz_report",
    roles: ["parent"],
    href: "/menu/tahfiz",
  },
  {
    key: "profile",
    title: "Data Siswa",
    description: "Lihat dan lengkapi data diri serta keluarga anak",
    icon: IdCard,
    feature: "student_profile",
    roles: ["parent"],
    href: "/menu/profile",
  },
  {
    key: "documents",
    title: "Berkas Siswa",
    description: "Ijazah, akta kelahiran, dan kartu keluarga",
    icon: FileText,
    feature: "student_documents",
    roles: ["parent"],
    href: "/menu/documents",
  },
];

/**
 * @param {{ role: string|null, features: string[] }} args
 * @returns {MenuItem[]}
 */
export function visibleMenuItems({ role, features }) {
  if (!role) return [];
  const available = new Set(features ?? []);
  return MENU_ITEMS.filter((item) => item.roles.includes(role) && (!item.feature || available.has(item.feature)));
}
