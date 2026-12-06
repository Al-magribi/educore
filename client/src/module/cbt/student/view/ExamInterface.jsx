import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Button,
  Card,
  Col,
  Divider,
  Alert,
  Flex,
  Grid,
  Layout,
  Modal,
  Row,
  Skeleton,
  Space,
  Steps,
  Tag,
  Typography,
  message,
} from "antd";
import {
  AlarmClock,
  BookOpenCheck,
  CloudUpload,
  Download,
  Maximize,
  TriangleAlert,
  UserRound,
} from "lucide-react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useSelector } from "react-redux";
import {
  useFinishStudentExamMutation,
  useGetStudentExamAnswersQuery,
  useGetStudentExamQuestionsQuery,
  useMarkStudentExamViolationMutation,
} from "../../../../service/cbt/ApiExam";
import ProgressPanel from "../components/ProgressPanel";
import QuestionListPanel from "../components/QuestionListPanel";
import QuestionListModal from "../components/QuestionListModal";
import QuestionContent from "../components/QuestionContent";
import RichContentViewer from "../../components/RichContentViewer";
import ExamActions from "../components/ExamActions";
import { museColors, museOnColor, museRadius, museShadow } from "../../../../config/theme";
import { isInExamApp, postToExamApp, subscribeExamApp } from "../appBridge";
import {
  FULLSCREEN_CHANGE_EVENTS,
  SURFACE_SETTLE_MS,
  detectSurfaceIssue,
  exitExamFullscreen,
  isFullscreenSupported,
  isInFullscreen,
  requestExamFullscreen,
} from "../examSurface";
import { CardTitle } from "../../../../components/ui/muse";
import SignalIndicator from "../../components/SignalIndicator";
import {
  NETWORK_PING_INTERVAL_MS,
  qualityFromRtt,
} from "../../networkQuality";
import {
  applySyncResults,
  downloadLocalAnswers,
  hasAnswerValue,
  listPendingAnswers,
  markLocalExamFinished,
  openAttemptStore,
  pruneLocalAnswers,
  reconcileWithServer,
  recordLocalAnswer,
} from "../localAnswers";
import { useAnswerSync } from "../useAnswerSync";

// Jeda sebelum mengirim perubahan jawaban. Pilihan ganda dikirim hampir
// langsung; ketikan uraian/isian dikumpulkan dulu.
const SYNC_DELAY_CHOICE_MS = 150;
const SYNC_DELAY_TEXT_MS = 800;
// Jeda sebelum mengulang penyelesaian otomatis (waktu habis) yang gagal.
const AUTO_FINISH_RETRY_MS = 5000;
// Pesan keluar/kembali yang gagal terkirim dicoba lagi dengan jeda ini (maks).
const VIOLATION_RETRY_MAX_MS = 10000;
// Bila konfirmasi "kembali" belum datang selama ini, tutup layar peringatan
// dan biarkan siswa lanjut; konfirmasinya tetap dikirim di belakang.
const RETURN_WAIT_MS = 2500;

const FINISH_STEPS = [
  "Menyimpan jawaban terakhir",
  "Mengirim jawaban dan menutup ujian",
  "Selesai",
];

// Petunjuk kembali ke layar ujian, sesuai jenis keluar yang sedang terjadi.
const RETURN_HINTS = {
  hidden: "Kembali ke halaman ujian ini.",
  fullscreen_exit: "Tekan tombol di bawah untuk kembali ke layar penuh.",
  split:
    "Tutup split screen atau jendela mengambang, lalu kembalikan browser ke ukuran penuh.",
  blur: "Ketuk atau klik halaman ujian ini untuk kembali.",
};

const { Content } = Layout;
const { Title, Text } = Typography;
const { useBreakpoint } = Grid;

const formatTime = (seconds) => {
  const safeSeconds = Math.max(0, seconds);
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const secs = safeSeconds % 60;
  const pad = (value) => String(value).padStart(2, "0");
  return `${pad(hours)}:${pad(minutes)}:${pad(secs)}`;
};

const ExamInterface = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const user = useSelector((state) => state.auth?.user);
  const screens = useBreakpoint();
  const isSmallScreen = !screens.md;
  const [isQuestionListOpen, setIsQuestionListOpen] = useState(false);
  const [openPanels, setOpenPanels] = useState({
    progress: true,
    daftar: true,
  });

  const examNameParam = searchParams.get("exam_name");
  const examId = searchParams.get("exam_id");

  const {
    data: examData,
    isLoading: isExamLoading,
    isError: isExamError,
    error: examError,
  } = useGetStudentExamQuestionsQuery({ exam_id: examId }, { skip: !examId });
  const { data: savedAnswers } = useGetStudentExamAnswersQuery(
    { exam_id: examId },
    { skip: !examId },
  );

  const examInfo = examData?.exam;
  const examName = examInfo?.name
    ? examInfo.name
    : examNameParam
      ? examNameParam.replaceAll("-", " ")
      : "Ujian Semester";

  useEffect(() => {
    document.title = examName;
  }, [examName]);

  // Di WebView aplikasi, keluar dari halaman ujian = kabari aplikasi agar ia
  // menutup layar ujian (bukan pindah ke daftar ujian web).
  const inApp = useMemo(() => isInExamApp(), []);
  const leaveExamPage = useCallback(
    (appMessage) => {
      if (inApp) {
        postToExamApp(appMessage);
        return;
      }
      navigate("/siswa/jadwal-ujian");
    },
    [inApp, navigate],
  );

  useEffect(() => {
    if (!isExamError || !examError) return;
    if (examError?.status !== 403) return;
    const status = examError?.data?.status;
    if (
      status === "belum_masuk" ||
      status === "selesai" ||
      status === "pelanggaran"
    ) {
      leaveExamPage({ type: "exam:closed", status });
    }
  }, [isExamError, examError, leaveExamPage]);

  const totalMinutes = examInfo?.duration_minutes || 90;
  const sessionStartAt = examInfo?.session?.start_at;
  const sessionEndAt = examInfo?.session?.end_at;
  const sessionRemainingSeconds = examInfo?.session?.remaining_seconds;
  const isCountdownReady = Boolean(
    user?.id &&
      examInfo?.id &&
      sessionStartAt &&
      !isExamLoading &&
      !isExamError,
  );
  const initialRemainingSeconds = useMemo(() => {
    if (!isCountdownReady) return null;
    if (Number.isFinite(sessionRemainingSeconds)) {
      return Math.max(0, Number(sessionRemainingSeconds));
    }
    if (sessionEndAt) {
      const endMs = new Date(sessionEndAt).getTime();
      if (!Number.isNaN(endMs)) {
        const diffSeconds = Math.round((endMs - Date.now()) / 1000);
        return Math.max(0, diffSeconds);
      }
    }
    const startMs = new Date(sessionStartAt).getTime();
    if (Number.isNaN(startMs)) return totalMinutes * 60;
    const endMs = startMs + totalMinutes * 60 * 1000;
    const diffSeconds = Math.round((endMs - Date.now()) / 1000);
    return Math.max(0, diffSeconds);
  }, [
    isCountdownReady,
    sessionRemainingSeconds,
    sessionEndAt,
    sessionStartAt,
    totalMinutes,
  ]);
  const violationTolerance =
    Number(examInfo?.violation_tolerance) > 0
      ? Number(examInfo.violation_tolerance)
      : 3;
  const violationDurationSeconds =
    Number(examInfo?.violation_duration_seconds) > 0
      ? Number(examInfo.violation_duration_seconds)
      : 5;
  const sessionStrike = Math.max(
    0,
    (Number(examInfo?.session?.violation_count) || 0) -
      (Number(examInfo?.session?.violation_baseline) || 0),
  );
  const [remainingSeconds, setRemainingSeconds] = useState(null);
  const [finishExam] = useFinishStudentExamMutation();
  const [markViolation] = useMarkStudentExamViolationMutation();
  const [isAutoFinishing, setIsAutoFinishing] = useState(false);
  const [strikeCount, setStrikeCount] = useState(0);
  const [awayOpen, setAwayOpen] = useState(false);
  const [awayRemaining, setAwayRemaining] = useState(violationDurationSeconds);
  const [awayPhase, setAwayPhase] = useState("counting");
  const finishLockRef = useRef(false);
  const awayActiveRef = useRef(false);
  const expireSentRef = useRef(false);
  const leftAtRef = useRef(null);
  const strikeRef = useRef(0);
  const durationRef = useRef(violationDurationSeconds);
  const kickedRedirectRef = useRef(false);
  const returnStartedRef = useRef(false);

  // Layar penuh dipakai bila browser mendukungnya untuk elemen halaman
  // (desktop, Android, iPad). Safari iPhone tidak mendukung → tidak diwajibkan;
  // pindah aplikasi/tab tetap terdeteksi lewat visibilitychange dan blur.
  const fullscreenSupported = useMemo(
    () => !inApp && isFullscreenSupported(),
    [inApp],
  );
  // Browser menolak requestFullscreen (mis. kebijakan perangkat): ujian tetap
  // berjalan dengan deteksi lainnya, bukan mengunci siswa di gerbang.
  const [fullscreenBlocked, setFullscreenBlocked] = useState(false);
  const [fullscreenArmed, setFullscreenArmed] = useState(false);
  const [surfaceIssue, setSurfaceIssue] = useState(null);
  const fullscreenRequired = fullscreenSupported && !fullscreenBlocked;
  const surfaceRef = useRef({ fullscreenRequired, fullscreenArmed });
  const surfaceIssueRef = useRef(null);
  const showFullscreenGate =
    isCountdownReady && fullscreenRequired && !fullscreenArmed;

  useEffect(() => {
    surfaceRef.current = { fullscreenRequired, fullscreenArmed };
  }, [fullscreenRequired, fullscreenArmed]);

  useEffect(() => {
    if (!fullscreenSupported) return undefined;
    const onFullscreenChange = () => {
      if (isInFullscreen()) setFullscreenArmed(true);
    };
    FULLSCREEN_CHANGE_EVENTS.forEach((name) =>
      document.addEventListener(name, onFullscreenChange),
    );
    return () => {
      FULLSCREEN_CHANGE_EVENTS.forEach((name) =>
        document.removeEventListener(name, onFullscreenChange),
      );
      // Keluar dari halaman ujian (selesai, dikeluarkan, kembali) → lepas layar penuh.
      exitExamFullscreen();
    };
  }, [fullscreenSupported]);

  const handleEnterFullscreen = useCallback(async () => {
    try {
      await requestExamFullscreen();
      setFullscreenArmed(true);
    } catch {
      setFullscreenBlocked(true);
      message.warning(
        "Browser menolak layar penuh. Ujian tetap berjalan, dan keluar dari halaman ujian tetap tercatat sebagai pelanggaran.",
      );
    }
  }, []);

  useEffect(() => {
    if (!isCountdownReady) return;
    setRemainingSeconds(initialRemainingSeconds);
  }, [isCountdownReady, initialRemainingSeconds]);

  useEffect(() => {
    if (!isCountdownReady || typeof remainingSeconds !== "number") return;
    const timer = setInterval(() => {
      setRemainingSeconds((prev) =>
        typeof prev === "number" ? Math.max(0, prev - 1) : prev,
      );
    }, 1000);
    return () => clearInterval(timer);
  }, [isCountdownReady, remainingSeconds]);

  // Kualitas koneksi: ukur waktu bolak-balik ke server berkala, tampilkan ke
  // siswa, dan laporkan ke pengawas (tab Kehadiran).
  const [network, setNetwork] = useState({ quality: null, rtt: null });
  // Jumlah jawaban tertunda di perangkat, ikut dilaporkan ke pengawas.
  const pendingCountRef = useRef(0);
  useEffect(() => {
    if (!isCountdownReady || !examId) return undefined;
    let cancelled = false;
    let lastRtt = null;
    let lastQuality = null;

    const ping = async () => {
      if (!navigator.onLine) {
        if (!cancelled) setNetwork({ quality: "offline", rtt: null });
        lastQuality = "offline";
        lastRtt = null;
        return;
      }
      const startedAt = performance.now();
      try {
        const response = await fetch(`/api/cbt/student-exams/${examId}/network`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rtt_ms: lastRtt,
            quality: lastQuality,
            pending_answers: pendingCountRef.current,
          }),
          cache: "no-store",
        });
        if (!response.ok) throw new Error(String(response.status));
        const rtt = Math.round(performance.now() - startedAt);
        lastRtt = rtt;
        lastQuality = qualityFromRtt(rtt, true);
        if (!cancelled) setNetwork({ quality: lastQuality, rtt });
      } catch {
        lastRtt = null;
        lastQuality = "offline";
        if (!cancelled) setNetwork({ quality: "offline", rtt: null });
      }
    };

    void ping();
    const timer = window.setInterval(ping, NETWORK_PING_INTERVAL_MS);
    const onOnlineChange = () => void ping();
    window.addEventListener("online", onOnlineChange);
    window.addEventListener("offline", onOnlineChange);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener("online", onOnlineChange);
      window.removeEventListener("offline", onOnlineChange);
    };
  }, [examId, isCountdownReady]);

  useEffect(() => {
    durationRef.current = violationDurationSeconds;
  }, [violationDurationSeconds]);

  useEffect(() => {
    strikeRef.current = sessionStrike;
    setStrikeCount(sessionStrike);
  }, [examId, sessionStrike]);

  const applyViolationPayload = useCallback(
    (payload) => {
      if (!payload) return false;
      const nextStrike = Number(payload.strike_count);
      if (Number.isFinite(nextStrike)) {
        strikeRef.current = nextStrike;
        setStrikeCount(nextStrike);
      }
      if (!payload.kicked || kickedRedirectRef.current) return Boolean(payload.kicked);
      kickedRedirectRef.current = true;
      setAwayPhase("recorded");
      setAwayRemaining(0);
      setAwayOpen(true);
      message.error(
        "Batas pelanggaran tercapai. Anda dikeluarkan dari ujian dan harus meminta izin pengawas.",
      );
      window.setTimeout(() => {
        leaveExamPage({ type: "exam:kicked" });
      }, 1400);
      return true;
    },
    [leaveExamPage],
  );

  useEffect(() => {
    if (!isCountdownReady || !examId) return;

    let disposed = false;
    let chain = Promise.resolve();
    // Penanda kejadian keluar; respons "return" yang datang terlambat tidak
    // mengubah layar bila siswa sudah keluar lagi.
    let episode = 0;
    const sleep = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));

    // Pesan keluar/kembali dikirim berurutan. Dengan retry, yang gagal karena
    // koneksi dicoba lagi, agar server tidak tertinggal dengan status "sedang
    // keluar" lalu menghitung pelanggaran untuk siswa yang sudah kembali.
    const sendAway = (action, extra = {}, { retry = false } = {}) => {
      const run = async () => {
        for (let attempt = 0; !disposed; attempt += 1) {
          try {
            return await markViolation({ exam_id: examId, action, ...extra }).unwrap();
          } catch (error) {
            const status = Number(error?.status);
            const transient =
              !Number.isFinite(status) ||
              status >= 500 ||
              status === 408 ||
              status === 429;
            if (!retry || !transient) return null;
            await sleep(Math.min(VIOLATION_RETRY_MAX_MS, 1000 * 2 ** attempt));
          }
        }
        return null;
      };
      const result = chain.then(run);
      chain = result.catch(() => null);
      return result;
    };

    const onHide = (reason) => {
      if (finishLockRef.current || awayActiveRef.current || kickedRedirectRef.current) {
        return;
      }
      episode += 1;
      awayActiveRef.current = true;
      expireSentRef.current = false;
      returnStartedRef.current = false;
      leftAtRef.current = Date.now();
      setAwayPhase("counting");
      setAwayRemaining(durationRef.current);
      setAwayOpen(true);
      // Di aplikasi, "leave" sudah dikirim native.
      if (!inApp) void sendAway("leave", reason ? { reason } : {}, { retry: true });
    };

    // appPayload: respons "return" yang dikirim aplikasi (undefined di browser).
    const onShow = (appPayload) => {
      if (!awayActiveRef.current || returnStartedRef.current) return;
      returnStartedRef.current = true;
      const myEpisode = episode;
      const elapsedMs = leftAtRef.current
        ? Date.now() - leftAtRef.current
        : durationRef.current * 1000;
      const elapsed = Math.floor(elapsedMs / 1000);
      setAwayRemaining(Math.max(0, durationRef.current - elapsed));

      let released = false;
      const release = () => {
        if (released) return;
        released = true;
        awayActiveRef.current = false;
        leftAtRef.current = null;
      };
      // Lama keluar diukur di sini dan ikut dikirim: bila konfirmasi baru
      // sampai setelah masa tenggang karena koneksi, server tetap memakai
      // lama keluar yang sebenarnya.
      const settled = inApp
        ? Promise.resolve(appPayload || null)
        : sendAway("return", { away_seconds: elapsed }, { retry: true });
      const slowTimer = inApp
        ? null
        : window.setTimeout(() => {
            if (episode !== myEpisode) return;
            release();
            setAwayOpen(false);
          }, RETURN_WAIT_MS);

      void settled.then((payload) => {
        if (slowTimer) window.clearTimeout(slowTimer);
        const isCurrent = episode === myEpisode;
        const wasReleased = released;
        if (isCurrent) release();
        if (!payload) {
          if (isCurrent) setAwayOpen(false);
          return;
        }
        const strikeBefore = strikeRef.current;
        const kicked = applyViolationPayload(payload);
        if (kicked || !isCurrent) return;
        const nextStrike = Number(payload.strike_count);
        const strikeIncreased =
          Number.isFinite(nextStrike) && nextStrike > strikeBefore;
        if (payload.recorded || strikeIncreased) {
          setAwayPhase("recorded");
          setAwayRemaining(0);
          setAwayOpen(true);
          window.setTimeout(() => setAwayOpen(false), 1600);
          return;
        }
        if (wasReleased) return;
        setAwayPhase("safe");
        setAwayOpen(true);
        window.setTimeout(() => setAwayOpen(false), 1100);
      });
    };

    // Satu penilai untuk semua sinyal (tab tersembunyi, keluar layar penuh,
    // split screen / jendela mengecil, fokus pindah). Sinyal harus bertahan
    // SURFACE_SETTLE_MS sebelum dianggap keluar; masa tenggang pelanggaran
    // tetap dihitung server.
    let pendingIssue = null;
    let pendingSince = 0;

    const evaluateSurface = () => {
      if (finishLockRef.current || kickedRedirectRef.current) return;
      const issue = detectSurfaceIssue(surfaceRef.current);
      if (surfaceIssueRef.current !== issue) {
        surfaceIssueRef.current = issue;
        setSurfaceIssue(issue);
      }

      if (!issue) {
        pendingIssue = null;
        if (awayActiveRef.current) onShow();
        return;
      }

      if (awayActiveRef.current) return;
      if (issue !== pendingIssue) {
        pendingIssue = issue;
        pendingSince = Date.now();
      }
      if (Date.now() - pendingSince >= (SURFACE_SETTLE_MS[issue] ?? 0)) {
        pendingIssue = null;
        onHide(issue);
      }
    };

    const onPageHide = () => {
      if (!examId || finishLockRef.current) return;
      try {
        fetch(`/api/cbt/student-exams/${examId}/violation`, {
          method: "POST",
          credentials: "include",
          keepalive: true,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: "leave", reason: "closed" }),
        });
      } catch {
        // abaikan jika halaman sudah tertutup
      }
    };

    const blockedCtrlKeys = new Set(["tab", "t", "w", "n", "r"]);

    const onKeyDown = (event) => {
      const key = String(event.key || "");
      const lowerKey = key.toLowerCase();
      const isTabCombo = key === "Tab" && event.altKey;
      const isCtrlCombo = event.ctrlKey && blockedCtrlKeys.has(lowerKey);
      const isFunctionKey = key === "F11" || key === "F12" || key === "Escape";

      if (isTabCombo || isCtrlCombo || isFunctionKey) {
        event.preventDefault();
      }
    };

    const timer = window.setInterval(() => {
      if (!inApp) evaluateSurface();
      if (returnStartedRef.current) return;
      if (!awayActiveRef.current || !leftAtRef.current || expireSentRef.current) {
        return;
      }
      const elapsed = Math.floor((Date.now() - leftAtRef.current) / 1000);
      const remain = Math.max(0, durationRef.current - elapsed);
      setAwayRemaining(remain);
      if (remain > 0) return;
      expireSentRef.current = true;
      void sendAway("expire").then((payload) => {
        if (returnStartedRef.current) return;
        if (!payload?.recorded && !payload?.kicked) {
          window.setTimeout(() => {
            if (awayActiveRef.current) expireSentRef.current = false;
          }, 1000);
          return;
        }
        const kicked = applyViolationPayload(payload);
        if (kicked) {
          awayActiveRef.current = false;
          return;
        }
        const nextStrike = Number(payload.strike_count);
        if (Number.isFinite(nextStrike)) {
          strikeRef.current = nextStrike;
          setStrikeCount(nextStrike);
        }
        setAwayPhase("recorded");
        setAwayRemaining(0);
        setAwayOpen(true);
      });
    }, 250);

    if (inApp) {
      // Aplikasi yang mendeteksi keluar/kembali (AppState, fokus jendela,
      // split screen); listener browser dimatikan agar tidak tercatat dua kali.
      const unsubscribe = subscribeExamApp((appMessage) => {
        if (appMessage?.type === "leave") onHide();
        else if (appMessage?.type === "return") onShow(appMessage.payload);
      });
      postToExamApp({ type: "exam:ready" });
      return () => {
        disposed = true;
        window.clearInterval(timer);
        unsubscribe();
      };
    }

    const documentEvents = ["visibilitychange", ...FULLSCREEN_CHANGE_EVENTS];
    const windowEvents = ["resize", "orientationchange", "blur", "focus"];
    documentEvents.forEach((name) =>
      document.addEventListener(name, evaluateSurface),
    );
    windowEvents.forEach((name) => window.addEventListener(name, evaluateSurface));
    window.visualViewport?.addEventListener("resize", evaluateSurface);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("keydown", onKeyDown, true);

    return () => {
      disposed = true;
      window.clearInterval(timer);
      documentEvents.forEach((name) =>
        document.removeEventListener(name, evaluateSurface),
      );
      windowEvents.forEach((name) =>
        window.removeEventListener(name, evaluateSurface),
      );
      window.visualViewport?.removeEventListener("resize", evaluateSurface);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [applyViolationPayload, examId, inApp, isCountdownReady, markViolation]);

  const questions = useMemo(() => examData?.questions || [], [examData?.questions]);
  const totalQuestions = questions.length;
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState({});
  const [doubts, setDoubts] = useState({});
  const hasHydratedRef = useRef(false);

  useEffect(() => {
    setCurrentIndex(0);
  }, [totalQuestions]);

  useEffect(() => {
    setAnswers({});
    setDoubts({});
    hasHydratedRef.current = false;
    finishLockRef.current = false;
    awayActiveRef.current = false;
    expireSentRef.current = false;
    leftAtRef.current = null;
    kickedRedirectRef.current = false;
    returnStartedRef.current = false;
    setAwayOpen(false);
    setAwayPhase("counting");
  }, [examId]);

  // ---------------------------------------------------------------------
  // Penyimpanan jawaban.
  // Setiap perubahan dicatat dulu di perangkat (localAnswers, dengan nomor
  // urut), lalu dikirim berkelompok oleh useAnswerSync. Server mengabaikan
  // kiriman yang lebih lama dari jawaban tersimpan, jadi kirim ulang aman.
  // Salinan terikat ke sesi ujian (attempt_id): bila pengawas mengulang
  // ujian, salinan sesi lama tidak ikut terkirim.
  // ---------------------------------------------------------------------
  const studentId = user?.id;
  const attemptId = Number(examInfo?.session?.attempt_id) || null;
  const [syncNotice, setSyncNotice] = useState(null);

  useEffect(() => {
    pruneLocalAnswers();
  }, []);

  const localMeta = useMemo(
    () => ({
      exam: {
        id: examInfo?.id || examId,
        name: examName,
        subject_name: examInfo?.subject_name || null,
      },
      student: {
        id: user?.id,
        name: user?.full_name || null,
        nis: user?.nis || null,
        class_name: user?.class_name || null,
      },
    }),
    [
      examId,
      examInfo?.id,
      examInfo?.subject_name,
      examName,
      user?.id,
      user?.full_name,
      user?.nis,
      user?.class_name,
    ],
  );

  const handleAttemptChanged = useCallback(() => {
    setSyncNotice(
      "Sesi ujian ini sudah diulang oleh pengawas. Muat ulang halaman untuk memulai sesi baru.",
    );
  }, []);

  const handleSyncBlocked = useCallback((data) => {
    // Dikeluarkan karena pelanggaran ditangani alur pelanggaran.
    if (data?.status === "pelanggaran") return;
    setSyncNotice(
      data?.message ||
        "Jawaban belum bisa disimpan ke server. Jawaban tetap tersimpan di perangkat ini; hubungi pengawas.",
    );
  }, []);

  const {
    pendingCount: unsyncedCount,
    refreshCount: refreshUnsyncedCount,
    schedule: scheduleSync,
    flush: flushSync,
    drain: drainSync,
    resume: resumeSync,
    sendKeepalive,
  } = useAnswerSync({
    examId,
    studentId,
    attemptId,
    enabled: isCountdownReady && Boolean(attemptId),
    onAttemptChanged: handleAttemptChanged,
    onBlocked: handleSyncBlocked,
  });

  useEffect(() => {
    pendingCountRef.current = unsyncedCount;
  }, [unsyncedCount]);

  useEffect(() => {
    if (
      !Array.isArray(savedAnswers) ||
      !attemptId ||
      !studentId ||
      hasHydratedRef.current
    ) {
      return;
    }
    const { reset } = openAttemptStore({
      studentId,
      examId,
      attemptId,
      ...localMeta,
    });
    if (reset) {
      message.info(
        "Ujian ini diulang pengawas. Jawaban sesi sebelumnya di perangkat ini tidak dikirim.",
      );
    }
    // Perubahan tertunda yang sudah kalah baru dari server (mis. dari
    // perangkat lain) tidak dipakai.
    reconcileWithServer(studentId, examId, savedAnswers);

    const nextAnswers = {};
    const nextDoubts = {};
    savedAnswers.forEach((row) => {
      if (row?.answer_json !== null && row?.answer_json !== undefined) {
        nextAnswers[row.question_id] = row.answer_json;
      }
      if (row?.is_doubt) {
        nextDoubts[row.question_id] = true;
      }
    });
    // Perubahan di perangkat ini yang belum sampai ke server lebih baru:
    // tampilkan dan kirim.
    listPendingAnswers(studentId, examId).forEach((row) => {
      if (Object.prototype.hasOwnProperty.call(row, "answer")) {
        nextAnswers[row.question_id] = row.answer;
      }
      if (Object.prototype.hasOwnProperty.call(row, "is_doubt")) {
        nextDoubts[row.question_id] = Boolean(row.is_doubt);
      }
    });
    setAnswers(nextAnswers);
    setDoubts(nextDoubts);
    hasHydratedRef.current = true;
    refreshUnsyncedCount();
    void flushSync();
  }, [
    savedAnswers,
    attemptId,
    studentId,
    examId,
    localMeta,
    refreshUnsyncedCount,
    flushSync,
  ]);

  // Halaman ditutup / disembunyikan / ditinggal: kirim yang tertunda dengan
  // keepalive agar tetap sampai walau halaman sudah tidak ada.
  useEffect(() => {
    const onPageHide = () => sendKeepalive();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") sendKeepalive();
    };
    window.addEventListener("pagehide", onPageHide);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      document.removeEventListener("visibilitychange", onVisibility);
      sendKeepalive();
    };
  }, [sendKeepalive]);

  const getStatusForQuestion = useCallback(
    (questionId) => {
      if (doubts[questionId]) return "ragu";
      if (hasAnswerValue(answers[questionId])) return "terjawab";
      return "belum";
    },
    [answers, doubts],
  );

  const questionMap = useMemo(
    () =>
      questions.map((question, index) => ({
        id: question.id,
        number: index + 1,
        status: getStatusForQuestion(question.id),
        groupId: question.group_id || null,
      })),
    [questions, getStatusForQuestion],
  );

  const answeredCount = questionMap.filter(
    (question) => question.status === "terjawab",
  ).length;
  const doubtCount = questionMap.filter(
    (question) => question.status === "ragu",
  ).length;
  const unansweredCount = totalQuestions - answeredCount - doubtCount;
  const progressPercent =
    totalQuestions > 0 ? Math.round((answeredCount / totalQuestions) * 100) : 0;

  const palette = {
    ink: museColors.text,
    subtle: museColors.muted,
    surface: "#ffffff",
    border: museColors.divider,
    brand: museColors.primary,
    accent: museColors.cyan,
    warm: museColors.warning,
    cool: museColors.cyan,
  };

  const glassCard = {
    borderRadius: museRadius.card,
    border: 0,
    boxShadow: museShadow.card,
    background: "#fff",
  };

  const togglePanel = (key) => {
    setOpenPanels((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const currentQuestion = questions[currentIndex];
  const canPrev = currentIndex > 0;
  const canNext = currentIndex < totalQuestions - 1;
  const isCurrentDoubt = currentQuestion
    ? Boolean(doubts[currentQuestion.id])
    : false;
  const showFinish =
    totalQuestions > 0 && answeredCount === totalQuestions;

  const handleSelectQuestion = (index) => {
    setCurrentIndex(index);
    if (isSmallScreen) {
      setIsQuestionListOpen(false);
    }
  };

  const handleToggleDoubt = () => {
    if (!currentQuestion) return;
    const nextValue = !doubts[currentQuestion.id];
    setDoubts((prev) => ({
      ...prev,
      [currentQuestion.id]: nextValue,
    }));
    recordLocalAnswer({
      studentId,
      examId,
      question: currentQuestion,
      number: currentIndex + 1,
      isDoubt: nextValue,
    });
    refreshUnsyncedCount();
    scheduleSync(SYNC_DELAY_CHOICE_MS);
  };

  const handleAnswerChange = (value) => {
    if (!currentQuestion) return;
    const questionId = currentQuestion.id;
    setAnswers((prev) => ({
      ...prev,
      [questionId]: value,
    }));
    recordLocalAnswer({
      studentId,
      examId,
      question: currentQuestion,
      number: currentIndex + 1,
      answer: value,
    });
    refreshUnsyncedCount();
    const isTextAnswer = [3, 4].includes(Number(currentQuestion.q_type));
    scheduleSync(isTextAnswer ? SYNC_DELAY_TEXT_MS : SYNC_DELAY_CHOICE_MS);
  };

  // ---------------------------------------------------------------------
  // Selesaikan ujian: jawaban yang masih tertunda di perangkat dikirim
  // bersama permintaan selesai, dan server menyimpan lalu menutup ujian
  // dalam satu transaksi. Jawaban yang tiba setelah waktu + masa tenggang
  // menjadi jawaban susulan yang diputuskan guru.
  // ---------------------------------------------------------------------
  const [finishFlow, setFinishFlow] = useState(null);

  const runFinish = useCallback(
    async ({ auto = false } = {}) => {
      if (!examId || finishLockRef.current) return;
      finishLockRef.current = true;
      const base = { auto, step: 0, total: 0, late: 0, error: null };
      setFinishFlow(base);

      try {
        // 1. Tunggu kiriman yang sedang berjalan; kiriman berkala berhenti.
        await drainSync();
        const pending = listPendingAnswers(studentId, examId);

        // 2. Kirim sisa jawaban + tutup ujian.
        setFinishFlow({ ...base, step: 1, total: pending.length });
        const response = await finishExam({
          exam_id: examId,
          ...(attemptId ? { attempt_id: attemptId } : {}),
          answers: pending,
        }).unwrap();
        applySyncResults(studentId, examId, response?.results || []);
        const late = Number(response?.counts?.late) || 0;

        // Salinan di perangkat tetap ada agar siswa bisa mengunduh
        // jawabannya dari daftar ujian; dibuang otomatis 3 hari setelah
        // selesai (pruneLocalAnswers).
        markLocalExamFinished(studentId, examId);
        refreshUnsyncedCount();
        setFinishFlow({
          ...base,
          step: FINISH_STEPS.length,
          total: pending.length,
          late,
        });
        message.success(
          late > 0
            ? `Ujian selesai. ${late} jawaban terkirim setelah waktu habis dan menunggu keputusan guru.`
            : "Ujian berhasil diselesaikan.",
        );
        window.setTimeout(
          () => leaveExamPage({ type: "exam:finished" }),
          late > 0 ? 2500 : 900,
        );
      } catch (error) {
        finishLockRef.current = false;
        if (error?.status === 403 && error?.data?.status === "pelanggaran") {
          setFinishFlow(null);
          applyViolationPayload({ kicked: true });
          return;
        }
        resumeSync();
        setFinishFlow((prev) => ({
          ...(prev || base),
          error:
            error?.data?.message ||
            "Gagal terhubung ke server. Jawaban tetap tersimpan di perangkat ini; periksa koneksi internet lalu coba lagi.",
        }));
      }
    },
    [
      applyViolationPayload,
      attemptId,
      drainSync,
      examId,
      finishExam,
      leaveExamPage,
      refreshUnsyncedCount,
      resumeSync,
      studentId,
    ],
  );

  // Waktu habis: jalankan proses yang sama tanpa konfirmasi; ujian tetap
  // ditutup walau sebagian jawaban gagal terkirim.
  useEffect(() => {
    if (!isCountdownReady) return;
    if (remainingSeconds !== 0 || isAutoFinishing) return;
    if (!examId) return;
    setIsAutoFinishing(true);
    // Jeda sebelum mencoba lagi bila gagal (mis. koneksi putus).
    runFinish({ auto: true }).finally(() => {
      window.setTimeout(() => setIsAutoFinishing(false), AUTO_FINISH_RETRY_MS);
    });
  }, [isCountdownReady, remainingSeconds, isAutoFinishing, examId, runFinish]);

  return (
    <Layout
      style={{
        minHeight: "100vh",
        background: museColors.bgLayout,
      }}
    >
      <Content
        style={{ padding: isSmallScreen ? "16px 14px 32px" : "24px 28px 48px" }}
      >
        <Space vertical size={18} style={{ width: "100%" }}>
          <Card style={glassCard}>
            <Row gutter={[16, 16]} align="middle">
              <Col xs={24} lg={8}>
                <Space align="center" size={12}>
                  <div
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: museRadius.item,
                      display: "grid",
                      placeItems: "center",
                      background: museColors.primary,
                      color: "#fff",
                      boxShadow: museShadow.icon,
                    }}
                  >
                    <BookOpenCheck size={22} />
                  </div>
                  <div>
                    <Text
                      style={{
                        color: palette.subtle,
                        fontSize: 12,
                        letterSpacing: 0.4,
                        textTransform: "uppercase",
                      }}
                    >
                      Ujian Aktif
                    </Text>
                    <Title level={4} style={{ margin: 0, color: palette.ink }}>
                      {examName}
                    </Title>
                    <Text style={{ color: palette.subtle }}>
                      {examInfo?.subject_name || "Mata Pelajaran"} - ID{" "}
                      {examInfo?.id || examId || "-"}
                    </Text>
                  </div>
                </Space>
              </Col>
              <Col xs={24} lg={10}>
                <Space align="center" size={12}>
                  <div
                    style={{
                      width: 46,
                      height: 46,
                      borderRadius: museRadius.item,
                      display: "grid",
                      placeItems: "center",
                      background: museColors.cyan,
                      color: "#fff",
                      boxShadow: museShadow.icon,
                    }}
                  >
                    <UserRound size={20} />
                  </div>
                  <div>
                    <Text
                      style={{
                        color: palette.subtle,
                        fontSize: 12,
                        letterSpacing: 0.4,
                        textTransform: "uppercase",
                      }}
                    >
                      Peserta
                    </Text>
                    <Title level={5} style={{ margin: 0, color: palette.ink }}>
                      {user?.full_name || "-"}
                    </Title>
                    <Space size={8} wrap>
                      <Tag color="geekblue">@{user?.username || "-"}</Tag>
                      {user?.nis ? <Tag color="blue">NIS {user.nis}</Tag> : null}
                      <Tag color="green">{user?.class_name || "-"}</Tag>
                      <Tag color="cyan">Mengerjakan</Tag>
                      <Tag
                        color={strikeCount > 0 ? "red" : "default"}
                        icon={<TriangleAlert size={12} />}
                      >
                        Pelanggaran {strikeCount}/{violationTolerance}
                      </Tag>
                      <SignalIndicator
                        quality={network.quality}
                        rttMs={network.rtt}
                        showLabel
                        size={14}
                      />
                      {unsyncedCount > 0 ? (
                        <Tag color="orange" icon={<CloudUpload size={12} />}>
                          {unsyncedCount} jawaban belum terkirim, tersimpan di perangkat
                        </Tag>
                      ) : null}
                    </Space>
                  </div>
                </Space>
              </Col>
              <Col xs={24} lg={6}>
                <Card
                  style={{
                    borderRadius: museRadius.item,
                    background: museColors.bgSoft,
                    border: 0,
                  }}
                  styles={{ body: { padding: 14 } }}
                >
                  <Space align="center" size={12}>
                    <div
                      style={{
                        width: 40,
                        height: 40,
                        borderRadius: museRadius.item,
                        display: "grid",
                        placeItems: "center",
                        background: museColors.warning,
                        color: museOnColor.warning,
                      }}
                    >
                      <AlarmClock size={18} />
                    </div>
                    <div>
                      <Text
                        style={{
                          color: palette.subtle,
                          fontSize: 12,
                          textTransform: "uppercase",
                          letterSpacing: 0.3,
                        }}
                      >
                        Sisa Waktu
                      </Text>
                      <Title
                        level={4}
                        style={{ margin: 0, color: palette.ink }}
                      >
                        {typeof remainingSeconds === "number"
                          ? formatTime(remainingSeconds)
                          : "--:--:--"}
                      </Title>
                    </div>
                  </Space>
                </Card>
              </Col>
            </Row>
          </Card>

          {syncNotice ? (
            <Alert
              type="warning"
              showIcon
              title={syncNotice}
              action={
                <Button
                  size="small"
                  icon={<Download size={14} />}
                  onClick={() => {
                    if (!downloadLocalAnswers(studentId, examId)) {
                      message.error("Jawaban ujian ini tidak tersimpan di perangkat ini");
                    }
                  }}
                >
                  Unduh jawaban
                </Button>
              }
            />
          ) : null}

          <Row gutter={[16, 16]}>
            <Col xs={24} xl={6}>
              <Space orientation="vertical" size={12} style={{ width: "100%" }}>
                <ProgressPanel
                  open={openPanels.progress}
                  onToggle={() => togglePanel("progress")}
                  answeredCount={answeredCount}
                  doubtCount={doubtCount}
                  unansweredCount={unansweredCount}
                  progressPercent={progressPercent}
                  glassCard={glassCard}
                  palette={palette}
                />
                {!isSmallScreen && (
                  <QuestionListPanel
                    open={openPanels.daftar}
                    onToggle={() => togglePanel("daftar")}
                    questionMap={questionMap}
                    currentIndex={currentIndex}
                    onSelect={handleSelectQuestion}
                    glassCard={glassCard}
                  />
                )}
              </Space>
            </Col>

            <Col xs={24} xl={18}>
              <Card style={glassCard}>
                {isExamLoading ? (
                  <Skeleton active paragraph={{ rows: 6 }} />
                ) : isExamError ? (
                  <Alert
                    type="error"
                    showIcon
                    title="Gagal memuat soal"
                    description="Periksa koneksi internet lalu muat ulang halaman. Jawaban yang sudah tersimpan tidak hilang."
                  />
                ) : (
                  <Space vertical size={18} style={{ width: "100%" }}>
                    {currentQuestion?.group_id ? (
                      <Card
                        style={{
                          borderRadius: museRadius.item,
                          border: "1px solid rgba(14, 165, 233, 0.28)",
                          background: "rgba(14, 165, 233, 0.06)",
                        }}
                      >
                        <Space vertical size={8} style={{ width: "100%" }}>
                          <Flex justify="space-between" align="center" gap={8} wrap="wrap">
                            <Text strong style={{ color: palette.ink }}>
                              Stimulus bersama
                            </Text>
                            <Tag color="cyan" style={{ margin: 0 }}>
                              Soal {currentQuestion.group_from}–{currentQuestion.group_to}
                            </Tag>
                          </Flex>
                          <Text type="secondary">
                            Bagian {currentQuestion.group_position} dari {currentQuestion.group_count}
                            {currentQuestion.group_title
                              ? ` · ${currentQuestion.group_title}`
                              : ""}
                          </Text>
                          <RichContentViewer value={currentQuestion.group_stimulus} />
                        </Space>
                      </Card>
                    ) : null}
                    <QuestionContent
                      key={currentQuestion?.id || "empty-question"}
                      question={currentQuestion}
                      totalQuestions={totalQuestions}
                      index={currentIndex}
                      isSmallScreen={isSmallScreen}
                      onOpenList={() => setIsQuestionListOpen(true)}
                      answerValue={answers[currentQuestion?.id]}
                      onAnswerChange={handleAnswerChange}
                      palette={palette}
                    />

                    <Divider style={{ margin: "4px 0" }} />

                    <ExamActions
                      isSmallScreen={isSmallScreen}
                      onToggleDoubt={handleToggleDoubt}
                      onPrev={() =>
                        setCurrentIndex((prev) => Math.max(0, prev - 1))
                      }
                      onNext={() =>
                        setCurrentIndex((prev) =>
                          Math.min(totalQuestions - 1, prev + 1),
                        )
                      }
                      canPrev={canPrev}
                      canNext={canNext}
                      isDoubt={isCurrentDoubt}
                      showFinish={showFinish}
                      onFinish={() => setFinishFlow({ step: -1 })}
                    />
                  </Space>
                )}
              </Card>
            </Col>
          </Row>
        </Space>
      </Content>

      <Modal
        open={awayOpen}
        title={
          awayPhase === "recorded"
            ? "Pelanggaran tercatat"
            : awayPhase === "safe"
              ? "Anda kembali tepat waktu"
              : "Anda meninggalkan halaman ujian"
        }
        footer={null}
        closable={false}
        maskClosable={false}
        keyboard={false}
        centered
        // Latar tidak tembus pandang: soal tidak terbaca selama siswa di luar
        // layar ujian, termasuk saat split screen.
        styles={{ mask: { background: museColors.bgLayout } }}
      >
        <Flex vertical align="center" gap={8} style={{ padding: "8px 0 4px" }}>
          <Title
            style={{
              margin: 0,
              fontSize: 72,
              lineHeight: 1,
              color: awayPhase === "recorded" ? museColors.danger : museColors.primary,
            }}
          >
            {awayRemaining}
          </Title>
          <Text type="secondary">detik</Text>
          {awayPhase === "counting" ? (
            <Text style={{ textAlign: "center" }}>
              Kembali ke layar ujian sebelum hitungan habis. Jika waktu ini
              terlewati, pelanggaran bertambah tanpa mengeluarkan Anda dari
              ujian.
            </Text>
          ) : null}
          {awayPhase !== "safe" && surfaceIssue && RETURN_HINTS[surfaceIssue] ? (
            <Alert
              type="info"
              showIcon
              title={RETURN_HINTS[surfaceIssue]}
              style={{ width: "100%" }}
            />
          ) : null}
          {awayPhase !== "safe" &&
          surfaceIssue === "fullscreen_exit" &&
          !kickedRedirectRef.current ? (
            <Button
              type="primary"
              icon={<Maximize size={16} />}
              onClick={handleEnterFullscreen}
              block
            >
              Kembali ke layar penuh
            </Button>
          ) : null}
          {awayPhase === "safe" ? (
            <Text style={{ textAlign: "center" }}>
              Anda kembali sebelum {violationDurationSeconds} detik. Pelanggaran
              tidak bertambah.
            </Text>
          ) : null}
          {awayPhase === "recorded" && strikeCount >= violationTolerance ? (
            <Text style={{ textAlign: "center" }}>
              Pelanggaran {strikeCount}/{violationTolerance}. Batas toleransi
              tercapai. Anda dikeluarkan dari ujian dan harus meminta izin
              pengawas.
            </Text>
          ) : null}
          {awayPhase === "recorded" && strikeCount < violationTolerance ? (
            <Text style={{ textAlign: "center" }}>
              Pelanggaran {strikeCount}/{violationTolerance}. Ujian tetap
              berjalan selama jumlah ini belum mencapai toleransi.
            </Text>
          ) : null}
        </Flex>
      </Modal>

      <Modal
        open={showFullscreenGate && !awayOpen}
        title={
          <CardTitle
            icon={<Maximize size={16} />}
            title="Ujian berjalan dalam layar penuh"
            description="Soal tampil setelah layar penuh aktif."
          />
        }
        footer={
          <Button
            type="primary"
            icon={<Maximize size={16} />}
            onClick={handleEnterFullscreen}
          >
            Masuk layar penuh
          </Button>
        }
        closable={false}
        maskClosable={false}
        keyboard={false}
        centered
        styles={{ mask: { background: museColors.bgLayout } }}
      >
        <Space vertical size={12} style={{ width: "100%" }}>
          <Text>
            Selama ujian, tetap di layar penuh. Hal berikut dicatat sebagai
            pelanggaran dan terlihat oleh pengawas:
          </Text>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            <li>keluar dari layar penuh,</li>
            <li>membuka split screen atau jendela mengambang,</li>
            <li>pindah tab atau aplikasi lain.</li>
          </ul>
          <Alert
            type="info"
            showIcon
            title={`Kembali dalam ${violationDurationSeconds} detik agar pelanggaran tidak bertambah. Batas toleransi: ${violationTolerance} pelanggaran.`}
          />
        </Space>
      </Modal>

      <Modal
        open={Boolean(finishFlow) && !awayOpen}
        title={
          <CardTitle
            icon={<CloudUpload size={16} />}
            title={finishFlow?.step === -1 ? "Selesaikan ujian?" : "Menyelesaikan ujian"}
            description={
              finishFlow?.auto
                ? "Waktu habis. Jawaban Anda sedang dipastikan tersimpan."
                : "Jawaban dipastikan tersimpan di server sebelum ujian ditutup."
            }
          />
        }
        closable={false}
        maskClosable={false}
        keyboard={false}
        centered
        footer={
          finishFlow?.step === -1 ? (
            <Space>
              <Button onClick={() => setFinishFlow(null)}>Kembali ke soal</Button>
              <Button type="primary" danger onClick={() => runFinish()}>
                Ya, selesaikan
              </Button>
            </Space>
          ) : finishFlow?.error ? (
            <Flex gap={8} wrap justify="flex-end">
              <Button
                icon={<Download size={16} />}
                onClick={() => {
                  if (!downloadLocalAnswers(studentId, examId)) {
                    message.error("Jawaban ujian ini tidak tersimpan di perangkat ini");
                  }
                }}
              >
                Unduh jawaban
              </Button>
              {!finishFlow.auto ? (
                <Button onClick={() => setFinishFlow(null)}>Kembali ke soal</Button>
              ) : null}
              <Button type="primary" onClick={() => runFinish({ auto: finishFlow.auto })}>
                Coba lagi
              </Button>
            </Flex>
          ) : null
        }
      >
        {finishFlow?.step === -1 ? (
          <Text>
            Setelah diselesaikan, jawaban tidak bisa diubah lagi. Jawaban yang
            belum sampai ke server ikut dikirim sebelum ujian ditutup.
          </Text>
        ) : finishFlow ? (
          <Space vertical size={16} style={{ width: "100%" }}>
            <Steps
              orientation="vertical"
              size="small"
              current={Math.min(finishFlow.step, FINISH_STEPS.length - 1)}
              status={
                finishFlow.error
                  ? "error"
                  : finishFlow.step >= FINISH_STEPS.length
                    ? "finish"
                    : "process"
              }
              items={FINISH_STEPS.map((title, index) => ({
                title,
                content:
                  index === 1 && finishFlow.step >= 1
                    ? finishFlow.total > 0
                      ? `${finishFlow.total} jawaban dari perangkat ikut dikirim`
                      : "Semua jawaban sudah ada di server"
                    : index === 2 && finishFlow.step >= FINISH_STEPS.length
                      ? finishFlow.late > 0
                        ? `${finishFlow.late} jawaban menjadi jawaban susulan`
                        : "Semua jawaban tersimpan"
                      : null,
              }))}
            />
            {finishFlow.error ? (
              <Alert type="error" showIcon title={finishFlow.error} />
            ) : null}
            {finishFlow.step >= FINISH_STEPS.length ? (
              <Alert type="success" showIcon title="Ujian berhasil diselesaikan." />
            ) : null}
          </Space>
        ) : null}
      </Modal>

      <QuestionListModal
        open={isSmallScreen && isQuestionListOpen}
        onClose={() => setIsQuestionListOpen(false)}
        questionMap={questionMap}
        currentIndex={currentIndex}
        onSelect={handleSelectQuestion}
      />
    </Layout>
  );
};

export default ExamInterface;
