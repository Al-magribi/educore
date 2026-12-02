// Root layout: Redux, font Open Sans, splash, handler notifikasi, baca sekolah & token tersimpan,
// listener foreground/online untuk refetch, cek ulang app-info, dan guard rute.
import {
  OpenSans_400Regular,
  OpenSans_600SemiBold,
  OpenSans_700Bold,
  useFonts,
} from "@expo-google-fonts/open-sans";
import { Stack } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
import { Provider, useDispatch, useSelector } from "react-redux";

import { setupAppListeners, store } from "../api/store";
import AnimatedSplash from "../features/app/AnimatedSplash";
import { bootstrap } from "../features/app/bootstrap";
import { selectSession } from "../features/auth/sessionSlice";
import BlockedScreen from "../features/school/BlockedScreen";
import { selectSchool } from "../features/school/schoolSlice";
import { useSchoolInfoRefresh } from "../features/school/useSchoolInfoRefresh";
import { configureForegroundHandler } from "../push/notifications";

SplashScreen.preventAutoHideAsync().catch(() => {});
configureForegroundHandler();

export default function RootLayout() {
  return (
    <Provider store={store}>
      <AppShell />
    </Provider>
  );
}

function AppShell() {
  const dispatch = useDispatch();
  const school = useSelector(selectSchool);
  const session = useSelector(selectSession);
  const [fontsLoaded, fontError] = useFonts({
    OpenSans_400Regular,
    OpenSans_600SemiBold,
    OpenSans_700Bold,
  });
  const { refetch: recheckSchool } = useSchoolInfoRefresh();

  useEffect(() => {
    bootstrap(dispatch);
    return setupAppListeners(dispatch);
  }, [dispatch]);

  // Font gagal dimuat bukan alasan memblokir aplikasi: pakai font sistem.
  const fontsReady = fontsLoaded || Boolean(fontError);
  const ready =
    fontsReady && school.status !== "unknown" && session.status !== "unknown";
  const [splashDone, setSplashDone] = useState(false);
  const finishSplash = useCallback(() => setSplashDone(true), []);

  // Splash native hanya menunggu font; setelah itu AnimatedSplash (yang memakai
  // Open Sans) mengambil alih sampai sekolah & sesi terbaca.
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync().catch(() => {});
  }, [fontsReady]);

  if (!fontsReady) return null;

  return (
    <>
      <StatusBar style={splashDone ? "dark" : "light"} />
      {ready ? (
        <AppContent school={school} session={session} onRetry={recheckSchool} />
      ) : null}
      {splashDone ? null : (
        <AnimatedSplash ready={ready} onFinish={finishSplash} />
      )}
    </>
  );
}

function AppContent({ school, session, onRetry }) {
  if (school.blocked)
    return <BlockedScreen blocked={school.blocked} onRetry={onRetry} />;

  const hasSchool = school.status === "selected";
  const signedIn = hasSchool && session.status === "signedIn";

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Screen name="index" />
      <Stack.Protected guard={!hasSchool}>
        <Stack.Screen name="(onboarding)/school" />
      </Stack.Protected>
      <Stack.Protected guard={hasSchool && !signedIn}>
        <Stack.Screen name="(auth)/login" />
      </Stack.Protected>
      <Stack.Protected guard={signedIn}>
        <Stack.Screen name="(tabs)" />
        {/* Layar ujian CBT penuh, tanpa tab bar (docs/RANCANGAN.md §4.7). */}
        <Stack.Screen name="exam" options={{ gestureEnabled: false }} />
      </Stack.Protected>
    </Stack>
  );
}
