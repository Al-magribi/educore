// Bar progres 0–100%. Selalu disertai teks angka di dekatnya (bukan satu-satunya penanda).
import { StyleSheet, View } from "react-native";

import { colors, radius } from "../theme/tokens";

/**
 * @param {object} props
 * @param {number} props.percent  0–100
 * @param {string} [props.label]  untuk pembaca layar, mis. "Capaian hafalan"
 */
export default function ProgressBar({ percent, label, style }) {
  const value = Math.max(0, Math.min(100, Number(percent) || 0));
  return (
    <View
      style={[styles.track, style]}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: 100, now: Math.round(value) }}
    >
      <View style={[styles.fill, { width: `${value}%` }, value >= 100 && styles.done]} />
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: 8,
    borderRadius: radius.full,
    backgroundColor: colors.border,
    overflow: "hidden",
  },
  fill: { height: "100%", borderRadius: radius.full, backgroundColor: colors.primary },
  done: { backgroundColor: colors.success },
});
