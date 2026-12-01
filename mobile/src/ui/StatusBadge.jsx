// Status absensi: latar lembut + teks gelap + label. Warna tidak pernah jadi
// satu-satunya penanda (mobile/CLAUDE.md §3). Status dari docs/RANCANGAN.md §4.4.
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../theme/tokens";
import AppText from "./AppText";

const TONES = {
  success: { bg: colors.successSoft, fg: colors.successText },
  warning: { bg: colors.warningSoft, fg: colors.warningText },
  danger: { bg: colors.dangerSoft, fg: colors.dangerText },
  info: { bg: colors.ice, fg: colors.navy },
  neutral: { bg: colors.bg, fg: colors.muted },
};

export const ATTENDANCE_STATUS = {
  hadir: { label: "Hadir", tone: "success" },
  terlambat: { label: "Terlambat", tone: "warning" },
  izin: { label: "Izin", tone: "warning" },
  sakit: { label: "Sakit", tone: "info" },
  alpa: { label: "Alpa", tone: "danger" },
  libur: { label: "Libur", tone: "neutral" },
  belum_absen: { label: "Belum absen", tone: "neutral" },
};

/** Status yang tidak dikenal (server lebih baru) tetap tampil, netral. */
export function getStatusMeta(status) {
  if (ATTENDANCE_STATUS[status]) return ATTENDANCE_STATUS[status];
  const raw = String(status ?? "").replace(/_/g, " ").trim();
  return {
    label: raw ? raw.charAt(0).toUpperCase() + raw.slice(1) : "Tidak diketahui",
    tone: "neutral",
  };
}

/**
 * @param {object} props
 * @param {string} [props.status]  status absensi (ATTENDANCE_STATUS)
 * @param {string} [props.label]   menimpa label status
 * @param {keyof TONES} [props.tone]  menimpa warna, untuk badge non-absensi (mis. poin)
 */
export default function StatusBadge({ status, label, tone: toneName, style }) {
  const meta = getStatusMeta(status);
  const tone = TONES[toneName] ?? TONES[meta.tone];
  const text = label ?? meta.label;

  return (
    <View
      style={[styles.badge, { backgroundColor: tone.bg }, style]}
      accessible
      accessibilityLabel={`Status: ${text}`}
    >
      <AppText variant="label" style={{ color: tone.fg }} numberOfLines={1}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    alignSelf: "flex-start",
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: spacing.xs - 1,
    borderRadius: radius.sm,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
});
