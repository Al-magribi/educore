// Mengerjakan ujian CBT di aplikasi (docs/RANCANGAN.md §4.7).
//
// Alur: cek status sesi ("return") → token pengawas bila belum masuk → tiket
// sesi web → halaman ujian web di WebView. Selama halaman ujian terbuka:
// screenshot/rekam layar diblokir, status & navigation bar disembunyikan,
// tombol Back diblokir, dan setiap kali siswa meninggalkan layar ujian
// (aplikasi lain, notifikasi, telepon, bubble, split screen) aplikasi
// mengirim leave/return ke server. Masa tenggang dan pelanggaran dihitung server.
import { StatusBar } from "expo-status-bar";
import { NavigationBar } from "expo-navigation-bar";
import { router, useLocalSearchParams } from "expo-router";
import { usePreventScreenCapture } from "expo-screen-capture";
import { useCallback, useEffect, useRef, useState } from "react";
import { BackHandler, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { useSelector } from "react-redux";

import { getErrorMessage } from "../../api/errors";
import { colors, spacing } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  ErrorState,
  InlineAlert,
  OfflineBanner,
  Screen,
  ScreenHeader,
  Skeleton,
  TextField,
} from "../../ui";
import { ChevronLeft, LogIn } from "../../ui/icons";
import {
  useCreateWebSessionMutation,
  useEnterExamMutation,
  useGetExamsQuery,
  useReportExamAwayMutation,
} from "./api";
import {
  buildExamPagePath,
  buildWebSessionUrl,
  examStatusOutcome,
  isRetryableError,
  isSchoolUrl,
  pageMessageScript,
  parsePageMessage,
  retry,
} from "./examSession";
import { useExamGuard, useMultiWindow } from "./useExamGuard";

const BACK_HINT_MS = 3000;
const RULES =
  "Selama ujian, jangan keluar dari aplikasi. Membuka notifikasi, aplikasi lain, atau layar terpisah dihitung keluar ujian. Kembali sebelum hitungan habis agar tidak tercatat pelanggaran.";

export default function ExamSessionScreen() {
  usePreventScreenCapture("cbt-exam");

  const params = useLocalSearchParams();
  const examId = Number(params.id);
  const examName = typeof params.name === "string" ? params.name : "";
  const baseUrl = useSelector((state) => state.school.baseUrl);
  const { data: examList } = useGetExamsQuery();
  const examWebPath = examList?.exam_web_path;
  const multiWindow = useMultiWindow();

  const [reportAway] = useReportExamAwayMutation();
  const [createWebSession] = useCreateWebSessionMutation();
  const [enterExam, { isLoading: entering }] = useEnterExamMutation();

  // checking | token | opening | web | ended | error
  const [phase, setPhase] = useState("checking");
  const [outcome, setOutcome] = useState(null);
  const [error, setError] = useState(null);
  const [uri, setUri] = useState(null);
  const [token, setToken] = useState("");
  const [tokenError, setTokenError] = useState(null);
  const [backHint, setBackHint] = useState(false);
  const webRef = useRef(null);
  const pendingLeave = useRef(null);

  const sendAway = useCallback(
    (action) =>
      retry(() => reportAway({ examId, action }).unwrap(), { shouldRetry: isRetryableError }),
    [examId, reportAway],
  );

  const end = useCallback((nextOutcome) => {
    setOutcome(nextOutcome);
    setPhase("ended");
  }, []);

  const openWebPage = useCallback(async () => {
    setPhase("opening");
    setError(null);
    try {
      const { code } = await createWebSession().unwrap();
      const path = buildExamPagePath(examWebPath, { id: examId, name: examName });
      setUri(buildWebSessionUrl(baseUrl, code, path));
      setPhase("web");
    } catch (e) {
      setError(e);
      setPhase("error");
    }
  }, [baseUrl, createWebSession, examId, examName, examWebPath]);

  // "return" di awal: menutup catatan keluar yang tertinggal (aplikasi ditutup
  // paksa saat ujian) dan sekaligus membaca status sesi.
  const check = useCallback(async () => {
    setPhase("checking");
    setError(null);
    try {
      const payload = await sendAway("return");
      if (payload?.kicked) return end(examStatusOutcome("pelanggaran"));
      return openWebPage();
    } catch (e) {
      const statusOutcome = examStatusOutcome(e?.data?.status);
      if (e?.data?.status === "belum_masuk") return setPhase("token");
      if (statusOutcome) return end(statusOutcome);
      setError(e);
      return setPhase("error");
    }
  }, [end, openWebPage, sendAway]);

  // Mulai hanya di layar penuh (bukan split screen).
  const started = useRef(false);
  useEffect(() => {
    if (multiWindow || started.current || !Number.isInteger(examId)) return;
    started.current = true;
    check();
  }, [check, examId, multiWindow]);

  const submitToken = async () => {
    const value = token.trim();
    if (!value) {
      setTokenError("Token ujian wajib diisi.");
      return;
    }
    setTokenError(null);
    try {
      await enterExam({ examId, token: value }).unwrap();
      openWebPage();
    } catch (e) {
      const statusOutcome = examStatusOutcome(e?.data?.status);
      if (statusOutcome?.resume) return openWebPage();
      if (statusOutcome) return end(statusOutcome);
      return setTokenError(getErrorMessage(e));
    }
  };

  const postToPage = useCallback((message) => {
    webRef.current?.injectJavaScript(pageMessageScript(message));
  }, []);

  const onLeave = useCallback(() => {
    postToPage({ type: "leave" });
    pendingLeave.current = sendAway("leave").catch(() => null);
  }, [postToPage, sendAway]);

  const onReturn = useCallback(async () => {
    const leave = pendingLeave.current;
    pendingLeave.current = null;
    await leave;
    const payload = await sendAway("return").catch(() => null);
    postToPage({ type: "return", payload });
    if (payload?.kicked) end(examStatusOutcome("pelanggaran"));
  }, [end, postToPage, sendAway]);

  const inExam = phase === "web";
  useExamGuard({ enabled: inExam, onLeave, onReturn });

  // Back diblokir selama ujian; keluar lewat tombol Selesai di halaman.
  useEffect(() => {
    if (!inExam) return undefined;
    let timer;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setBackHint(true);
      clearTimeout(timer);
      timer = setTimeout(() => setBackHint(false), BACK_HINT_MS);
      return true;
    });
    return () => {
      clearTimeout(timer);
      subscription.remove();
    };
  }, [inExam]);

  const onPageMessage = (event) => {
    const message = parsePageMessage(event.nativeEvent.data);
    if (!message) return;
    if (message.type === "exam:finished") {
      end({ tone: "success", message: "Ujian berhasil dikumpulkan." });
    } else if (message.type === "exam:kicked") {
      end(examStatusOutcome("pelanggaran"));
    } else if (message.type === "exam:closed") {
      end(examStatusOutcome(message.status) ?? { tone: "info", message: "Ujian ditutup." });
    }
  };

  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/menu/exams");
  };

  if (inExam && uri) {
    return (
      <SafeAreaView style={styles.web} edges={["top", "bottom", "left", "right"]}>
        <StatusBar hidden />
        <NavigationBar hidden />
        <OfflineBanner />
        {backHint ? (
          <InlineAlert
            tone="info"
            message="Untuk keluar, gunakan tombol Selesai di halaman ujian."
            style={styles.hint}
          />
        ) : null}
        <WebView
          ref={webRef}
          source={{ uri }}
          style={styles.web}
          onMessage={onPageMessage}
          onShouldStartLoadWithRequest={(request) => isSchoolUrl(request.url, baseUrl)}
          setSupportMultipleWindows={false}
          startInLoadingState
          renderLoading={() => (
            <View style={styles.loading}>
              <Skeleton lines={8} />
            </View>
          )}
          onError={() => {
            setError({ data: { message: "Halaman ujian gagal dimuat." } });
            setPhase("error");
          }}
          onRenderProcessGone={() => openWebPage()}
        />
      </SafeAreaView>
    );
  }

  let body;
  if (multiWindow && phase !== "ended") {
    body = (
      <InlineAlert
        tone="warning"
        title="Mode layar terpisah"
        message="Tutup mode layar terpisah untuk memulai ujian."
      />
    );
  } else if (phase === "checking" || phase === "opening" || phase === "web") {
    body = <Skeleton lines={5} />;
  } else if (phase === "error") {
    body = <ErrorState error={error} onRetry={check} />;
  } else if (phase === "ended") {
    body = (
      <>
        <InlineAlert tone={outcome?.tone ?? "info"} message={outcome?.message ?? "Ujian ditutup."} />
        <Button title="Kembali ke daftar ujian" variant="secondary" onPress={goBack} block />
      </>
    );
  } else {
    body = (
      <Card style={styles.card}>
        <AppText variant="heading">Masukkan token ujian</AppText>
        <AppText tone="muted">Token diberikan oleh pengawas ujian.</AppText>
        <TextField
          label="Token ujian"
          value={token}
          onChangeText={setToken}
          error={tokenError}
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="go"
          onSubmitEditing={submitToken}
          accessibilityLabel="Token ujian"
        />
        <InlineAlert tone="warning" message={RULES} />
        <Button title="Mulai ujian" icon={LogIn} onPress={submitToken} loading={entering} block />
      </Card>
    );
  }

  return (
    <Screen edges={["top", "left", "right", "bottom"]}>
      <Button
        title="Kembali"
        variant="text"
        icon={ChevronLeft}
        onPress={goBack}
        style={styles.back}
      />
      <ScreenHeader title={examName || "Ujian"} subtitle="Ujian (CBT)" />
      <View style={styles.body}>{body}</View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: colors.surface },
  loading: { ...StyleSheet.absoluteFillObject, padding: spacing.lg, backgroundColor: colors.surface },
  hint: { marginHorizontal: spacing.lg, marginTop: spacing.sm },
  back: { alignSelf: "flex-start" },
  body: { gap: spacing.md, marginTop: spacing.lg },
  card: { gap: spacing.md },
});
