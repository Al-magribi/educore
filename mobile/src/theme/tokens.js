// Sumber kebenaran design token aplikasi mobile. Lihat mobile/CLAUDE.md §3.
// Jangan menulis hex di layar/komponen; import dari sini.
// Palet: https://colorhunt.co/palette/1b365d005a9c60c1e5a0e0ef

export const brand = {
  navy: "#1B365D", // judul, header, tab aktif; teks putih
  primary: "#005A9C", // tombol utama, link, fokus; teks putih
  sky: "#60C1E5", // aksen; teks navy (bukan putih)
  ice: "#A0E0EF", // latar lembut; teks navy/primary
};

export const colors = {
  ...brand,
  bg: "#F4F8FB",
  surface: "#FFFFFF",
  text: "#0F1B2D",
  muted: "#5B6B80",
  border: "#D6E2EC",
  onDark: "#FFFFFF",

  success: "#15803D",
  successSoft: "#DCFCE7",
  successText: "#166534",
  warning: "#B45309",
  warningSoft: "#FEF3C7",
  warningText: "#92400E",
  danger: "#B91C1C",
  dangerSoft: "#FEE2E2",
  dangerText: "#991B1B",
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 };

export const radius = { sm: 8, md: 12, lg: 16, full: 999 };

export const fonts = {
  regular: "OpenSans_400Regular",
  semibold: "OpenSans_600SemiBold",
  bold: "OpenSans_700Bold",
};

export const typography = {
  title: { fontFamily: fonts.bold, fontSize: 22, lineHeight: 30 },
  heading: { fontFamily: fonts.bold, fontSize: 18, lineHeight: 26 },
  body: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 22 },
  label: { fontFamily: fonts.semibold, fontSize: 13, lineHeight: 18 },
  caption: { fontFamily: fonts.regular, fontSize: 12, lineHeight: 16 },
};

export const touchTarget = 48;
