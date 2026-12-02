import {
  formatTimeRange,
  jakartaMinutes,
  markScheduleEntries,
  scheduleDay,
  stripHtml,
  subjectContentLabel,
  timeToMinutes,
} from "../lmsFormat";

describe("stripHtml", () => {
  it("mengubah HTML editor menjadi teks biasa", () => {
    expect(stripHtml("<p>Halo&nbsp;<b>siswa</b></p><p>Baris 2<br/>Baris 3</p>")).toBe(
      "Halo siswa\nBaris 2\nBaris 3",
    );
    expect(stripHtml("<ul><li>Satu</li><li>Dua</li></ul>")).toBe("• Satu\n• Dua");
    expect(stripHtml("A &amp; B &lt;C&gt;")).toBe("A & B <C>");
    expect(stripHtml(null)).toBe("");
  });
});

describe("jadwal", () => {
  const entries = [
    { id: 1, start_time: "07:00", end_time: "07:45" },
    { id: 2, start_time: "07:45:00", end_time: "08:30:00" },
    { id: 3, start_time: "08:30", end_time: "09:15" },
    { id: 4, start_time: "09:30", end_time: "10:15" },
  ];

  it("jam ke menit dan rentang jam", () => {
    expect(timeToMinutes("07:45:00")).toBe(465);
    expect(timeToMinutes("x")).toBeNull();
    expect(formatTimeRange("7:00", "07:45:00")).toBe("07.00–07.45");
  });

  it("menandai pelajaran selesai, sekarang, dan berikutnya", () => {
    const states = markScheduleEntries(entries, 8 * 60).map((e) => e.state);
    expect(states).toEqual(["done", "now", "next", "later"]);
    expect(markScheduleEntries(entries, 6 * 60).map((e) => e.state)).toEqual([
      "next",
      "later",
      "later",
      "later",
    ]);
    expect(markScheduleEntries(entries, 11 * 60).every((e) => e.state === "done")).toBe(true);
  });

  it("memilih hari dari respons", () => {
    const data = { today: 2, days: [{ day: 1 }, { day: 2, day_name: "Selasa" }] };
    expect(scheduleDay(data).day_name).toBe("Selasa");
    expect(scheduleDay(data, 6)).toBeNull();
  });

  it("menit sekarang di Jakarta", () => {
    expect(jakartaMinutes(new Date("2026-12-01T00:30:00Z"))).toBe(7 * 60 + 30);
    expect(jakartaMinutes(new Date("2026-12-01T20:00:00Z"))).toBe(3 * 60);
  });
});

it("label jumlah materi", () => {
  expect(subjectContentLabel({ chapter_count: 3, content_count: 8 })).toBe("3 bab · 8 materi");
  expect(subjectContentLabel({})).toBe("Belum ada materi");
});
