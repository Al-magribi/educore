import {
  canTakeExam,
  examBadge,
  formatExamScore,
  formatExamWindow,
  groupExams,
} from "../examFormat";

const exam = (overrides) => ({
  id: 1,
  status: "active",
  attempt_status: "not_started",
  start_at: "2026-12-01T07:30:00+07:00",
  end_at: "2026-12-01T09:00:00+07:00",
  ...overrides,
});

describe("examBadge", () => {
  it("mendahulukan status pengerjaan siswa", () => {
    expect(examBadge(exam({ attempt_status: "submitted" })).label).toBe("Sudah dikerjakan");
    expect(examBadge(exam({ attempt_status: "in_progress" })).label).toBe("Sedang dikerjakan");
    expect(examBadge(exam({ status: "finished", attempt_status: "in_progress" })).label).toBe(
      "Waktu habis",
    );
    expect(examBadge(exam({ status: "finished" }))).toMatchObject({
      label: "Tidak mengikuti",
      tone: "danger",
    });
    expect(examBadge(exam({ status: "upcoming" })).label).toBe("Akan datang");
    expect(examBadge(exam())).toMatchObject({ label: "Dibuka", tone: "success" });
    expect(examBadge(exam({ attempt_status: "blocked" }))).toMatchObject({
      label: "Dihentikan pengawas",
      tone: "danger",
    });
    expect(examBadge(exam({ status: "baru" })).tone).toBe("neutral");
  });

  it("hanya ujian berlangsung yang belum dikumpulkan bisa dikerjakan", () => {
    expect(canTakeExam(exam())).toBe(true);
    expect(canTakeExam(exam({ attempt_status: "in_progress" }))).toBe(true);
    expect(canTakeExam(exam({ attempt_status: "submitted" }))).toBe(false);
    expect(canTakeExam(exam({ attempt_status: "blocked" }))).toBe(false);
    expect(canTakeExam(exam({ status: "upcoming" }))).toBe(false);
  });
});

it("groupExams mengurutkan per kelompok", () => {
  const groups = groupExams([
    exam({ id: 1, status: "upcoming", start_at: "2026-12-05T07:00:00+07:00" }),
    exam({ id: 2, status: "upcoming", start_at: "2026-12-03T07:00:00+07:00" }),
    exam({ id: 3, status: "finished", end_at: "2026-11-20T09:00:00+07:00" }),
    exam({ id: 4, status: "finished", end_at: "2026-11-25T09:00:00+07:00" }),
    exam({ id: 5 }),
  ]);
  expect(groups.active.map((e) => e.id)).toEqual([5]);
  expect(groups.upcoming.map((e) => e.id)).toEqual([2, 1]);
  expect(groups.finished.map((e) => e.id)).toEqual([4, 3]);
});

describe("formatExamWindow", () => {
  it("satu hari dan beda hari", () => {
    expect(formatExamWindow("2026-12-01T07:30:00+07:00", "2026-12-01T09:00:00+07:00")).toBe(
      "Selasa, 1 Desember 2026 · 07.30–09.00",
    );
    expect(formatExamWindow("2026-12-01T07:30:00+07:00", "2026-12-02T09:00:00+07:00")).toBe(
      "Selasa, 1 Desember 07.30 – Rabu, 2 Desember 09.00",
    );
    expect(formatExamWindow(null, null)).toBeNull();
  });
});

it("formatExamScore", () => {
  expect(formatExamScore(87.5)).toBe("87,5");
  expect(formatExamScore(null)).toBeNull();
  expect(formatExamScore("abc")).toBeNull();
});
