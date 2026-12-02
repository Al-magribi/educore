// Tabungan (siswa & orang tua): saldo dan mutasi tabungan, setara menu
// Keuangan → Laporan Tabungan di website.
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import {
  AppText,
  Card,
  ChildSwitcher,
  displayName,
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  Skeleton,
  StatusBadge,
} from "../../ui";
import { formatDateLong } from "../../utils/datetime";
import { useChildren } from "../attendance/useChildren";
import { useGetSavingsQuery } from "./api";
import { formatRupiah } from "./financeFormat";

const TX_TYPES = {
  deposit: { label: "Setoran", tone: "success", sign: "+", color: colors.successText },
  withdrawal: { label: "Penarikan", tone: "danger", sign: "−", color: colors.dangerText },
};

function TransactionRow({ tx }) {
  const meta = TX_TYPES[tx.type] ?? TX_TYPES.deposit;
  const info = [tx.date ? formatDateLong(tx.date) : null, tx.processed_by].filter(Boolean).join(" · ");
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

export default function SavingsScreen() {
  const { home, isParent, students, selected, select } = useChildren();
  const waitingForChild = home.isLoading || (isParent && !selected);
  const { currentData: data, error, isFetching, refetch } = useGetSavingsQuery(
    { studentId: selected?.id },
    { skip: waitingForChild || !selected },
  );
  const loading = waitingForChild || (isFetching && !data);

  let body;
  if (loading) {
    body = <Skeleton lines={5} />;
  } else if (home.error && !home.data) {
    body = <ErrorState error={home.error} onRetry={home.refetch} retrying={home.isFetching} />;
  } else if (isParent && students.length === 0) {
    body = (
      <EmptyState
        title="Belum ada anak di tahun ajaran ini"
        message="Anak yang terhubung ke akun ini belum terdaftar di kelas pada tahun ajaran aktif. Hubungi sekolah bila ini keliru."
      />
    );
  } else if (error) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (data?.notice) {
    body = <InlineAlert tone="info" message={data.notice} />;
  } else if (data) {
    body = (
      <>
        <Card style={styles.summary}>
          <AppText variant="caption" tone="muted">
            Saldo tabungan
          </AppText>
          <AppText variant="title">{formatRupiah(data.summary.balance)}</AppText>
          <View style={styles.summaryRow}>
            <View style={styles.summaryItem}>
              <AppText variant="caption" tone="muted">
                Total setoran
              </AppText>
              <AppText variant="label" style={{ color: colors.successText }}>
                {formatRupiah(data.summary.total_deposit)}
              </AppText>
            </View>
            <View style={styles.summaryItem}>
              <AppText variant="caption" tone="muted">
                Total penarikan
              </AppText>
              <AppText variant="label" style={{ color: colors.dangerText }}>
                {formatRupiah(data.summary.total_withdrawal)}
              </AppText>
            </View>
          </View>
        </Card>
        {data.transactions.length === 0 ? (
          <EmptyState
            title="Belum ada transaksi tabungan"
            message="Setoran dan penarikan yang dicatat sekolah akan muncul di sini."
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
    <Screen
      edges={["left", "right"]}
      onRefresh={() => {
        home.refetch();
        if (!waitingForChild && selected) refetch();
      }}
      refreshing={isFetching && Boolean(data)}
    >
      <ChildSwitcher students={students} selectedId={selected?.id} onSelect={select} />
      {selected && students.length === 1 ? (
        <AppText variant="body" tone="muted">
          {displayName(selected.full_name)}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { gap: spacing.xs },
  summaryRow: { flexDirection: "row", gap: spacing.md, marginTop: spacing.sm },
  summaryItem: { flex: 1, gap: 2 },
  list: { gap: spacing.md },
  tx: { gap: spacing.xs },
  txTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
});
