// Wadah layar: safe area, latar bg, padding 16, pull-to-refresh opsional.
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors, spacing } from "../theme/tokens";
import OfflineBanner from "./OfflineBanner";

/**
 * @param {object} props
 * @param {boolean} [props.scroll=true]   false untuk layar yang punya FlatList sendiri
 * @param {() => void} [props.onRefresh]  aktifkan pull-to-refresh
 * @param {boolean} [props.refreshing]
 * @param {boolean} [props.padded=true]
 * @param {Array<"top"|"bottom"|"left"|"right">} [props.edges]  default: atas (tab bar sudah menangani bawah)
 */
export default function Screen({
  children,
  scroll = true,
  onRefresh,
  refreshing = false,
  padded = true,
  edges = ["top", "left", "right"],
  showOfflineBanner = true,
  contentContainerStyle,
  style,
}) {
  const padding = padded ? styles.padded : null;

  return (
    <SafeAreaView edges={edges} style={[styles.root, style]}>
      {showOfflineBanner ? <OfflineBanner /> : null}
      {scroll ? (
        <ScrollView
          contentContainerStyle={[styles.content, padding, contentContainerStyle]}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            onRefresh ? (
              <RefreshControl
                refreshing={refreshing}
                onRefresh={onRefresh}
                colors={[colors.primary]}
                progressBackgroundColor={colors.surface}
              />
            ) : undefined
          }
        >
          {children}
        </ScrollView>
      ) : (
        <View style={[styles.fill, padding, contentContainerStyle]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  fill: { flex: 1 },
  content: { flexGrow: 1, gap: spacing.xl },
  padded: { paddingHorizontal: spacing.lg, paddingVertical: spacing.lg },
});
