// Satu tagihan: judul, status, nominal, dan tombol Bayar bila bisa dibayar.
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import { AppText, Button, Card, StatusBadge } from "../../ui";
import { formatDateLong } from "../../utils/datetime";
import { billStatusMeta, formatRupiah } from "./financeFormat";

function Amount({ label, value, strong }) {
  return (
    <View style={styles.amount}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="label" style={strong ? styles.strong : styles.value}>
        {value}
      </AppText>
    </View>
  );
}

/**
 * @param {object} props
 * @param {object} props.item     item dari GET /api/finance/mobile/bills
 * @param {boolean} props.canPayOnline  sekolah punya cara bayar online
 * @param {() => void} props.onPay
 */
export default function BillRow({ item, canPayOnline, onPay }) {
  const meta = billStatusMeta(item.status);
  const showPay = canPayOnline && item.can_pay;

  return (
    <Card style={styles.card}>
      <View style={styles.top}>
        <View style={styles.titleBox}>
          <AppText variant="label" style={styles.title}>
            {item.title}
          </AppText>
          {item.subtitle ? (
            <AppText variant="caption" tone="muted">
              {item.subtitle}
            </AppText>
          ) : null}
        </View>
        <StatusBadge label={meta.label} tone={meta.tone} />
      </View>

      <View style={styles.amounts}>
        <Amount label="Tagihan" value={formatRupiah(item.amount_due)} />
        <Amount label="Dibayar" value={formatRupiah(item.paid_amount)} />
        <Amount label="Sisa" value={formatRupiah(item.remaining_amount)} strong />
      </View>

      {item.has_scholarship && item.scholarship_cover > 0 ? (
        <AppText variant="caption" tone="muted">
          Sudah termasuk potongan beasiswa {formatRupiah(item.scholarship_cover)}.
        </AppText>
      ) : null}
      {item.status === "pending" ? (
        <AppText variant="caption" tone="muted">
          Pembayaran {formatRupiah(item.pending_amount)} sedang diverifikasi sekolah.
        </AppText>
      ) : null}
      {item.last_paid_at ? (
        <AppText variant="caption" tone="muted">
          Pembayaran terakhir {formatDateLong(item.last_paid_at)}
        </AppText>
      ) : null}

      {showPay ? (
        <Button
          title={item.allow_partial ? "Bayar / cicil" : "Bayar"}
          variant="secondary"
          onPress={onPay}
          block
        />
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  top: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  titleBox: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15 },
  amounts: { flexDirection: "row", gap: spacing.sm },
  amount: { flex: 1, gap: 2 },
  value: { color: colors.text },
  strong: { color: colors.navy },
});
