// Pesan di dalam layar/form: info (mis. sesi berakhir), warning, danger.
import { CircleAlert, Info, TriangleAlert } from "./icons";
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../theme/tokens";
import AppText from "./AppText";

const TONES = {
  info: { bg: colors.ice, fg: colors.navy, Icon: Info },
  warning: { bg: colors.warningSoft, fg: colors.warningText, Icon: TriangleAlert },
  danger: { bg: colors.dangerSoft, fg: colors.dangerText, Icon: CircleAlert },
};

export default function InlineAlert({ tone = "info", title, message, children, style }) {
  const t = TONES[tone] ?? TONES.info;
  return (
    <View
      style={[styles.box, { backgroundColor: t.bg }, style]}
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
    >
      <t.Icon size={18} color={t.fg} style={styles.icon} />
      <View style={styles.body}>
        {title ? (
          <AppText variant="label" style={{ color: t.fg }}>
            {title}
          </AppText>
        ) : null}
        {message ? (
          <AppText variant="body" style={{ color: t.fg }}>
            {message}
          </AppText>
        ) : null}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: "row",
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radius.sm,
  },
  icon: { marginTop: 2 },
  body: { flex: 1, gap: spacing.xs },
});
