// Navigasi bulan: ‹ November 2026 ›. Tidak bisa maju melewati bulan berjalan.
import { ChevronLeft, ChevronRight } from "../../ui/icons";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, touchTarget } from "../../theme/tokens";
import { AppText } from "../../ui";
import { currentMonthJakarta, formatMonth, shiftMonth } from "../../utils/datetime";

function ArrowButton({ label, onPress, disabled, Icon }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      style={({ pressed }) => [styles.arrow, pressed && styles.pressed, disabled && styles.disabled]}
    >
      <Icon size={22} color={disabled ? colors.muted : colors.primary} />
    </Pressable>
  );
}

export default function MonthSwitcher({ month, onChange }) {
  const isCurrent = month >= currentMonthJakarta();
  return (
    <View style={styles.row}>
      <ArrowButton
        label="Bulan sebelumnya"
        Icon={ChevronLeft}
        onPress={() => onChange(shiftMonth(month, -1))}
      />
      <AppText variant="heading" style={styles.label} accessibilityLiveRegion="polite">
        {formatMonth(month)}
      </AppText>
      <ArrowButton
        label="Bulan berikutnya"
        Icon={ChevronRight}
        disabled={isCurrent}
        onPress={() => onChange(shiftMonth(month, 1))}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  label: { flex: 1, textAlign: "center" },
  arrow: {
    width: touchTarget,
    height: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
  pressed: { backgroundColor: colors.bg },
  disabled: { opacity: 0.4 },
});
