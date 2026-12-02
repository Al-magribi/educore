// Laporan Akademik (siswa & orang tua): rapor bulanan per mapel di periode aktif,
// setara menu "Laporan Akademik" di website.
import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  ChildSwitcher,
  displayName,
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  Skeleton,
} from "../../ui";
import { useChildren } from "../attendance/useChildren";
import ReportMonthSwitcher from "./ReportMonthSwitcher";
import SubjectReportCard from "./SubjectReportCard";
import {
  formatPercent,
  formatReportMonth,
  formatScore,
  neighborMonths,
  subjectHasData,
} from "./academicFormat";
import { useGetAcademicReportQuery } from "./api";

function SummaryCard({ summary, filled }) {
  const items = [
    ["Kehadiran", formatPercent(summary.attendance_percent)],
    ["Sikap", formatScore(summary.attitude_average)],
    ["Formatif", formatScore(summary.formative_average)],
    ["Sumatif", formatScore(summary.summative_average)],
  ];
  return (
    <Card style={styles.summary}>
      <AppText variant="label" tone="heading">
        Rata-rata bulan ini
      </AppText>
      <View style={styles.summaryGrid}>
        {items.map(([label, value]) => (
          <View key={label} style={styles.summaryItem}>
            <AppText variant="caption" tone="muted">
              {label}
            </AppText>
            <AppText variant="heading" style={styles.summaryValue}>
              {value}
            </AppText>
          </View>
        ))}
      </View>
      <AppText variant="caption" tone="muted">
        {filled} dari {summary.subjects} mata pelajaran sudah ada data.
      </AppText>
    </Card>
  );
}

export default function AcademicScreen() {
  const { home, isParent, students, selected, select } = useChildren();
  const [month, setMonth] = useState(null); // null = bulan rapor bawaan dari server
  const [showAll, setShowAll] = useState(false);

  const waitingForChild = home.isLoading || (isParent && !selected);
  const query = useGetAcademicReportQuery(
    { studentId: selected?.id, month },
    { skip: waitingForChild || !selected },
  );
  const { currentData: data, error, isFetching, refetch } = query;

  const changeChild = (id) => {
    setShowAll(false);
    select(id);
  };
  const changeMonth = (next) => {
    setShowAll(false);
    setMonth(next);
  };

  const subjects = data?.subjects ?? [];
  const withData = subjects.filter(subjectHasData);
  const hiddenCount = subjects.length - withData.length;
  const shown = showAll ? subjects : withData;
  const { prev, next } = neighborMonths(data?.months, data?.month);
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
        <ReportMonthSwitcher
          label={formatReportMonth(data.month, data.year)}
          prev={prev}
          next={next}
          onChange={changeMonth}
        />
        <SummaryCard summary={data.summary} filled={withData.length} />
        {withData.length === 0 && !showAll ? (
          <EmptyState
            title="Belum ada nilai bulan ini"
            message="Nilai muncul setelah guru mengisi rapor bulanan. Coba lihat bulan sebelumnya."
            actionLabel={prev ? "Lihat bulan sebelumnya" : undefined}
            onAction={prev ? () => changeMonth(prev) : undefined}
          />
        ) : (
          <View style={styles.list}>
            {shown.map((subject) => (
              <SubjectReportCard key={subject.id} subject={subject} />
            ))}
          </View>
        )}
        {hiddenCount > 0 ? (
          <Button
            variant="text"
            title={
              showAll
                ? "Sembunyikan mapel tanpa data"
                : `Tampilkan ${hiddenCount} mapel tanpa data`
            }
            onPress={() => setShowAll((value) => !value)}
          />
        ) : null}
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
      <ChildSwitcher students={students} selectedId={selected?.id} onSelect={changeChild} />
      {selected && students.length > 0 ? (
        <AppText variant="body" tone="muted">
          {displayName(selected.full_name)}
          {data?.periode_name ? ` · ${data.periode_name}` : ""}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { gap: spacing.md },
  summaryGrid: { flexDirection: "row", flexWrap: "wrap", rowGap: spacing.md },
  summaryItem: {
    width: "50%",
    gap: 2,
    paddingRight: spacing.sm,
  },
  summaryValue: { color: colors.text },
  list: { gap: spacing.md },
});
