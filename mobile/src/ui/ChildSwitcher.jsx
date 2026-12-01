// Pemilih anak untuk orang tua: kartu kecil horizontal (inisial, nama, kelas),
// tersembunyi bila 1 anak.
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { colors, fonts, radius, spacing, touchTarget } from "../theme/tokens";
import AppText from "./AppText";

/** "ABDUL AZIS" → "Abdul Azis" (nama dari server sering huruf kapital semua). */
export function displayName(name) {
  const text = String(name ?? "").trim();
  if (!text || text !== text.toUpperCase()) return text;
  return text
    .toLowerCase()
    .replace(/(^|[\s'-])([a-zà-ÿ])/g, (_, sep, ch) => sep + ch.toUpperCase());
}

/** Inisial maksimal 2 huruf: "Abdul Aziz Pulungan" → "AA". */
export function initialsOf(name) {
  const parts = String(name ?? "").trim().split(/\s+/).filter(Boolean);
  return parts
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");
}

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
      // Tanpa flexGrow 0, ScrollView ikut meregang setinggi layar di dalam <Screen>.
      style={[styles.scroll, style]}
      contentContainerStyle={styles.row}
      accessibilityRole="tablist"
      accessibilityLabel="Pilih anak"
    >
      {students.map((student) => {
        const selected = student.id === selectedId;
        const name = displayName(student.full_name);
        return (
          <Pressable
            key={student.id}
            onPress={() => onSelect(student.id)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
            accessibilityLabel={`${name}${student.class_name ? `, kelas ${student.class_name}` : ""}`}
            style={({ pressed }) => [
              styles.card,
              selected ? styles.selected : styles.idle,
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.avatar, selected ? styles.avatarOn : styles.avatarOff]}>
              <AppText
                variant="label"
                style={[styles.initials, { color: selected ? colors.onDark : colors.navy }]}
              >
                {initialsOf(name)}
              </AppText>
            </View>
            <View style={styles.text}>
              <AppText
                variant="label"
                style={{ color: selected ? colors.navy : colors.text }}
                numberOfLines={1}
              >
                {name}
              </AppText>
              {student.class_name ? (
                <AppText
                  variant="caption"
                  style={{ color: selected ? colors.navy : colors.muted }}
                  numberOfLines={1}
                >
                  Kelas {student.class_name}
                </AppText>
              ) : null}
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 0 },
  row: { gap: spacing.sm, alignItems: "center" },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget + spacing.sm,
    maxWidth: 240,
    paddingLeft: spacing.sm,
    paddingRight: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
  },
  idle: { backgroundColor: colors.surface, borderColor: colors.border },
  selected: { backgroundColor: colors.ice, borderColor: colors.primary },
  pressed: { opacity: 0.85 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  avatarOn: { backgroundColor: colors.primary },
  avatarOff: { backgroundColor: colors.bg },
  initials: { fontFamily: fonts.bold },
  text: { flexShrink: 1, gap: 0 },
});
