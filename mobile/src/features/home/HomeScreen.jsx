// Beranda (docs/RANCANGAN.md §3.3).
// Siswa: kartu identitas, absensi hari ini, ujian berlangsung/mendatang, jadwal
// hari ini, lalu ringkasan kehadiran, tabungan, kas kelas, hafalan, dan poin.
// Orang tua: memilih anak lewat ChildSwitcher, lalu absensi hari ini dan
// ringkasan kehadiran, tagihan, tabungan, hafalan, dan poin anak itu.
import { router } from "expo-router";
import { CalendarCheck } from "../../ui/icons";
import { StyleSheet, View } from "react-native";
import { useDispatch, useSelector } from "react-redux";

import { api } from "../../api/api";

import { spacing } from "../../theme/tokens";
import {
  AttendanceTodayCard,
  Button,
  ChildSwitcher,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Skeleton,
  displayName,
} from "../../ui";
import { useChildren } from "../attendance/useChildren";
import { selectUser } from "../auth/sessionSlice";
import PushPermissionCard from "../notifications/PushPermissionCard";
import CurrentSchoolLogo from "../school/CurrentSchoolLogo";
import UpcomingExamsCard from "../cbt/UpcomingExamsCard";
import TodayScheduleCard from "../lms/TodayScheduleCard";
import ChildSummary from "./ChildSummary";
import StudentHeroCard from "./StudentHeroCard";
import { selectSchool } from "../school/schoolSlice";

const firstName = (name) => displayName(name).split(/\s+/)[0];

export default function HomeScreen() {
  const dispatch = useDispatch();
  const user = useSelector(selectUser);
  const { school, host } = useSelector(selectSchool);
  const { home, isParent, children, students, selected, select } = useChildren();
  const { data, error, isLoading, isFetching, refetch } = home;

  const name = firstName(user?.full_name ?? data?.student?.full_name);
  const header = (
    <ScreenHeader
      title={name ? `Halo, ${name}` : "Beranda"}
      subtitle={school?.name ?? host}
      leading={<CurrentSchoolLogo size={48} />}
    />
  );

  // Tarik ke bawah: muat ulang /home dan semua kartu ringkasan.
  const refresh = () => {
    dispatch(
      api.util.invalidateTags([
        "Attendance",
        "Bills",
        "Savings",
        "ClassCash",
        "Tahfiz",
        "Points",
        "Schedule",
        "Exams",
      ]),
    );
    refetch();
  };

  const openAttendance = () => router.push("/menu/attendance", { withAnchor: true });

  let content;
  if (isLoading) {
    content = (
      <>
        <Skeleton lines={3} />
        <Skeleton lines={2} />
      </>
    );
  } else if (error && !data) {
    content = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (isParent && children.length === 0) {
    content = (
      <EmptyState
        title="Belum ada anak di tahun ajaran ini"
        message="Anak yang terhubung ke akun ini belum terdaftar di kelas pada tahun ajaran aktif. Hubungi sekolah bila ini keliru."
      />
    );
  } else if (isParent) {
    const today = children.find((c) => c.student.id === selected?.id)?.today;
    content = (
      <>
        <ChildSwitcher students={students} selectedId={selected?.id} onSelect={select} />
        <AttendanceTodayCard item={today} title={displayName(selected?.full_name)} />
        {selected ? <ChildSummary studentId={selected.id} /> : null}
        <Button
          title={`Lihat riwayat absensi ${firstName(selected?.full_name)}`}
          variant="secondary"
          icon={CalendarCheck}
          onPress={openAttendance}
          block
        />
      </>
    );
  } else if (data) {
    content = (
      <>
        <AttendanceTodayCard item={data.today} />
        <UpcomingExamsCard />
        <TodayScheduleCard />
        {data.student ? <ChildSummary studentId={data.student.id} isStudent /> : null}
        <Button
          title="Lihat riwayat absensi"
          variant="secondary"
          icon={CalendarCheck}
          onPress={openAttendance}
          block
        />
      </>
    );
  }

  return (
    <Screen onRefresh={refresh} refreshing={isFetching && !isLoading}>
      {header}
      <View style={styles.section}>
        {data?.role === "student" ? <StudentHeroCard student={data.student} /> : null}
        <PushPermissionCard mode="prompt" />
        {content}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.lg },
});
