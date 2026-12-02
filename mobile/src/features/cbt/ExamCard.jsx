// Satu ujian CBT: nama, mapel, jadwal, durasi, status, nilai, dan tombol
// mengerjakan untuk ujian yang sedang dibuka: di aplikasi bila server
// mengumumkan student:cbt_take (§4.7), selain itu di website sekolah.
import { router } from "expo-router";
import { Linking, StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";

import { colors, spacing } from "../../theme/tokens";
import { AppText, Button, Card, StatusBadge } from "../../ui";
import { ExternalLink, LogIn } from "../../ui/icons";
import { resolveSchoolUrl } from "../school/appInfo";
import { useHasFeature } from "../school/features";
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
 * Tombol mengerjakan ujian: layar ujian aplikasi (/exam) bila sekolah
 * mendukung, selain itu website sekolah di browser.
 * @param {string} [webPath]  data.web_path dari GET /api/cbt/mobile/exams
 */
export function useStartExam(webPath) {
  const has = useHasFeature();
  const openWebsite = useOpenExamWebsite(webPath);
  const inApp = has("cbt_take");
  const start = (exam) => {
    if (!inApp) return openWebsite();
    return router.push({ pathname: "/exam", params: { id: String(exam.id), name: exam.name ?? "" } });
  };
  return { inApp, start };
}

/**
 * @param {object} props
 * @param {object} props.exam
 * @param {(exam: object) => void} [props.onStart]  tampilkan tombol mengerjakan
 * @param {boolean} [props.inApp]  dikerjakan di aplikasi (bukan website)
 * @param {boolean} [props.compact]  tanpa guru/jenis bank (kartu Beranda)
 */
export default function ExamCard({ exam, onStart, inApp = false, compact = false }) {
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
      {onStart && canTakeExam(exam) ? (
        <Button
          title={startLabel(resume, inApp)}
          icon={inApp ? LogIn : ExternalLink}
          onPress={() => onStart(exam)}
          block
        />
      ) : null}
    </Card>
  );
}

function startLabel(resume, inApp) {
  if (inApp) return resume ? "Lanjutkan ujian" : "Mulai ujian";
  return resume ? "Lanjutkan di website" : "Kerjakan di website";
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, alignItems: "stretch" },
  top: { flexDirection: "row", gap: spacing.md, alignItems: "flex-start" },
  title: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 15 },
  score: { alignItems: "flex-end" },
});
