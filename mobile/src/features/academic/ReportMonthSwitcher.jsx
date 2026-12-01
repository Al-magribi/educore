// ‹ Oktober 2026 › — hanya bergerak di dalam bulan tahun ajaran aktif.
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, touchTarget } from "../../theme/tokens";
import { AppText } from "../../ui";
import { ChevronLeft, ChevronRight } from "../../ui/icons";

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

/**
 * @param {object} props
 * @param {string} props.label
 * @param {number|null} props.prev
 * @param {number|null} props.next
 * @param {(month: number) => void} props.onChange
 */
export default function ReportMonthSwitcher({ label, prev, next, onChange }) {
  return (
    <View style={styles.row}>
      <ArrowButton
        label="Bulan sebelumnya"
        Icon={ChevronLeft}
        disabled={!prev}
        onPress={() => prev && onChange(prev)}
      />
      <AppText variant="heading" style={styles.label} accessibilityLiveRegion="polite">
        {label}
      </AppText>
      <ArrowButton
        label="Bulan berikutnya"
        Icon={ChevronRight}
        disabled={!next}
        onPress={() => next && onChange(next)}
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
