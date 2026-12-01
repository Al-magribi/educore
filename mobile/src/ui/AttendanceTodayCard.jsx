// Jam datang & pulang hari ini + status (mobile/CLAUDE.md §4).
import { LogIn, LogOut } from "./icons";
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../theme/tokens";
import { formatDateLong, formatTime } from "../utils/datetime";
import AppText from "./AppText";
import Card from "./Card";
import StatusBadge from "./StatusBadge";

/** Keterangan di bawah jam, sesuai status hari itu. */
export function describeAttendance(item) {
  if (!item) return null;
  if (item.note) return item.note;
  switch (item.status) {
    case "terlambat":
      return item.late_minutes > 0 ? `Terlambat ${item.late_minutes} menit` : "Terlambat";
    case "hadir":
      return item.checkout_at ? null : "Belum scan pulang";
    case "belum_absen":
      return "Belum ada scan datang hari ini";
    case "libur":
      return "Hari libur";
    default:
      return null;
  }
}

function TimeBox({ label, value, Icon }) {
  const empty = value === "–";
  return (
    <View style={styles.timeBox} accessible accessibilityLabel={`${label} ${empty ? "belum ada" : value}`}>
      <View style={styles.timeLabel}>
        <Icon size={16} color={colors.muted} />
        <AppText variant="label" tone="muted">
          {label}
        </AppText>
      </View>
      <AppText variant="title" tone={empty ? "muted" : "default"}>
        {value}
      </AppText>
    </View>
  );
}

/**
 * @param {object} props
 * @param {object} props.item  item absensi (docs/RANCANGAN.md §4.4)
 * @param {string} [props.title]  default "Hari ini"; orang tua: nama anak
 */
export default function AttendanceTodayCard({ item, title = "Hari ini", style }) {
  const description = describeAttendance(item);
  return (
    <Card style={[styles.card, style]}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <AppText variant="heading" numberOfLines={1}>
            {title}
          </AppText>
          <AppText variant="caption" tone="muted">
            {formatDateLong(item?.date)}
          </AppText>
        </View>
        <StatusBadge status={item?.status ?? "belum_absen"} />
      </View>

      <View style={styles.times}>
        <TimeBox label="Datang" value={formatTime(item?.checkin_at)} Icon={LogIn} />
        <TimeBox label="Pulang" value={formatTime(item?.checkout_at)} Icon={LogOut} />
      </View>

      {description ? (
        <AppText variant="body" tone="muted">
          {description}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.lg },
  header: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  headerText: { flex: 1, gap: 2 },
  times: { flexDirection: "row", gap: spacing.md },
  timeBox: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    padding: spacing.md,
    gap: spacing.xs,
  },
  timeLabel: { flexDirection: "row", alignItems: "center", gap: spacing.xs },
});
