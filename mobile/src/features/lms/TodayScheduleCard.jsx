// Kartu "Jadwal hari ini" di Beranda siswa. Tersembunyi bila sekolah tidak
// mengumumkan fitur lms_schedule untuk siswa.
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import { AppText, Button, Card, Skeleton } from "../../ui";
import { CalendarClock } from "../../ui/icons";
import { useHasFeature } from "../school/features";
import { useGetScheduleQuery } from "./api";
import { scheduleDay } from "./lmsFormat";
import ScheduleList from "./ScheduleList";
import { useNowMinutes } from "./useNowMinutes";

export default function TodayScheduleCard() {
  const has = useHasFeature();
  const enabled = has("lms_schedule");
  const { data, error, isLoading } = useGetScheduleQuery(undefined, { skip: !enabled });
  const nowMinutes = useNowMinutes();

  if (!enabled) return null;
  if (isLoading) return <Skeleton lines={3} />;
  if (error && !data) return null; // kartu pendukung: error tidak menutupi Beranda
  if (data?.notice) return null;

  const today = scheduleDay(data);
  const entries = today?.entries ?? [];

  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <CalendarClock size={20} color={colors.navy} />
        <AppText variant="heading" style={styles.title}>
          Jadwal hari ini
        </AppText>
      </View>
      {entries.length === 0 ? (
        <AppText variant="body" tone="muted">
          Tidak ada pelajaran hari ini.
        </AppText>
      ) : (
        <ScheduleList entries={entries} nowMinutes={nowMinutes} />
      )}
      <Button
        title="Lihat jadwal lengkap"
        variant="text"
        onPress={() => router.push("/menu/schedule", { withAnchor: true })}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs, paddingBottom: spacing.xs },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1 },
});
