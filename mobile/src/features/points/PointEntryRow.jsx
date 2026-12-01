// Satu catatan poin: badge jenis, judul, kategori, tanggal & pemberi, nilai.
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import { AppText, Card, StatusBadge } from "../../ui";
import { formatDateLong } from "../../utils/datetime";
import { formatPointValue, pointTypeMeta } from "./pointFormat";

export default function PointEntryRow({ entry }) {
  const meta = pointTypeMeta(entry.type);
  const valueColor = entry.type === "reward" ? colors.successText : colors.dangerText;
  const info = [entry.date ? formatDateLong(entry.date) : null, entry.given_by]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <StatusBadge label={meta.label} tone={meta.tone} />
        <AppText
          variant="heading"
          style={{ color: valueColor }}
          accessibilityLabel={`${meta.label} ${Math.abs(entry.value)} poin`}
        >
          {formatPointValue(entry.type, entry.value)}
        </AppText>
      </View>
      <AppText variant="label" style={styles.title}>
        {entry.title}
      </AppText>
      {entry.category ? (
        <AppText variant="caption" tone="muted">
          {entry.category}
        </AppText>
      ) : null}
      {entry.description ? <AppText variant="body">{entry.description}</AppText> : null}
      {info ? (
        <AppText variant="caption" tone="muted">
          {info}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.xs },
  top: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { color: colors.text, fontSize: 15 },
});
