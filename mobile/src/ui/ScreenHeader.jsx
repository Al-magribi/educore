// Judul layar di dalam <Screen>: elemen kiri opsional (mis. logo sekolah),
// judul, subjudul muted, aksi opsional di kanan.
import { StyleSheet, View } from "react-native";

import { spacing } from "../theme/tokens";
import AppText from "./AppText";

export default function ScreenHeader({ title, subtitle, leading, right, style }) {
  return (
    <View style={[styles.row, style]}>
      {leading ? <View style={styles.side}>{leading}</View> : null}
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
      {right ? <View style={styles.side}>{right}</View> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  text: { flex: 1, gap: 2 },
  side: { flexShrink: 0 },
});
