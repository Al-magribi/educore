// Card: latar surface, radius 12, border, padding 16, satu level bayangan.
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../theme/tokens";

export default function Card({ children, style, padded = true, ...rest }) {
  return (
    <View style={[styles.card, padded && styles.padded, style]} {...rest}>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    elevation: 2,
    shadowColor: colors.navy,
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  padded: { padding: spacing.lg },
});
