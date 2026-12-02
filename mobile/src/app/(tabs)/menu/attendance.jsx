// Absensi (di dalam tab Menu). Parameter opsional dari notifikasi: ?student_id=101&date=2026-11-28
import { useLocalSearchParams } from "expo-router";

import AttendanceScreen from "../../../features/attendance/AttendanceScreen";

export default function AttendanceRoute() {
  const { student_id: studentId, date } = useLocalSearchParams();
  const id = Number(studentId);
  return (
    <AttendanceScreen
      focus={{
        studentId: Number.isInteger(id) && id > 0 ? id : undefined,
        date: typeof date === "string" ? date : undefined,
      }}
    />
  );
}
