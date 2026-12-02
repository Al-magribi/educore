// Pembayaran (orang tua): tagihan SPP & pembayaran lain di periode aktif,
// setara menu Keuangan → Pembayaran di website.
import { router } from "expo-router";
import { useState } from "react";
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
  SegmentedSwitch,
  Skeleton,
} from "../../ui";
import { useChildren } from "../attendance/useChildren";
import BillRow from "./BillRow";
import { useGetBillsQuery } from "./api";
import { formatRupiah, isOpenBill } from "./financeFormat";

const FILTERS = [
  { key: "open", label: "Belum lunas" },
  { key: "all", label: "Semua tagihan" },
];

function SummaryCard({ data }) {
  const { summary } = data;
  const waiting = summary.unpaid_count + summary.partial_count;
  return (
    <Card style={styles.summary}>
      <View style={styles.summaryMain}>
        <AppText variant="caption" tone="muted">
          Sisa tagihan
        </AppText>
        <AppText variant="title">{formatRupiah(summary.total_remaining)}</AppText>
      </View>
      <View style={styles.summaryRow}>
        <View style={styles.summaryItem}>
          <AppText variant="caption" tone="muted">
            Sudah dibayar
          </AppText>
          <AppText variant="label" style={styles.value}>
            {formatRupiah(summary.total_paid)}
          </AppText>
        </View>
        <View style={styles.summaryItem}>
          <AppText variant="caption" tone="muted">
            Belum lunas
          </AppText>
          <AppText variant="label" style={styles.value}>
            {waiting} tagihan
          </AppText>
        </View>
        <View style={styles.summaryItem}>
          <AppText variant="caption" tone="muted">
            Diverifikasi
          </AppText>
          <AppText variant="label" style={styles.value}>
            {summary.pending_count} tagihan
          </AppText>
        </View>
      </View>
      {data.periode_name ? (
        <AppText variant="caption" tone="muted">
          Periode {data.periode_name}
        </AppText>
      ) : null}
    </Card>
  );
}

export default function BillsScreen() {
  const { home, isParent, students, selected, select } = useChildren();
  const [filter, setFilter] = useState("open");

  const waitingForChild = home.isLoading || (isParent && !selected);
  const { currentData: data, error, isFetching, refetch } = useGetBillsQuery(
    { studentId: selected?.id },
    { skip: waitingForChild || !selected },
  );
  const loading = waitingForChild || (isFetching && !data);

  const items = data?.items ?? [];
  const shown = filter === "open" ? items.filter(isOpenBill) : items;
  const canPayOnline = data?.payment?.mode !== "unavailable";

  const openPay = (item) =>
    router.push({ pathname: "/menu/pay", params: { student_id: selected.id, key: item.key } });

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
  } else if (data) {
    body = (
      <>
        {data.notice ? <InlineAlert tone="info" message={data.notice} /> : null}
        <SummaryCard data={data} />
        {!canPayOnline ? (
          <InlineAlert
            tone="info"
            message="Pembayaran lewat aplikasi belum tersedia di sekolah ini. Silakan bayar langsung di sekolah."
          />
        ) : null}
        <SegmentedSwitch options={FILTERS} value={filter} onChange={setFilter} />
        {shown.length === 0 ? (
          <EmptyState
            title={filter === "open" ? "Semua tagihan sudah lunas" : "Belum ada tagihan"}
            message={
              filter === "open"
                ? "Tidak ada tagihan yang perlu dibayar saat ini."
                : "Tagihan periode ini belum dibuat sekolah."
            }
          />
        ) : (
          <View style={styles.list}>
            {shown.map((item) => (
              <BillRow
                key={item.key}
                item={item}
                canPayOnline={canPayOnline}
                onPay={() => openPay(item)}
              />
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
  summary: { gap: spacing.md },
  summaryMain: { gap: 2 },
  summaryRow: { flexDirection: "row", gap: spacing.sm },
  summaryItem: { flex: 1, gap: 2 },
  value: { color: colors.text },
  list: { gap: spacing.md },
});
