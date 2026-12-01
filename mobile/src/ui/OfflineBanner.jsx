// Banner "Tidak ada koneksi internet" (mobile/CLAUDE.md §5). Dirender oleh
// <Screen> di bawah safe area atas, jadi otomatis ada di semua layar.
import { useNetInfo } from "@react-native-community/netinfo";
import { WifiOff } from "./icons";
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../theme/tokens";
import AppText from "./AppText";

export default function OfflineBanner() {
  const { isConnected } = useNetInfo();

  // null = belum diketahui; jangan tampilkan banner saat aplikasi baru dibuka.
  if (isConnected !== false) return null;

  return (
    <View
      style={styles.banner}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <WifiOff size={16} color={colors.warningText} />
      <AppText variant="label" style={styles.text}>
        Tidak ada koneksi internet
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.warningSoft,
  },
  text: { color: colors.warningText },
});
