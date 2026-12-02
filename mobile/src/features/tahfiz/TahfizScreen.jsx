// Laporan Tahfiz (siswa & orang tua): capaian hafalan, target per rencana, dan setoran
// terakhir, setara menu "Laporan Tahfiz" di website.
import { StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../../theme/tokens";
import {
  AppText,
  Card,
  ChildSwitcher,
  displayName,
  EmptyState,
  ErrorState,
  InlineAlert,
  ProgressBar,
  Screen,
  Skeleton,
  StatusBadge,
} from "../../ui";
import { formatDateLong } from "../../utils/datetime";
import { formatPercent } from "../academic/academicFormat";
import { useChildren } from "../attendance/useChildren";
import { useGetTahfizReportQuery } from "./api";

const numberFormat = new Intl.NumberFormat("id-ID");

function Stat({ label, value }) {
  return (
    <View style={styles.stat}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="label" style={styles.statValue}>
        {value}
      </AppText>
    </View>
  );
}

function SummaryCard({ data }) {
  const { summary } = data;
  return (
    <Card style={styles.summary}>
      <AppText variant="caption" tone="muted">
        Capaian hafalan
      </AppText>
      <View style={styles.percentRow}>
        <AppText variant="title">{formatPercent(summary.completion_percent)}</AppText>
        <AppText variant="body" tone="muted">
          {numberFormat.format(summary.achieved_ayahs)} dari {numberFormat.format(summary.target_ayahs)} ayat
        </AppText>
      </View>
      <ProgressBar percent={summary.completion_percent} label="Capaian hafalan" />
      <View style={styles.statRow}>
        <Stat label="Setoran" value={numberFormat.format(summary.total_records)} />
        <Stat label="Ziyadah" value={numberFormat.format(summary.ziyadah_records)} />
        <Stat
          label="Setoran terakhir"
          value={summary.last_record_date ? formatDateLong(summary.last_record_date) : "–"}
        />
      </View>
      {data.periode_name ? (
        <AppText variant="caption" tone="muted">
          Periode {data.periode_name}
        </AppText>
      ) : null}
    </Card>
  );
}

function TargetCard({ target }) {
  return (
    <Card style={styles.target}>
      <View style={styles.targetTop}>
        <AppText variant="label" style={styles.targetTitle}>
          {target.title}
        </AppText>
        <StatusBadge
          label={target.completed ? "Tuntas" : "Proses"}
          tone={target.completed ? "success" : "info"}
        />
      </View>
      <ProgressBar percent={target.percent} label={`Capaian ${target.title}`} />
      <AppText variant="caption" tone="muted">
        {formatPercent(target.percent)} · {numberFormat.format(target.achieved_ayahs)} dari{" "}
        {numberFormat.format(target.target_ayahs)} ayat
      </AppText>
      {target.items.length > 0 ? (
        <View style={styles.items}>
          {target.items.map((item) => (
            <View key={item} style={styles.itemChip}>
              <AppText variant="caption" style={styles.itemText}>
                {item}
              </AppText>
            </View>
          ))}
        </View>
      ) : null}
      {target.notes ? <AppText variant="body">{target.notes}</AppText> : null}
    </Card>
  );
}

function RecordRow({ record }) {
  const grades = [
    record.fluency ? `Kelancaran ${record.fluency}` : null,
    record.tajweed ? `Tajwid ${record.tajweed}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const info = [record.date ? formatDateLong(record.date) : null, record.recorded_by]
    .filter(Boolean)
    .join(" · ");
  return (
    <Card style={styles.record}>
      <View style={styles.targetTop}>
        <AppText variant="label" style={styles.targetTitle}>
          {record.range}
        </AppText>
        <StatusBadge label={record.activity} tone="info" />
      </View>
      {grades ? <AppText variant="body">{grades}</AppText> : null}
      {record.note ? (
        <AppText variant="body" tone="muted">
          {record.note}
        </AppText>
      ) : null}
      {info ? (
        <AppText variant="caption" tone="muted">
          {info}
        </AppText>
      ) : null}
    </Card>
  );
}

export default function TahfizScreen() {
  const { home, isParent, students, selected, select } = useChildren();
  const waitingForChild = home.isLoading || (isParent && !selected);
  const { currentData: data, error, isFetching, refetch } = useGetTahfizReportQuery(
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
        <SummaryCard data={data} />
        <View style={styles.section}>
          <AppText variant="heading">Target hafalan</AppText>
          {data.targets.length === 0 ? (
            <EmptyState
              title="Belum ada target hafalan"
              message="Target muncul setelah sekolah menetapkan rencana hafalan untuk kelas ini."
            />
          ) : (
            data.targets.map((target) => <TargetCard key={target.id} target={target} />)
          )}
        </View>
        <View style={styles.section}>
          <AppText variant="heading">Setoran terakhir</AppText>
          {data.records.length === 0 ? (
            <EmptyState
              title="Belum ada setoran"
              message="Setoran hafalan yang dicatat musyrif akan muncul di sini."
            />
          ) : (
            data.records.map((record) => <RecordRow key={record.id} record={record} />)
          )}
        </View>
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
  summary: { gap: spacing.sm },
  percentRow: { flexDirection: "row", alignItems: "baseline", gap: spacing.sm, flexWrap: "wrap" },
  statRow: { flexDirection: "row", gap: spacing.sm, marginTop: spacing.xs },
  stat: { flex: 1, gap: 2 },
  statValue: { color: colors.text },
  section: { gap: spacing.md },
  target: { gap: spacing.sm },
  targetTop: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  targetTitle: { flex: 1, color: colors.text, fontSize: 15 },
  items: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
  itemChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 2,
    borderRadius: radius.sm,
    backgroundColor: colors.ice,
  },
  itemText: { color: colors.navy },
  record: { gap: spacing.xs },
});
