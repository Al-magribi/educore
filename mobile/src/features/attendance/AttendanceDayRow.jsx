// Satu hari di daftar absensi bulanan.
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../../theme/tokens";
import { AppText, StatusBadge, describeAttendance } from "../../ui";
import { getStatusMeta } from "../../ui/StatusBadge";
import { formatDateShort, formatTime } from "../../utils/datetime";

export default function AttendanceDayRow({ item, highlighted = false }) {
  const hasTimes = item.checkin_at || item.checkout_at;
  const note = describeAttendance(item);
  const timeText = hasTimes
    ? `Datang ${formatTime(item.checkin_at)} · Pulang ${formatTime(item.checkout_at)}`
    : null;

  return (
    <View
      style={[styles.row, highlighted && styles.highlighted]}
      accessible
      accessibilityLabel={[formatDateShort(item.date), getStatusMeta(item.status).label, timeText, note]
        .filter(Boolean)
        .join(", ")}
    >
      <View style={styles.top}>
        <AppText variant="label" style={styles.date} numberOfLines={1}>
          {formatDateShort(item.date)}
        </AppText>
        <StatusBadge status={item.status} />
      </View>
      {timeText ? (
        <AppText variant="body" tone="default">
          {timeText}
        </AppText>
      ) : null}
      {note ? (
        <AppText variant="caption" tone="muted">
          {note}
        </AppText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  highlighted: { borderColor: colors.primary, borderWidth: 2 },
  top: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  date: { flex: 1, fontSize: 15 },
});
