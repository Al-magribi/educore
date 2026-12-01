// Riwayat absensi per bulan. Bisa dibuka dari notifikasi dengan anak & tanggal
// tertentu (docs/RANCANGAN.md §3.3).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, RefreshControl, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors, spacing } from "../../theme/tokens";
import {
  AttendanceSummary,
  ChildSwitcher,
  displayName,
  EmptyState,
  ErrorState,
  OfflineBanner,
  ScreenHeader,
  Skeleton,
} from "../../ui";
import { currentMonthJakarta, formatMonth, shiftMonth } from "../../utils/datetime";
import AttendanceDayRow from "./AttendanceDayRow";
import MonthSwitcher from "./MonthSwitcher";
import { useGetAttendanceQuery } from "./api";
import { useChildren } from "./useChildren";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * @param {object} props
 * @param {{ studentId?: number, date?: string }} [props.focus]  dari parameter rute (notifikasi)
 */
export default function AttendanceScreen({ focus }) {
  const listRef = useRef(null);
  const { home, isParent, students, selected, select } = useChildren();
  // Dibuka dari notifikasi: pilih anak, pindah ke bulan tanggal itu, sorot harinya.
  const focusStudentId = focus?.studentId;
  const focusDate = focus?.date && DATE.test(focus.date) ? focus.date : null;
  const focusKey = `${focusStudentId ?? ""}|${focusDate ?? ""}`;

  const [month, setMonth] = useState(() =>
    focusDate ? focusDate.slice(0, 7) : currentMonthJakarta(),
  );
  const [highlightDate, setHighlightDate] = useState(focusDate);
  const [appliedFocusKey, setAppliedFocusKey] = useState(focusKey);

  // Parameter berubah saat tab sudah terbuka (notifikasi lain diketuk):
  // sesuaikan state saat render, bukan di effect.
  if (focusKey !== appliedFocusKey) {
    setAppliedFocusKey(focusKey);
    if (focusDate) {
      setMonth(focusDate.slice(0, 7));
      setHighlightDate(focusDate);
    }
  }

  useEffect(() => {
    if (focusStudentId) select(focusStudentId);
  }, [focusStudentId, select]);

  // Orang tua menunggu daftar anak dari /home sebelum meminta absensi.
  const waitingForChild = home.isLoading || (isParent && !selected);
  const studentId = isParent ? selected?.id : undefined;
  const query = useGetAttendanceQuery({ studentId, month }, { skip: waitingForChild });
  const { data, error, isLoading, isFetching, refetch } = query;

  const items = useMemo(() => data?.items ?? [], [data]);
  const highlightIndex = highlightDate ? items.findIndex((i) => i.date === highlightDate) : -1;

  useEffect(() => {
    if (highlightIndex < 0) return undefined;
    const t = setTimeout(() => {
      listRef.current?.scrollToIndex({ index: highlightIndex, viewPosition: 0.3, animated: true });
    }, 300);
    return () => clearTimeout(t);
  }, [highlightIndex]);

  const changeMonth = useCallback((next) => {
    setHighlightDate(null);
    setMonth(next);
  }, []);

  const changeChild = useCallback(
    (id) => {
      setHighlightDate(null);
      select(id);
    },
    [select],
  );

  const loading = waitingForChild || isLoading;

  const header = (
    <View style={styles.header}>
      <ScreenHeader
        title="Absensi"
        subtitle={isParent && selected ? displayName(selected.full_name) : undefined}
      />
      <ChildSwitcher students={students} selectedId={selected?.id} onSelect={changeChild} />
      <MonthSwitcher month={month} onChange={changeMonth} />
      {loading ? (
        <Skeleton lines={2} />
      ) : data ? (
        <AttendanceSummary summary={data.summary} title={`Ringkasan ${formatMonth(month)}`} />
      ) : null}
    </View>
  );

  let empty = null;
  if (loading) {
    empty = <Skeleton lines={4} />;
  } else if (home.error && !home.data) {
    empty = <ErrorState error={home.error} onRetry={home.refetch} retrying={home.isFetching} />;
  } else if (error) {
    empty = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (isParent && students.length === 0) {
    empty = (
      <EmptyState
        title="Belum ada anak di tahun ajaran ini"
        message="Anak yang terhubung ke akun ini belum terdaftar di kelas pada tahun ajaran aktif. Hubungi sekolah bila ini keliru."
      />
    );
  } else {
    empty = (
      <EmptyState
        title="Belum ada data absensi bulan ini."
        message="Data muncul setelah kartu dipindai di gerbang sekolah."
        actionLabel="Lihat bulan sebelumnya"
        onAction={() => changeMonth(shiftMonth(month, -1))}
      />
    );
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.root}>
      <OfflineBanner />
      <FlatList
        ref={listRef}
        data={loading || error ? [] : items}
        keyExtractor={(item) => item.date}
        renderItem={({ item }) => (
          <AttendanceDayRow item={item} highlighted={item.date === highlightDate} />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        contentContainerStyle={styles.content}
        ItemSeparatorComponent={Separator}
        refreshControl={
          <RefreshControl
            refreshing={isFetching && !isLoading}
            onRefresh={() => {
              home.refetch();
              if (!waitingForChild) refetch();
            }}
            colors={[colors.primary]}
          />
        }
        onScrollToIndexFailed={({ averageItemLength, index }) => {
          listRef.current?.scrollToOffset({ offset: averageItemLength * index, animated: true });
        }}
      />
    </SafeAreaView>
  );
}

function Separator() {
  return <View style={styles.separator} />;
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  content: { padding: spacing.lg, flexGrow: 1 },
  header: { gap: spacing.lg, marginBottom: spacing.lg },
  separator: { height: spacing.sm },
});
