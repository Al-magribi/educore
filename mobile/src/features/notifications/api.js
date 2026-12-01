import { api } from "../../api/api";

export const NOTIFICATIONS_PAGE_SIZE = 20;

export const notificationsApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Inbox notifikasi, terbaru dulu, halaman per cursor (docs/RANCANGAN.md §4.3). */
    getNotifications: build.infiniteQuery({
      infiniteQueryOptions: {
        initialPageParam: null,
        getNextPageParam: (lastPage) => lastPage?.next_cursor ?? undefined,
      },
      query: ({ pageParam }) => ({
        url: "/api/mobile/notifications",
        params: {
          limit: NOTIFICATIONS_PAGE_SIZE,
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      }),
      providesTags: ["Notifications"],
    }),

    /** Body: { ids: number[] } atau { all: true }. Cache diperbarui lebih dulu. */
    markNotificationsRead: build.mutation({
      query: (body) => ({ url: "/api/mobile/notifications/read", method: "POST", body }),
      async onQueryStarted(body, { dispatch, queryFulfilled }) {
        const readAt = new Date().toISOString();
        const patch = dispatch(
          notificationsApi.util.updateQueryData("getNotifications", undefined, (draft) => {
            markReadInPages(draft.pages, body, readAt);
          }),
        );
        try {
          const { data } = await queryFulfilled;
          if (typeof data?.unread_count === "number") {
            dispatch(
              notificationsApi.util.updateQueryData("getNotifications", undefined, (draft) => {
                for (const page of draft.pages) page.unread_count = data.unread_count;
              }),
            );
          }
        } catch {
          patch.undo();
        }
      },
    }),
  }),
});

/** Menandai item dibaca di semua halaman (mutasi draft immer). */
export function markReadInPages(pages, { ids = [], all = false }, readAt) {
  let changed = 0;
  for (const page of pages) {
    for (const item of page.items) {
      if (!item.read_at && (all || ids.includes(item.id))) {
        item.read_at = readAt;
        changed += 1;
      }
    }
  }
  for (const page of pages) {
    page.unread_count = all ? 0 : Math.max(0, (page.unread_count ?? 0) - changed);
  }
  return changed;
}

/** Jumlah belum dibaca dari halaman pertama (server menghitung total). */
export const selectUnreadCount = (data) => data?.pages?.[0]?.unread_count ?? 0;

export const { useGetNotificationsInfiniteQuery, useMarkNotificationsReadMutation } =
  notificationsApi;
