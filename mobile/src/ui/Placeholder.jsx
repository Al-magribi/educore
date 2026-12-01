// Penanda layar yang belum diimplementasi. Hapus saat layar asli dibuat.
import { StyleSheet, Text, View } from "react-native";
import { colors, spacing, typography } from "../theme/tokens";

export default function Placeholder({ title, note }) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      {note ? <Text style={styles.note}>{note}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.bg,
  },
  title: { ...typography.heading, color: colors.navy, textAlign: "center" },
  note: {
    ...typography.body,
    color: colors.muted,
    textAlign: "center",
    marginTop: spacing.sm,
  },
});
