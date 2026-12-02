// Satu ujian CBT: nama, mapel, jadwal, durasi, status, nilai, dan tombol ke
// website untuk ujian yang sedang berlangsung.
import { Linking, StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";

import { colors, spacing } from "../../theme/tokens";
import { AppText, Button, Card, StatusBadge } from "../../ui";
import { ExternalLink } from "../../ui/icons";
import { resolveSchoolUrl } from "../school/appInfo";
import { canTakeExam, examBadge, formatExamScore, formatExamWindow } from "./examFormat";

export const DEFAULT_EXAM_WEB_PATH = "/siswa/jadwal-ujian";

/** Buka halaman ujian website sekolah di browser. */
export function useOpenExamWebsite(webPath) {
  const baseUrl = useSelector((state) => state.school.baseUrl);
  return () => {
    const url = resolveSchoolUrl(baseUrl, webPath || DEFAULT_EXAM_WEB_PATH);
    if (url) Linking.openURL(url).catch(() => {});
  };
}

/**
 * @param {object} props
 * @param {object} props.exam
 * @param {() => void} [props.onOpenWebsite]  tampilkan tombol "Kerjakan di website"
 * @param {boolean} [props.compact]  tanpa guru/jenis bank (kartu Beranda)
 */
export default function ExamCard({ exam, onOpenWebsite, compact = false }) {
  const badge = examBadge(exam);
  const score = formatExamScore(exam.score);
  const meta = compact
    ? [exam.subject_name]
    : [exam.subject_name, exam.teacher_name, exam.bank_type];
  const resume = exam.attempt_status === "in_progress";
  const timing = [
    formatExamWindow(exam.start_at, exam.end_at),
    exam.duration_minutes ? `Durasi ${exam.duration_minutes} menit` : null,
  ].filter(Boolean);

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <View style={styles.title}>
          <AppText variant="label" style={styles.name}>
            {exam.name}
          </AppText>
          <AppText variant="caption" tone="muted">
            {meta.filter(Boolean).join(" · ") || "Mata pelajaran belum tersedia"}
          </AppText>
        </View>
        {score !== null ? (
          <View style={styles.score} accessible accessibilityLabel={`Nilai ${score}`}>
            <AppText variant="caption" tone="muted">
              Nilai
            </AppText>
            <AppText variant="heading">{score}</AppText>
          </View>
        ) : null}
      </View>
      {timing.length ? (
        <AppText variant="caption" tone="muted">
          {timing.join(" · ")}
        </AppText>
      ) : null}
      <StatusBadge label={badge.label} tone={badge.tone} />
      {onOpenWebsite && canTakeExam(exam) ? (
        <Button
          title={resume ? "Lanjutkan di website" : "Kerjakan di website"}
          icon={ExternalLink}
          onPress={onOpenWebsite}
          block
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, alignItems: "stretch" },
  top: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  title: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 15 },
  score: { alignItems: "flex-end" },
});
