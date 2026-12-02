// Inbox notifikasi. Ketuk notifikasi absensi → buka Absensi anak & tanggalnya.
import { router } from "expo-router";
import { BellOff, CheckCheck } from "../../ui/icons";
import { useCallback, useMemo } from "react";
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { colors, spacing } from "../../theme/tokens";
import {
  Button,
  EmptyState,
  ErrorState,
  InlineAlert,
  OfflineBanner,
  ScreenHeader,
  Skeleton,
} from "../../ui";
import { getErrorMessage } from "../../api/errors";
import NotificationRow from "./NotificationRow";
import {
  selectUnreadCount,
  useGetNotificationsInfiniteQuery,
  useMarkNotificationsReadMutation,
} from "./api";

export default function NotificationsScreen() {
  const {
    data,
    error,
    isLoading,
    isFetching,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useGetNotificationsInfiniteQuery();
  const [markRead, { isLoading: markingAll }] =
    useMarkNotificationsReadMutation();

  const items = useMemo(
    () => data?.pages.flatMap((p) => p.items) ?? [],
    [data],
  );
  const unread = selectUnreadCount(data);

  const open = useCallback(
    (item) => {
      if (!item.read_at) markRead({ ids: [item.id] });
      const { type, student_id: studentId, date } = item.data ?? {};
      if (type === "attendance") {
        router.navigate(
          {
            pathname: "/menu/attendance",
            params: {
              ...(studentId ? { student_id: String(studentId) } : {}),
              ...(date ? { date } : {}),
            },
          },
          { withAnchor: true },
        );
      }
    },
    [markRead],
  );

  const header = (
    <View style={styles.header}>
      <ScreenHeader
        title="Notifikasi"
        subtitle={unread > 0 ? `${unread} belum dibaca` : undefined}
        right={
          unread > 0 ? (
            <Button
              title="Tandai dibaca"
              variant="text"
              icon={CheckCheck}
              onPress={() => markRead({ all: true })}
              loading={markingAll}
              accessibilityLabel="Tandai semua notifikasi sudah dibaca"
            />
          ) : null
        }
      />
      {/* Gagal memuat halaman berikutnya: data lama tetap tampil. */}
      {error && items.length > 0 ? (
        <InlineAlert tone="danger" message={getErrorMessage(error)} />
      ) : null}
    </View>
  );

  let empty;
  if (isLoading) {
    empty = (
      <View style={styles.skeletons}>
        <Skeleton lines={2} />
        <Skeleton lines={2} />
        <Skeleton lines={2} />
      </View>
    );
  } else if (error) {
    empty = (
      <ErrorState error={error} onRetry={refetch} retrying={isFetching} />
    );
  } else {
    empty = (
      <EmptyState
        icon={BellOff}
        title="Belum ada notifikasi"
        message="Kabar saat kartu dipindai di gerbang sekolah akan muncul di sini."
      />
    );
  }

  return (
    <SafeAreaView edges={["top", "left", "right"]} style={styles.root}>
      <OfflineBanner />
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        renderItem={({ item }) => (
          <NotificationRow item={item} onPress={open} />
        )}
        ListHeaderComponent={header}
        ListEmptyComponent={empty}
        ListFooterComponent={
          isFetchingNextPage ? (
            <ActivityIndicator style={styles.footer} color={colors.primary} />
          ) : null
        }
        ItemSeparatorComponent={Separator}
        contentContainerStyle={styles.content}
        onEndReachedThreshold={0.4}
        onEndReached={() => {
          if (hasNextPage && !isFetching) fetchNextPage();
        }}
        refreshControl={
          <RefreshControl
            refreshing={isFetching && !isLoading && !isFetchingNextPage}
            onRefresh={refetch}
            colors={[colors.primary]}
          />
        }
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
  header: { gap: spacing.md, marginBottom: spacing.lg },
  skeletons: { gap: spacing.md },
  separator: { height: spacing.sm },
  footer: { paddingVertical: spacing.lg },
});
