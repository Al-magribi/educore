// Menjaga aturan kontras di mobile/CLAUDE.md §3: pasangan teks/latar yang dipakai
// harus ≥ 4.5:1. Tambahkan pasangan baru di sini sebelum memakainya.
import { colors } from "../tokens";

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (a, b) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const PAIRS = [
  ["onDark", "navy"],
  ["onDark", "primary"],
  ["navy", "sky"],
  ["navy", "ice"],
  ["primary", "ice"],
  ["text", "bg"],
  ["muted", "surface"],
  ["muted", "bg"],
  ["primary", "surface"],
  ["onDark", "success"],
  ["onDark", "danger"],
  ["successText", "successSoft"],
  ["warningText", "warningSoft"],
  ["dangerText", "dangerSoft"],
  // src/ui: teks error di TextField/Button danger, judul & link di latar layar
  ["dangerText", "surface"],
  ["dangerText", "bg"],
  ["primary", "bg"],
  ["navy", "bg"],
  ["navy", "surface"],
  ["text", "surface"],
  // AttendanceSummary (angka per status di latar bg), badge tab, ikon notifikasi
  ["successText", "bg"],
  ["warningText", "bg"],
  ["muted", "surface"],
  ["onDark", "danger"],
];

describe("kontras token", () => {
  it.each(PAIRS)("%s di atas %s ≥ 4.5:1", (fg, bg) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(4.5);
  });

  it("teks putih tidak boleh di atas sky/ice", () => {
    expect(contrast(colors.onDark, colors.sky)).toBeLessThan(4.5);
    expect(contrast(colors.onDark, colors.ice)).toBeLessThan(4.5);
  });
});
