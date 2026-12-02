import { render, screen } from "@testing-library/react-native";

import ScheduleList from "../../lms/ScheduleList";
import StudentHeroCard from "../StudentHeroCard";

it("kartu identitas siswa: nama, kelas, NIS", async () => {
  await render(
    <StudentHeroCard student={{ full_name: "AHMAD FAUZI", class_name: "XI IPA 1", nis: "2024001" }} />,
  );
  expect(screen.getByText("Ahmad Fauzi")).toBeTruthy();
  expect(screen.getByText("AF")).toBeTruthy();
  expect(screen.getByText("Kelas XI IPA 1 · NIS 2024001")).toBeTruthy();
});

it("jadwal hari ini menandai pelajaran yang berlangsung", async () => {
  const entries = [
    { id: 1, start_time: "07:00:00", end_time: "07:45:00", subject_name: "Matematika", teacher_name: "Pak Budi" },
    { id: 2, start_time: "07:45:00", end_time: "08:30:00", subject_name: "IPA", teacher_name: null },
    { id: 3, start_time: "08:30:00", end_time: "09:15:00", subject_name: "IPS", teacher_name: null },
  ];
  await render(<ScheduleList entries={entries} nowMinutes={8 * 60} />);
  expect(screen.getByText("07.45–08.30")).toBeTruthy();
  expect(screen.getByText("Sedang berlangsung")).toBeTruthy();
  expect(screen.getByText("Berikutnya")).toBeTruthy();
});

it("jadwal hari lain tanpa penanda", async () => {
  await render(
    <ScheduleList
      entries={[{ id: 1, start_time: "07:00", end_time: "07:45", subject_name: "PJOK" }]}
      nowMinutes={null}
    />,
  );
  expect(screen.queryByText("Sedang berlangsung")).toBeNull();
  expect(screen.queryByText("Berikutnya")).toBeNull();
});
