// Jadwal Pelajaran (siswa): jadwal kelas per hari, setara kartu jadwal di
// dashboard siswa website. Hari ini terpilih saat layar dibuka.
import { useState } from "react";
import { StyleSheet } from "react-native";

import { spacing } from "../../theme/tokens";
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  SegmentedSwitch,
  Skeleton,
} from "../../ui";
import { useGetScheduleQuery } from "./api";
import { scheduleDay } from "./lmsFormat";
import ScheduleList from "./ScheduleList";
import { useNowMinutes } from "./useNowMinutes";

export default function ScheduleScreen() {
  const { data, error, isLoading, isFetching, refetch } = useGetScheduleQuery();
  const [picked, setPicked] = useState(null);
  const nowMinutes = useNowMinutes();

  const days = data?.days ?? [];
  const fallback = days.some((d) => d.day === data?.today) ? data.today : days[0]?.day;
  const activeDay = picked ?? fallback;
  const day = scheduleDay(data, activeDay);
  const isToday = activeDay === data?.today;

  let body;
  if (isLoading) {
    body = <Skeleton lines={6} />;
  } else if (error && !data) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (data?.notice) {
    body = <InlineAlert tone="info" message={data.notice} />;
  } else if (days.length === 0) {
    body = (
      <EmptyState
        title="Jadwal belum tersedia"
        message="Sekolah belum menyusun jadwal pelajaran untuk kelasmu."
      />
    );
  } else {
    body = (
      <>
        <SegmentedSwitch
          options={days.map((d) => ({ key: String(d.day), label: d.day_name.slice(0, 3) }))}
          value={String(activeDay)}
          onChange={(key) => setPicked(Number(key))}
        />
        <AppText variant="heading">
          {day?.day_name}
          {isToday ? " (hari ini)" : ""}
        </AppText>
        {day?.entries?.length ? (
          <Card style={styles.card}>
            <ScheduleList entries={day.entries} nowMinutes={isToday ? nowMinutes : null} />
          </Card>
        ) : (
          <EmptyState title="Tidak ada pelajaran" message="Tidak ada jadwal pelajaran di hari ini." />
        )}
      </>
    );
  }

  return (
    <Screen edges={["left", "right"]} onRefresh={refetch} refreshing={isFetching && Boolean(data)}>
      {data?.class_name ? (
        <AppText variant="body" tone="muted">
          Kelas {data.class_name}
          {data.periode_name ? ` · ${data.periode_name}` : ""}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { paddingVertical: spacing.xs },
});
