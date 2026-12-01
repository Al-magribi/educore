// Judul layar di dalam <Screen>: judul, subjudul muted, aksi opsional di kanan.
import { StyleSheet, View } from "react-native";

import { spacing } from "../theme/tokens";
import AppText from "./AppText";

export default function ScreenHeader({ title, subtitle, right, style }) {
  return (
    <View style={[styles.row, style]}>
      <View style={styles.text}>
        <AppText variant="title" accessibilityRole="header" numberOfLines={2}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="body" tone="muted" numberOfLines={2}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {right ? <View style={styles.right}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  text: { flex: 1, gap: 2 },
  right: { flexShrink: 0 },
});
