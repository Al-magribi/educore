// Pilihan tampilan 2–3 opsi dalam satu baris (mis. Riwayat | Aturan poin).
// Tinggi total 48 dp (target sentuh), item aktif berlatar navy.
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, spacing, touchTarget } from "../theme/tokens";
import AppText from "./AppText";

/**
 * @param {object} props
 * @param {{ key: string, label: string }[]} props.options
 * @param {string} props.value
 * @param {(key: string) => void} props.onChange
 */
export default function SegmentedSwitch({ options, value, onChange, style }) {
  return (
    <View style={[styles.switch, style]} accessibilityRole="tablist">
      {options.map((option) => {
        const active = option.key === value;
        return (
          <Pressable
            key={option.key}
            onPress={() => onChange(option.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.item, active && styles.itemActive]}
          >
            <AppText
              variant="label"
              numberOfLines={1}
              style={{ color: active ? colors.onDark : colors.navy }}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  switch: {
    flexDirection: "row",
    padding: spacing.xs,
    gap: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  item: {
    flex: 1,
    minHeight: touchTarget - spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
    paddingHorizontal: spacing.sm,
  },
  itemActive: { backgroundColor: colors.navy },
});
