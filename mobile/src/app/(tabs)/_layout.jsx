// Tab bawah: Beranda, Absensi, Notifikasi (badge belum dibaca), Akun.
import { Tabs } from "expo-router";
import { Bell, CalendarCheck, House, UserRound } from "../../ui/icons";

import { useSessionUser } from "../../features/auth/useSessionUser";
import {
  selectUnreadCount,
  useGetNotificationsInfiniteQuery,
} from "../../features/notifications/api";
import { usePushSetup } from "../../push/usePushSetup";
import { colors, fonts } from "../../theme/tokens";

function icon(Icon) {
  function TabIcon({ color, size }) {
    return <Icon color={color} size={size ?? 24} />;
  }
  return TabIcon;
}

export default function TabsLayout() {
  useSessionUser();
  usePushSetup();
  const { data } = useGetNotificationsInfiniteQuery();
  const unread = selectUnreadCount(data);

  return (
    <Tabs
      backBehavior="initialRoute"
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarLabelStyle: { fontFamily: fonts.semibold, fontSize: 12 },
        tabBarStyle: { backgroundColor: colors.surface, borderTopColor: colors.border },
        tabBarBadgeStyle: { backgroundColor: colors.danger, color: colors.onDark },
      }}
    >
      <Tabs.Screen name="home" options={{ title: "Beranda", tabBarIcon: icon(House) }} />
      <Tabs.Screen
        name="attendance"
        options={{ title: "Absensi", tabBarIcon: icon(CalendarCheck) }}
      />
      <Tabs.Screen
        name="notifications"
        options={{
          title: "Notifikasi",
          tabBarIcon: icon(Bell),
          tabBarBadge: unread > 0 ? (unread > 99 ? "99+" : unread) : undefined,
          tabBarAccessibilityLabel:
            unread > 0 ? `Notifikasi, ${unread} belum dibaca` : "Notifikasi",
        }}
      />
      <Tabs.Screen name="account" options={{ title: "Akun", tabBarIcon: icon(UserRound) }} />
    </Tabs>
  );
}
