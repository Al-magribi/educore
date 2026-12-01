// Aplikasi hanya untuk siswa & orang tua (docs/RANCANGAN.md §3.2).
export const MOBILE_ROLES = ["student", "parent"];

export const ROLE_DENIED_MESSAGE =
  "Aplikasi ini untuk siswa dan orang tua. Guru dan staf silakan memakai website sekolah.";

export const isMobileRole = (role) => MOBILE_ROLES.includes(role);

export const roleLabel = (role) =>
  ({ student: "Siswa", parent: "Orang tua" })[role] ?? "Pengguna";
