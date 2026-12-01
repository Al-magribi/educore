import { render, screen } from "@testing-library/react-native";

import { AttendanceSummary, AttendanceTodayCard, ChildSwitcher, attendanceRate } from "../../ui";
import { describeAttendance } from "../../ui/AttendanceTodayCard";
import childReducer, { childSelected, pickChild } from "../attendance/childSlice";
import { sessionExpired } from "../auth/sessionSlice";
import { markReadInPages } from "../notifications/api";
import schoolReducer, {
  schoolBlocked,
  schoolInfoUpdated,
  schoolSelected,
} from "../school/schoolSlice";

const STUDENTS = [
  { id: 101, full_name: "Ahmad Fauzi", class_name: "XI IPA 1" },
  { id: 102, full_name: "Siti Aminah", class_name: "X IPS 2" },
];

describe("childSlice", () => {
  it("memilih anak dan reset saat sesi berakhir", () => {
    const selected = childReducer(undefined, childSelected(102));
    expect(selected.selectedId).toBe(102);
    expect(childReducer(selected, sessionExpired()).selectedId).toBeNull();
  });

  it("pickChild jatuh ke anak pertama bila pilihan tidak ada", () => {
    expect(pickChild(STUDENTS, 102).id).toBe(102);
    expect(pickChild(STUDENTS, 999).id).toBe(101);
    expect(pickChild([], 101)).toBeNull();
  });
});

describe("schoolSlice: blokir & info terbaru", () => {
  const selected = schoolReducer(
    undefined,
    schoolSelected({ host: "s.id", baseUrl: "https://s.id", school: { name: "Lama" } }),
  );

  it("blokir lalu info terbaru membuka blokir", () => {
    const blocked = schoolReducer(
      selected,
      schoolBlocked({ reason: "update_required", message: "Perbarui" }),
    );
    expect(blocked.blocked.reason).toBe("update_required");
    const updated = schoolReducer(
      blocked,
      schoolInfoUpdated({ school: { name: "Baru" }, features: ["x"], apiVersion: 2 }),
    );
    expect(updated).toMatchObject({ blocked: null, school: { name: "Baru" }, features: ["x"] });
    expect(updated.baseUrl).toBe("https://s.id");
  });
});

describe("markReadInPages", () => {
  const pages = () => [
    { unread_count: 3, items: [{ id: 3, read_at: null }, { id: 2, read_at: null }] },
    { unread_count: 3, items: [{ id: 1, read_at: null }, { id: 0, read_at: "x" }] },
  ];

  it("sebagian id", () => {
    const p = pages();
    expect(markReadInPages(p, { ids: [2, 1] }, "now")).toBe(2);
    expect(p[0].items[1].read_at).toBe("now");
    expect(p[0].items[0].read_at).toBeNull();
    expect(p.map((x) => x.unread_count)).toEqual([1, 1]);
  });

  it("semua", () => {
    const p = pages();
    markReadInPages(p, { all: true }, "now");
    expect(p.flatMap((x) => x.items).every((i) => i.read_at)).toBe(true);
    expect(p.map((x) => x.unread_count)).toEqual([0, 0]);
  });
});

describe("describeAttendance", () => {
  it.each([
    [{ status: "terlambat", late_minutes: 21 }, "Terlambat 21 menit"],
    [{ status: "hadir", checkout_at: null }, "Belum scan pulang"],
    [{ status: "hadir", checkout_at: "2026-11-28T15:05:00+07:00" }, null],
    [{ status: "belum_absen" }, "Belum ada scan datang hari ini"],
    [{ status: "izin", note: "Acara keluarga" }, "Acara keluarga"],
  ])("%j", (item, expected) => {
    expect(describeAttendance(item)).toBe(expected);
  });
});

describe("attendanceRate", () => {
  it("menghitung hadir + terlambat dari hari sekolah yang lewat", () => {
    expect(
      attendanceRate({ hadir: 18, terlambat: 2, alpa: 1, izin: 0, school_days: 22, belum_absen: 1 }),
    ).toBe(95);
    expect(attendanceRate({ school_days: 0 })).toBeNull();
  });
});

describe("komponen absensi", () => {
  it("AttendanceTodayCard menampilkan jam & status", async () => {
    await render(
      <AttendanceTodayCard
        title="Ahmad Fauzi"
        item={{
          date: "2026-11-27",
          status: "terlambat",
          late_minutes: 21,
          checkin_at: "2026-11-27T07:21:00+07:00",
          checkout_at: null,
          note: null,
        }}
      />,
    );
    expect(screen.getByText("Ahmad Fauzi")).toBeTruthy();
    expect(screen.getByText("Jumat, 27 November 2026")).toBeTruthy();
    expect(screen.getByLabelText("Datang 07.21")).toBeTruthy();
    expect(screen.getByLabelText("Pulang belum ada")).toBeTruthy();
    expect(screen.getByText("Terlambat 21 menit")).toBeTruthy();
  });

  it("ChildSwitcher tersembunyi bila hanya 1 anak", async () => {
    await render(<ChildSwitcher students={[STUDENTS[0]]} selectedId={101} onSelect={() => {}} />);
    expect(screen.queryByText("Ahmad Fauzi")).toBeNull();
  });

  it("ChildSwitcher menandai anak terpilih", async () => {
    const onSelect = jest.fn();
    await render(<ChildSwitcher students={STUDENTS} selectedId={102} onSelect={onSelect} />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs).toHaveLength(2);
    expect(tabs[1].props.accessibilityState).toMatchObject({ selected: true });
  });

  it("AttendanceSummary menampilkan persentase", async () => {
    await render(
      <AttendanceSummary
        summary={{ hadir: 19, terlambat: 1, izin: 0, sakit: 0, alpa: 0, school_days: 20, belum_absen: 0 }}
      />,
    );
    expect(screen.getByText("Kehadiran 100%")).toBeTruthy();
    expect(screen.getByLabelText("Hadir 19 hari")).toBeTruthy();
  });
});
