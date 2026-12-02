// Kartu ujian di Beranda siswa: ujian yang sedang berlangsung lalu yang
// terdekat (maks. 3). Tersembunyi bila tidak ada ujian aktif/mendatang atau
// sekolah tidak mengumumkan fitur cbt_exams untuk siswa.
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import { AppText, Button, Skeleton } from "../../ui";
import { ClipboardList } from "../../ui/icons";
import { useHasFeature } from "../school/features";
import { useGetExamsQuery } from "./api";
import ExamCard, { useOpenExamWebsite } from "./ExamCard";
import { groupExams } from "./examFormat";

const LIMIT = 3;

export default function UpcomingExamsCard() {
  const has = useHasFeature();
  const enabled = has("cbt_exams");
  const { data, isLoading } = useGetExamsQuery(undefined, { skip: !enabled });
  const openWebsite = useOpenExamWebsite(data?.web_path);

  if (!enabled) return null;
  if (isLoading) return <Skeleton lines={2} />;
  if (!data || data.notice) return null;

  const { active, upcoming } = groupExams(data.exams);
  const list = [...active, ...upcoming].slice(0, LIMIT);
  if (list.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <ClipboardList size={20} color={colors.navy} />
        <AppText variant="heading" style={styles.title}>
          {active.length ? "Ujian berlangsung" : "Ujian mendatang"}
        </AppText>
      </View>
      {list.map((exam) => (
        <ExamCard key={exam.id} exam={exam} onOpenWebsite={openWebsite} compact />
      ))}
      <Button
        title="Lihat semua ujian"
        variant="text"
        onPress={() => router.push("/menu/exams", { withAnchor: true })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.sm },
  head: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1 },
});
