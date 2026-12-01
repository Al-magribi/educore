import {
  currentMonthJakarta,
  formatDateLong,
  formatDateShort,
  formatDayMonth,
  formatMonth,
  formatRelativeTime,
  formatTime,
  shiftMonth,
  todayJakarta,
} from "../datetime";

describe("datetime (Asia/Jakarta, id-ID)", () => {
  it("jam 24 jam dengan titik, dari offset +07:00", () => {
    expect(formatTime("2026-11-28T06:52:10+07:00")).toBe("06.52");
    expect(formatTime("2026-11-28T15:05:44+07:00")).toBe("15.05");
  });

  it("timestamp UTC dikonversi ke WIB", () => {
    expect(formatTime("2026-11-27T23:52:10Z")).toBe("06.52");
    expect(formatDateLong("2026-11-27T23:52:10Z")).toBe("Sabtu, 28 November 2026");
  });

  it("tanggal panjang dan pendek berbahasa Indonesia", () => {
    expect(formatDateLong("2026-11-28")).toBe("Sabtu, 28 November 2026");
    expect(formatDateShort("2026-11-27")).toBe("Jumat, 27 November");
    expect(formatDayMonth("2026-11-27")).toBe("27 Nov");
  });

  it("tanggal tanpa jam tidak digeser zona waktu", () => {
    expect(formatDateLong("2026-01-01")).toBe("Kamis, 1 Januari 2026");
  });

  it("nilai kosong atau tidak valid menjadi tanda strip", () => {
    expect(formatTime(null)).toBe("–");
    expect(formatTime("")).toBe("–");
    expect(formatDateLong("bukan-tanggal")).toBe("–");
  });

  it("bulan", () => {
    expect(formatMonth("2026-11")).toBe("November 2026");
    expect(formatMonth("2026-1")).toBe("–");
    expect(shiftMonth("2026-01", -1)).toBe("2025-12");
    expect(shiftMonth("2026-12", 1)).toBe("2027-01");
  });

  describe("formatRelativeTime", () => {
    // 1 Des 2026 10.00 WIB
    const now = new Date("2026-12-01T03:00:00Z");

    it.each([
      ["2026-12-01T02:59:40Z", "Baru saja"],
      ["2026-12-01T02:55:00Z", "5 menit lalu"],
      ["2026-11-30T23:52:00Z", "Hari ini, 06.52"],
      ["2026-11-30T08:05:00Z", "Kemarin, 15.05"],
      ["2026-11-28T00:21:00Z", "28 Nov, 07.21"],
      ["2025-12-30T01:00:00Z", "30 Des 2025, 08.00"],
    ])("%s → %s", (iso, expected) => {
      expect(formatRelativeTime(iso, now)).toBe(expected);
    });

    it("kosong menjadi tanda strip", () => {
      expect(formatRelativeTime(null, now)).toBe("–");
    });
  });

  it("hari & bulan berjalan memakai WIB, bukan zona perangkat", () => {
    // 31 Des 2026 18.30 UTC = 1 Jan 2027 01.30 WIB
    const now = new Date("2026-12-31T18:30:00Z");
    expect(todayJakarta(now)).toBe("2027-01-01");
    expect(currentMonthJakarta(now)).toBe("2027-01");
  });
});
