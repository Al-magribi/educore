// Ringkasan absensi sebulan: persentase kehadiran + jumlah per status.
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../theme/tokens";
import AppText from "./AppText";
import Card from "./Card";

const ITEMS = [
  { key: "hadir", label: "Hadir", color: colors.successText },
  { key: "terlambat", label: "Terlambat", color: colors.warningText },
  { key: "izin", label: "Izin", color: colors.warningText },
  { key: "sakit", label: "Sakit", color: colors.navy },
  { key: "alpa", label: "Alpa", color: colors.dangerText },
];

/** Persentase hadir (tepat waktu + terlambat) dari hari sekolah yang sudah lewat. */
export function attendanceRate(summary) {
  if (!summary) return null;
  const present = (summary.hadir ?? 0) + (summary.terlambat ?? 0);
  const days = (summary.school_days ?? 0) - (summary.belum_absen ?? 0);
  if (days <= 0) return null;
  return Math.round((present / days) * 100);
}

export default function AttendanceSummary({ summary, title = "Ringkasan bulan ini", style }) {
  const rate = attendanceRate(summary);
  return (
    <Card style={[styles.card, style]}>
      <View style={styles.header}>
        <AppText variant="heading" style={styles.flex}>
          {title}
        </AppText>
        {rate !== null ? (
          <AppText variant="label" tone="primary">
            Kehadiran {rate}%
          </AppText>
        ) : null}
      </View>
      <View style={styles.grid}>
        {ITEMS.map(({ key, label, color }) => (
          <View
            key={key}
            style={styles.cell}
            accessible
            accessibilityLabel={`${label} ${summary?.[key] ?? 0} hari`}
          >
            <AppText variant="title" style={{ color }}>
              {summary?.[key] ?? 0}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {label}
            </AppText>
          </View>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  header: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  flex: { flex: 1 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  cell: {
    flexGrow: 1,
    flexBasis: "30%",
    minWidth: 88,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
  },
});
