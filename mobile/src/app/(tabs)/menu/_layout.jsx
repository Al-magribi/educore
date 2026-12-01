// Tab Menu: daftar menu + layar detail (dengan tombol kembali).
import { Stack } from "expo-router";

import { colors, fonts } from "../../../theme/tokens";

export default function MenuLayout() {
  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: colors.surface },
        headerTintColor: colors.navy,
        headerTitleStyle: { fontFamily: fonts.bold, fontSize: 18, color: colors.navy },
        headerShadowVisible: false,
        contentStyle: { backgroundColor: colors.bg },
      }}
    >
      <Stack.Screen name="index" options={{ headerShown: false }} />
      <Stack.Screen name="academic" options={{ title: "Laporan Akademik" }} />
      <Stack.Screen name="points" options={{ title: "Poin Siswa" }} />
      <Stack.Screen name="bills" options={{ title: "Pembayaran" }} />
      <Stack.Screen name="pay" options={{ title: "Bayar Tagihan" }} />
      <Stack.Screen name="savings" options={{ title: "Tabungan" }} />
      <Stack.Screen name="tahfiz" options={{ title: "Laporan Tahfiz" }} />
      <Stack.Screen name="profile" options={{ title: "Data Siswa" }} />
      <Stack.Screen name="profile-edit" options={{ title: "Ubah Data Siswa" }} />
      <Stack.Screen name="documents" options={{ title: "Berkas Siswa" }} />
    </Stack>
  );
}
