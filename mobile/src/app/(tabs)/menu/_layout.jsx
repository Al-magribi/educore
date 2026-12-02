// Tab Menu: daftar menu + layar detail (dengan tombol kembali).
import { Stack } from "expo-router";

import { colors, fonts } from "../../../theme/tokens";

// Dibuka langsung dari notifikasi (/menu/attendance): daftar menu tetap ada di
// bawahnya agar tombol kembali berfungsi.
export const unstable_settings = { initialRouteName: "index" };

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
      <Stack.Screen name="attendance" options={{ title: "Absensi" }} />
      <Stack.Screen name="schedule" options={{ title: "Jadwal Pelajaran" }} />
      <Stack.Screen name="subjects" options={{ title: "Mata Pelajaran" }} />
      <Stack.Screen name="subject" options={{ title: "Mata Pelajaran" }} />
      <Stack.Screen name="exams" options={{ title: "Ujian (CBT)" }} />
      <Stack.Screen name="academic" options={{ title: "Laporan Akademik" }} />
      <Stack.Screen name="points" options={{ title: "Poin Siswa" }} />
      <Stack.Screen name="bills" options={{ title: "Pembayaran" }} />
      <Stack.Screen name="pay" options={{ title: "Bayar Tagihan" }} />
      <Stack.Screen name="savings" options={{ title: "Tabungan" }} />
      <Stack.Screen name="class-cash" options={{ title: "Uang Kas Kelas" }} />
      <Stack.Screen name="tahfiz" options={{ title: "Laporan Tahfiz" }} />
      <Stack.Screen name="profile" options={{ title: "Data Siswa" }} />
      <Stack.Screen name="profile-edit" options={{ title: "Ubah Data Siswa" }} />
      <Stack.Screen name="documents" options={{ title: "Berkas Siswa" }} />
    </Stack>
  );
}
