// Beranda: absensi hari ini (+ ringkasan bulan untuk siswa). Orang tua memilih
// anak lewat ChildSwitcher (docs/RANCANGAN.md §3.3).
import { router } from "expo-router";
import { CalendarCheck } from "../../ui/icons";
import { StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";

import { spacing } from "../../theme/tokens";
import {
  AttendanceSummary,
  AttendanceTodayCard,
  Button,
  ChildSwitcher,
  EmptyState,
  ErrorState,
  Screen,
  ScreenHeader,
  Skeleton,
} from "../../ui";
import { useChildren } from "../attendance/useChildren";
import { selectUser } from "../auth/sessionSlice";
import PushPermissionCard from "../notifications/PushPermissionCard";
import { selectSchool } from "../school/schoolSlice";

const firstName = (name) => String(name ?? "").trim().split(/\s+/)[0];

export default function HomeScreen() {
  const user = useSelector(selectUser);
  const { school, host } = useSelector(selectSchool);
  const { home, isParent, children, students, selected, select } = useChildren();
  const { data, error, isLoading, isFetching, refetch } = home;

  const name = firstName(user?.full_name ?? data?.student?.full_name);
  const header = (
    <ScreenHeader title={name ? `Halo, ${name}` : "Beranda"} subtitle={school?.name ?? host} />
  );

  const openAttendance = () => router.navigate("/attendance");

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
        title="Belum ada anak yang terhubung"
        message="Hubungi sekolah untuk menghubungkan data anak ke akun ini."
      />
    );
  } else if (isParent) {
    const today = children.find((c) => c.student.id === selected?.id)?.today;
    content = (
      <>
        <ChildSwitcher students={students} selectedId={selected?.id} onSelect={select} />
        <AttendanceTodayCard item={today} title={selected?.full_name} />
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
        <AttendanceSummary summary={data.month_summary} />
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
    <Screen onRefresh={refetch} refreshing={isFetching && !isLoading}>
      {header}
      <View style={styles.section}>
        <PushPermissionCard mode="prompt" />
        {content}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.lg },
});
