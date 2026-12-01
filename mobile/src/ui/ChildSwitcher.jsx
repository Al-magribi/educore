// Pemilih anak untuk orang tua: chip horizontal, tersembunyi bila 1 anak.
import { Pressable, ScrollView, StyleSheet } from "react-native";

import { colors, radius, spacing, touchTarget } from "../theme/tokens";
import AppText from "./AppText";

/**
 * @param {object} props
 * @param {{ id: number, full_name: string, class_name?: string }[]} props.students
 * @param {number|null} props.selectedId
 * @param {(id: number) => void} props.onSelect
 */
export default function ChildSwitcher({ students, selectedId, onSelect, style }) {
  if (!students || students.length < 2) return null;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
      style={style}
      accessibilityRole="tablist"
      accessibilityLabel="Pilih anak"
    >
      {students.map((student) => {
        const selected = student.id === selectedId;
        return (
          <Pressable
            key={student.id}
            onPress={() => onSelect(student.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={`${student.full_name}${student.class_name ? `, kelas ${student.class_name}` : ""}`}
            style={({ pressed }) => [
              styles.chip,
              selected ? styles.selected : styles.idle,
              pressed && styles.pressed,
            ]}
          >
            <AppText variant="label" style={{ color: selected ? colors.navy : colors.text }} numberOfLines={1}>
              {student.full_name}
            </AppText>
            {student.class_name ? (
              <AppText variant="caption" style={{ color: selected ? colors.navy : colors.muted }} numberOfLines={1}>
                {student.class_name}
              </AppText>
            ) : null}
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: { gap: spacing.sm },
  chip: {
    minHeight: touchTarget,
    maxWidth: 220,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xs,
    borderRadius: radius.full,
    borderWidth: 1,
  },
  idle: { backgroundColor: colors.surface, borderColor: colors.border },
  selected: { backgroundColor: colors.ice, borderColor: colors.primary },
  pressed: { opacity: 0.85 },
});
