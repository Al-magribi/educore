// Daftar jam pelajaran satu hari. Dipakai kartu Beranda dan layar Jadwal.
// Penanda "Sedang berlangsung"/"Berikutnya" hanya untuk hari ini.
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../../theme/tokens";
import { AppText, StatusBadge } from "../../ui";
import { formatTimeRange, markScheduleEntries } from "./lmsFormat";

const STATE_BADGE = {
  now: { label: "Sedang berlangsung", tone: "success" },
  next: { label: "Berikutnya", tone: "info" },
};

/**
 * @param {object} props
 * @param {object[]} props.entries
 * @param {number|null} [props.nowMinutes]  isi untuk hari ini; null = tanpa penanda
 */
export default function ScheduleList({ entries, nowMinutes = null }) {
  const items =
    nowMinutes === null
      ? entries.map((entry) => ({ ...entry, state: "later" }))
      : markScheduleEntries(entries, nowMinutes);

  return (
    <View>
      {items.map((entry, index) => {
        const badge = STATE_BADGE[entry.state];
        const done = entry.state === "done";
        return (
          <View
            key={entry.id ?? index}
            style={[styles.row, index > 0 && styles.divider]}
            accessible
            accessibilityLabel={[
              formatTimeRange(entry.start_time, entry.end_time),
              entry.subject_name,
              entry.teacher_name,
              badge?.label,
            ]
              .filter(Boolean)
              .join(", ")}
          >
            <View style={[styles.marker, entry.state === "now" && styles.markerNow]} />
            <View style={styles.time}>
              <AppText variant="label" tone={done ? "muted" : undefined}>
                {formatTimeRange(entry.start_time, entry.end_time)}
              </AppText>
            </View>
            <View style={styles.body}>
              <AppText variant="label" tone={done ? "muted" : undefined} style={styles.subject}>
                {entry.subject_name || "Mata pelajaran"}
              </AppText>
              {entry.teacher_name ? (
                <AppText variant="caption" tone="muted">
                  {entry.teacher_name}
                </AppText>
              ) : null}
              {badge ? <StatusBadge label={badge.label} tone={badge.tone} /> : null}
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    paddingVertical: spacing.md,
  },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  marker: {
    width: 4,
    alignSelf: "stretch",
    borderRadius: radius.full,
    backgroundColor: colors.border,
  },
  markerNow: { backgroundColor: colors.sky },
  time: { width: 92 },
  body: { flex: 1, gap: 2, alignItems: "flex-start" },
  subject: { fontSize: 15 },
});
