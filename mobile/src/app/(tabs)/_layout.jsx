// Tab bawah. Nanti: ikon lucide-react-native, badge belum dibaca di Notifikasi.
import { Tabs } from "expo-router";
import { colors } from "../../theme/tokens";

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: colors.navy,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen name="home" options={{ title: "Beranda" }} />
      <Tabs.Screen name="attendance" options={{ title: "Absensi" }} />
      <Tabs.Screen name="notifications" options={{ title: "Notifikasi" }} />
      <Tabs.Screen name="account" options={{ title: "Akun" }} />
    </Tabs>
  );
}
