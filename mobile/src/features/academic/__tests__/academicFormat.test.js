import {
  formatPercent,
  formatReportMonth,
  formatScore,
  neighborMonths,
  subjectHasData,
} from "../academicFormat";

const MONTHS = [7, 8, 9, 10, 11, 12, 1, 2, 3, 4, 5, 6].map((month) => ({ month }));

const emptySubject = {
  attendance: { meetings: 0 },
  attitude: { average: null },
  formative: { entries: [] },
  summative: { entries: [] },
};

describe("academicFormat", () => {
  it("memformat nilai dengan koma desimal Indonesia", () => {
    expect(formatScore(82.5)).toBe("82,5");
    expect(formatScore(90)).toBe("90");
    expect(formatScore(null)).toBe("–");
    expect(formatPercent(75)).toBe("75%");
    expect(formatPercent(null)).toBe("–");
  });

  it("memberi nama bulan rapor", () => {
    expect(formatReportMonth(10, 2026)).toBe("Oktober 2026");
    expect(formatReportMonth(1)).toBe("Januari");
    expect(formatReportMonth(13, 2026)).toBe("");
  });

  it("mencari bulan sebelum/sesudah dalam tahun ajaran", () => {
    expect(neighborMonths(MONTHS, 7)).toEqual({ prev: null, next: 8 });
    expect(neighborMonths(MONTHS, 12)).toEqual({ prev: 11, next: 1 });
    expect(neighborMonths(MONTHS, 6)).toEqual({ prev: 5, next: null });
    expect(neighborMonths([], 6)).toEqual({ prev: null, next: null });
  });

  it("mengenali mapel tanpa data", () => {
    expect(subjectHasData(emptySubject)).toBe(false);
    expect(subjectHasData({ ...emptySubject, attendance: { meetings: 2 } })).toBe(true);
    expect(
      subjectHasData({ ...emptySubject, summative: { entries: [{ final: 80 }] } }),
    ).toBe(true);
  });
});
