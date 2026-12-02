// Uang Kas Kelas (siswa): saldo kas kelas, iuran yang sudah dibayar siswa, dan
// mutasi kas, setara menu Keuangan → Laporan Uang Kas di website siswa.
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  Skeleton,
  StatusBadge,
} from "../../ui";
import { formatDateLong } from "../../utils/datetime";
import { useGetClassCashQuery } from "./api";
import { formatRupiah } from "./financeFormat";

const TX_TYPES = {
  income: { label: "Pemasukan", tone: "success", sign: "+", color: colors.successText },
  expense: { label: "Pengeluaran", tone: "danger", sign: "−", color: colors.dangerText },
};

function TransactionRow({ tx }) {
  const meta = TX_TYPES[tx.type] ?? TX_TYPES.income;
  const info = [tx.date ? formatDateLong(tx.date) : null, tx.student_name].filter(Boolean).join(" · ");
  return (
    <Card style={styles.tx}>
      <View style={styles.txTop}>
        <StatusBadge label={meta.label} tone={meta.tone} />
        <AppText variant="heading" style={{ color: meta.color }}>
          {meta.sign}
          {formatRupiah(tx.amount)}
        </AppText>
      </View>
      {tx.description ? <AppText variant="body">{tx.description}</AppText> : null}
      {info ? (
        <AppText variant="caption" tone="muted">
          {info}
        </AppText>
      ) : null}
    </Card>
  );
}

function Stat({ label, value, color }) {
  return (
    <View style={styles.stat}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="label" style={color ? { color } : null}>
        {value}
      </AppText>
    </View>
  );
}

export default function ClassCashScreen() {
  const { data, error, isLoading, isFetching, refetch } = useGetClassCashQuery();

  let body;
  if (isLoading) {
    body = <Skeleton lines={5} />;
  } else if (error && !data) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (data?.notice) {
    body = <InlineAlert tone="info" message={data.notice} />;
  } else if (data) {
    const mine = data.contribution ?? {};
    body = (
      <>
        <Card style={styles.summary}>
          <AppText variant="caption" tone="muted">
            Saldo kas kelas
          </AppText>
          <AppText variant="title">{formatRupiah(data.summary.balance)}</AppText>
          <View style={styles.statRow}>
            <Stat
              label="Pemasukan"
              value={formatRupiah(data.summary.total_income)}
              color={colors.successText}
            />
            <Stat
              label="Pengeluaran"
              value={formatRupiah(data.summary.total_expense)}
              color={colors.dangerText}
            />
          </View>
        </Card>
        <Card style={styles.summary}>
          <AppText variant="caption" tone="muted">
            Iuran yang sudah kamu bayar
          </AppText>
          <AppText variant="heading">{formatRupiah(mine.paid_total ?? 0)}</AppText>
          <AppText variant="caption" tone="muted">
            {mine.paid_count
              ? `${mine.paid_count} kali bayar${
                  mine.last_paid_at ? ` · terakhir ${formatDateLong(mine.last_paid_at)}` : ""
                }`
              : "Belum ada iuran tercatat"}
          </AppText>
        </Card>
        {data.transactions.length === 0 ? (
          <EmptyState
            title="Belum ada transaksi kas"
            message="Iuran dan pengeluaran yang dicatat bendahara kelas akan muncul di sini."
          />
        ) : (
          <View style={styles.list}>
            {data.transactions.map((tx) => (
              <TransactionRow key={tx.id} tx={tx} />
            ))}
          </View>
        )}
      </>
    );
  }

  return (
    <Screen edges={["left", "right"]} onRefresh={refetch} refreshing={isFetching && Boolean(data)}>
      {data?.class_name ? (
        <AppText variant="body" tone="muted">
          Kelas {data.class_name}
          {data.periode_name ? ` · ${data.periode_name}` : ""}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { gap: spacing.xs },
  statRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.sm },
  stat: { flex: 1, gap: 2 },
  list: { gap: spacing.md },
  tx: { gap: spacing.xs },
  txTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
