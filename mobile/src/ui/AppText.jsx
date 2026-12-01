// Teks dengan tipografi token (Open Sans). Pakai ini, bukan <Text> mentah, agar
// font, ukuran minimum 12, dan font scaling sistem konsisten.
import { StyleSheet, Text } from "react-native";

import { colors, typography } from "../theme/tokens";

const TONES = {
  default: colors.text,
  heading: colors.navy,
  muted: colors.muted,
  primary: colors.primary,
  danger: colors.dangerText,
  onDark: colors.onDark,
};

/**
 * @param {object} props
 * @param {"title"|"heading"|"body"|"label"|"caption"} [props.variant]
 * @param {keyof TONES} [props.tone]
 */
export default function AppText({ variant = "body", tone, style, ...rest }) {
  const defaultTone = variant === "title" || variant === "heading" ? "heading" : "default";
  return (
    <Text
      style={[typography[variant], { color: TONES[tone ?? defaultTone] }, style]}
      // Batas atas agar layout tidak pecah di font sangat besar; 1.3x tetap aman.
      maxFontSizeMultiplier={1.6}
      {...rest}
    />
  );
}

export const textStyles = StyleSheet.create({
  center: { textAlign: "center" },
});
