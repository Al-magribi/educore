// Kartu identitas siswa di Beranda siswa: inisial, nama, kelas, NIS.
// Kartu hero Beranda memakai latar navy (mobile/CLAUDE.md §3).
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../../theme/tokens";
import { AppText, displayName, initialsOf } from "../../ui";

/** @param {{ student: { full_name: string, class_name?: string, nis?: string } }} props */
export default function StudentHeroCard({ student }) {
  if (!student) return null;
  const name = displayName(student.full_name);
  const details = [
    student.class_name ? `Kelas ${student.class_name}` : null,
    student.nis ? `NIS ${student.nis}` : null,
  ].filter(Boolean);

  return (
    <View
      style={styles.card}
      accessible
      accessibilityLabel={[name, ...details].join(", ")}
    >
      <View style={styles.avatar}>
        <AppText variant="heading" style={styles.initials}>
          {initialsOf(name)}
        </AppText>
      </View>
      <View style={styles.text}>
        <AppText variant="heading" tone="onDark" numberOfLines={2}>
          {name}
        </AppText>
        {details.length ? (
          <AppText variant="label" tone="onDark">
            {details.join(" · ")}
          </AppText>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radius.lg,
    backgroundColor: colors.navy,
  },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.sky,
    alignItems: "center",
    justifyContent: "center",
  },
  initials: { color: colors.navy },
  text: { flex: 1, gap: 2 },
});
