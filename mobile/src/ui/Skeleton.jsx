// Placeholder saat memuat isi layar. Berdenyut pelan, diam bila pengguna
// mengaktifkan "kurangi animasi".
import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../theme/tokens";

function usePulse() {
  const [opacity] = useState(() => new Animated.Value(1));
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => mounted && setReduceMotion(enabled))
      .catch(() => {});
    const sub = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      mounted = false;
      sub?.remove();
    };
  }, []);

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(0.7);
      return undefined;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 0.45, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity, reduceMotion]);

  return opacity;
}

/** Satu blok abu-abu. */
export function SkeletonBlock({ width = "100%", height = 16, rounded = radius.sm, style }) {
  const opacity = usePulse();
  return (
    <Animated.View
      style={[styles.block, { width, height, borderRadius: rounded, opacity }, style]}
    />
  );
}

/** Kerangka card berisi beberapa baris; dipakai untuk isi layar yang memuat. */
export default function Skeleton({ lines = 3, style }) {
  return (
    <View
      style={[styles.card, style]}
      accessible
      accessibilityLabel="Memuat"
      accessibilityState={{ busy: true }}
    >
      <SkeletonBlock width="45%" height={18} />
      {Array.from({ length: lines }, (_, i) => (
        <SkeletonBlock key={i} width={i === lines - 1 ? "70%" : "100%"} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  block: { backgroundColor: colors.border },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    padding: spacing.lg,
    gap: spacing.md,
  },
});
