// Tab "Menu": daftar menu per grup (Pembelajaran, Keuangan, Tahfiz, Data Siswa).
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";

import { colors, radius, spacing, touchTarget } from "../../theme/tokens";
import { AppText, Card, EmptyState, Screen, ScreenHeader } from "../../ui";
import { ChevronRight } from "../../ui/icons";
import CurrentSchoolLogo from "../school/CurrentSchoolLogo";
import { groupMenuItems } from "./menuItems";
import { useMenuItems } from "./useMenuItems";

function MenuRow({ item }) {
  const Icon = item.icon;
  return (
    <Pressable
      onPress={() => router.push(item.href)}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      accessibilityHint={item.description}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.iconBox}>
        <Icon size={22} color={colors.navy} />
      </View>
      <View style={styles.text}>
        <AppText variant="label" style={styles.title}>
          {item.title}
        </AppText>
        <AppText variant="caption" tone="muted">
          {item.description}
        </AppText>
      </View>
      <ChevronRight size={20} color={colors.muted} />
    </Pressable>
  );
}

export default function MenuScreen() {
  const items = useMenuItems();
  const schoolName = useSelector((state) => state.school.school?.name);

  return (
    <Screen>
      <ScreenHeader
        title="Menu"
        subtitle={schoolName ?? "Informasi lain dari sekolah"}
        leading={<CurrentSchoolLogo size={48} />}
      />
      {items.length === 0 ? (
        <EmptyState
          title="Belum ada menu tambahan"
          message="Sekolah ini belum mengaktifkan fitur lain untuk aplikasi."
        />
      ) : (
        groupMenuItems(items).map((group) => (
          <View key={group.key} style={styles.group}>
            <AppText variant="label" tone="muted" accessibilityRole="header" style={styles.groupTitle}>
              {group.title}
            </AppText>
            <Card padded={false}>
              {group.items.map((item, index) => (
                <View key={item.key}>
                  {index > 0 ? <View style={styles.divider} /> : null}
                  <MenuRow item={item} />
                </View>
              ))}
            </Card>
          </View>
        ))
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  groupTitle: { textTransform: "uppercase", letterSpacing: 0.5, paddingHorizontal: spacing.xs },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: touchTarget + spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  pressed: { backgroundColor: colors.bg },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.ice,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: spacing.lg + 44 + spacing.md,
  },
});
