// Tombol standar. Tinggi minimal 48 (target sentuh), spinner hanya di sini.
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { colors, radius, spacing, touchTarget } from "../theme/tokens";
import AppText from "./AppText";

const VARIANTS = {
  primary: {
    container: { backgroundColor: colors.primary, borderColor: colors.primary },
    text: colors.onDark,
  },
  secondary: {
    container: { backgroundColor: colors.surface, borderColor: colors.primary },
    text: colors.primary,
  },
  text: {
    container: { backgroundColor: "transparent", borderColor: "transparent" },
    text: colors.primary,
  },
  danger: {
    container: { backgroundColor: colors.surface, borderColor: colors.danger },
    text: colors.dangerText,
  },
};

/**
 * @param {object} props
 * @param {string} props.title
 * @param {"primary"|"secondary"|"text"|"danger"} [props.variant]
 * @param {import("react").ComponentType<{size:number,color:string}>} [props.icon] ikon lucide
 * @param {boolean} [props.loading]
 * @param {boolean} [props.disabled]
 * @param {boolean} [props.block]  lebar penuh
 */
export default function Button({
  title,
  onPress,
  variant = "primary",
  icon: Icon,
  loading = false,
  disabled = false,
  block = false,
  accessibilityLabel,
  style,
  testID,
}) {
  const v = VARIANTS[variant] ?? VARIANTS.primary;
  const inactive = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        v.container,
        block && styles.block,
        pressed && !inactive && styles.pressed,
        disabled && !loading && styles.disabled,
        style,
      ]}
    >
      <View style={styles.row}>
        {loading ? (
          <ActivityIndicator size="small" color={v.text} />
        ) : Icon ? (
          <Icon size={18} color={v.text} />
        ) : null}
        <AppText variant="label" style={[styles.label, { color: v.text }]} numberOfLines={2}>
          {title}
        </AppText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: touchTarget,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radius.sm,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  block: { alignSelf: "stretch" },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  label: { fontSize: 15, lineHeight: 20, textAlign: "center" },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.5 },
});
