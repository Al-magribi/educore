import { Bell, LogIn, LogOut, PencilLine } from "../../ui/icons";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../../theme/tokens";
import { AppText } from "../../ui";
import { formatRelativeTime } from "../../utils/datetime";

const ICONS = {
  attendance_checkin: LogIn,
  attendance_checkout: LogOut,
  attendance_update: PencilLine,
};

export default function NotificationRow({ item, onPress }) {
  const unread = !item.read_at;
  const Icon = ICONS[item.category] ?? Bell;
  const time = formatRelativeTime(item.created_at);

  return (
    <Pressable
      onPress={() => onPress(item)}
      accessibilityRole="button"
      accessibilityLabel={`${unread ? "Belum dibaca. " : ""}${item.title}. ${item.body}. ${time}`}
      style={({ pressed }) => [styles.row, unread && styles.unread, pressed && styles.pressed]}
    >
      <View style={[styles.iconBox, unread ? styles.iconUnread : styles.iconRead]}>
        <Icon size={20} color={unread ? colors.onDark : colors.navy} />
      </View>
      <View style={styles.body}>
        <AppText variant="label" style={styles.title} numberOfLines={2}>
          {item.title}
        </AppText>
        <AppText variant="body" tone="default" numberOfLines={3}>
          {item.body}
        </AppText>
        <AppText variant="caption" tone="muted">
          {time}
        </AppText>
      </View>
      {unread ? <View style={styles.dot} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.md,
    padding: spacing.lg,
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  unread: { borderColor: colors.primary },
  pressed: { opacity: 0.85 },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  iconUnread: { backgroundColor: colors.primary },
  iconRead: { backgroundColor: colors.ice },
  body: { flex: 1, gap: 2 },
  title: { fontSize: 15, color: colors.text },
  dot: {
    width: 10,
    height: 10,
    borderRadius: radius.full,
    backgroundColor: colors.primary,
    marginTop: spacing.xs,
  },
});
