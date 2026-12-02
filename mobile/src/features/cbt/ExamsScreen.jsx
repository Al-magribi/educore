// Ujian (CBT) siswa: jadwal ujian, status pengerjaan, dan nilai, setara menu
// CBT → Jadwal Ujian di website. Ujian dikerjakan di aplikasi bila sekolah
// mendukung (student:cbt_take, §4.7), selain itu di website sekolah.
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { spacing } from "../../theme/tokens";
import {
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  SegmentedSwitch,
  Skeleton,
} from "../../ui";
import { useGetExamsQuery } from "./api";
import ExamCard, { useStartExam } from "./ExamCard";
import { groupExams } from "./examFormat";

const TABS = [
  { key: "active", label: "Dibuka", empty: "Tidak ada ujian yang sedang dibuka." },
  { key: "upcoming", label: "Mendatang", empty: "Belum ada ujian terjadwal." },
  { key: "finished", label: "Riwayat", empty: "Belum ada ujian yang pernah kamu ikuti." },
];

export default function ExamsScreen() {
  const { data, error, isLoading, isFetching, refetch } = useGetExamsQuery();
  const groups = groupExams(data?.exams);
  // Tab awal: berlangsung bila ada, lalu akan datang.
  const initial = groups.active.length ? "active" : groups.upcoming.length ? "upcoming" : "finished";
  const [picked, setPicked] = useState(null);
  // "Mendatang" hanya bila server mengirim ujian terjadwal (CBT saat ini dibuka-tutup pengawas).
  const tabs = TABS.filter((t) => t.key !== "upcoming" || groups.upcoming.length > 0);
  const tab = tabs.find((t) => t.key === (picked ?? initial)) ?? tabs[0];
  const { inApp, start } = useStartExam(data?.web_path);

  let body;
  if (isLoading) {
    body = <Skeleton lines={6} />;
  } else if (error && !data) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (data?.notice) {
    body = <InlineAlert tone="info" message={data.notice} />;
  } else {
    const list = groups[tab.key];
    body = (
      <>
        <SegmentedSwitch
          options={tabs.map((t) => ({
            key: t.key,
            label: groups[t.key].length ? `${t.label} (${groups[t.key].length})` : t.label,
          }))}
          value={tab.key}
          onChange={setPicked}
        />
        {tab.key === "active" && list.length > 0 ? (
          <InlineAlert
            tone="info"
            message={
              inApp
                ? "Siapkan token dari pengawas. Selama ujian, membuka notifikasi, aplikasi lain, atau layar terpisah dihitung keluar ujian."
                : "Ujian dikerjakan di website sekolah. Siapkan token dari pengawas, lalu masuk dengan akun yang sama."
            }
          />
        ) : null}
        {list.length === 0 ? (
          <EmptyState title={tab.empty} message="Tarik ke bawah untuk memperbarui." />
        ) : (
          <View style={styles.list}>
            {list.map((exam) => (
              <ExamCard key={exam.id} exam={exam} onStart={start} inApp={inApp} />
            ))}
          </View>
        )}
      </>
    );
  }

  return (
    <Screen edges={["left", "right"]} onRefresh={refetch} refreshing={isFetching && Boolean(data)}>
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
});
