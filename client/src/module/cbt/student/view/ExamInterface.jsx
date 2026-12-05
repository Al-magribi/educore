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
  Progress,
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
  useSaveStudentExamAnswerMutation,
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
  downloadLocalAnswers,
  hasAnswerValue,
  isSameAnswer,
  listLocalAnswers,
  markLocalAnswerSynced,
  markLocalExamFinished,
  saveLocalAnswer,
} from "../localAnswers";

// Jawaban yang belum sampai ke server dicoba kirim ulang tiap selang ini.
const ANSWER_RETRY_INTERVAL_MS = 8000;
// Jeda sebelum mengulang penyelesaian otomatis (waktu habis) yang gagal.
const AUTO_FINISH_RETRY_MS = 5000;

const FINISH_STEPS = [
  "Memeriksa jawaban di server",
  "Mengirim jawaban dari perangkat",
  "Memeriksa ulang jawaban",
  "Menyelesaikan ujian",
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
  const { data: savedAnswers, refetch: refetchSavedAnswers } =
    useGetStudentExamAnswersQuery(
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
  const [saveAnswer] = useSaveStudentExamAnswerMutation();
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
          body: JSON.stringify({ rtt_ms: lastRtt, quality: lastQuality }),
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

    const sendAway = (action, reason) =>
      markViolation({ exam_id: examId, action, ...(reason ? { reason } : {}) })
        .unwrap()
        .catch(() => null);

    const onHide = (reason) => {
      if (finishLockRef.current || awayActiveRef.current || kickedRedirectRef.current) {
        return;
      }
      awayActiveRef.current = true;
      expireSentRef.current = false;
      returnStartedRef.current = false;
      leftAtRef.current = Date.now();
      setAwayPhase("counting");
      setAwayRemaining(durationRef.current);
      setAwayOpen(true);
      // Di aplikasi, "leave" sudah dikirim native.
      if (!inApp) void sendAway("leave", reason);
    };

    // appPayload: respons "return" yang dikirim aplikasi (undefined di browser).
    const onShow = (appPayload) => {
      if (!awayActiveRef.current || returnStartedRef.current) return;
      returnStartedRef.current = true;
      const elapsed = leftAtRef.current
        ? Math.floor((Date.now() - leftAtRef.current) / 1000)
        : durationRef.current;
      const remain = Math.max(0, durationRef.current - elapsed);
      setAwayRemaining(remain);
      const settled = inApp
        ? Promise.resolve(appPayload || null)
        : sendAway("return");
      void settled.then((payload) => {
        awayActiveRef.current = false;
        leftAtRef.current = null;
        if (!payload) {
          setAwayOpen(false);
          return;
        }
        const strikeBefore = strikeRef.current;
        const kicked = applyViolationPayload(payload);
        if (kicked) return;
        const nextStrike = Number(payload.strike_count);
        const strikeIncreased =
          Number.isFinite(nextStrike) && nextStrike > strikeBefore;
        if (payload.recorded || strikeIncreased) {
          if (Number.isFinite(nextStrike)) {
            strikeRef.current = nextStrike;
            setStrikeCount(nextStrike);
          }
          setAwayPhase("recorded");
          setAwayRemaining(0);
          setAwayOpen(true);
          window.setTimeout(() => setAwayOpen(false), 1600);
          return;
        }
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
  const debounceTimersRef = useRef({});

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
  // Penyimpanan jawaban ke server.
  // Setiap jawaban juga disalin ke localStorage (synced=false) sebelum
  // dikirim. Pengiriman per soal berurutan (respons lama tidak menimpa
  // jawaban baru), dan jawaban yang gagal terkirim dicoba ulang berkala
  // dari salinan lokal, sehingga tampilan "terjawab" selalu berujung
  // tersimpan di database selama koneksi pulih.
  // ---------------------------------------------------------------------
  const answersRef = useRef({});
  const syncQueueRef = useRef({});
  const syncStoppedRef = useRef(false);
  const [unsyncedCount, setUnsyncedCount] = useState(0);
  const studentId = user?.id;

  useEffect(() => {
    answersRef.current = answers;
  }, [answers]);

  const refreshUnsyncedCount = useCallback(() => {
    setUnsyncedCount(
      listLocalAnswers(studentId, examId).filter((row) => !row.synced).length,
    );
  }, [studentId, examId]);

  const sendAnswerNow = useCallback(
    async (questionId, value) => {
      await saveAnswer({
        exam_id: examId,
        question_id: questionId,
        answer: value,
      }).unwrap();
      markLocalAnswerSynced(studentId, examId, questionId, value);
    },
    [examId, saveAnswer, studentId],
  );

  const queueAnswerSync = useCallback(
    (questionId, value) => {
      if (!examId || syncStoppedRef.current) return Promise.resolve(false);
      const queue = syncQueueRef.current;
      const entry = queue[questionId] || (queue[questionId] = {});
      entry.pending = { value };
      if (entry.running) return entry.running;
      entry.running = (async () => {
        let ok = true;
        while (entry.pending) {
          const next = entry.pending.value;
          entry.pending = null;
          try {
            await sendAnswerNow(questionId, next);
            ok = true;
          } catch (error) {
            ok = false;
            // 403: status ujian tidak lagi "mengerjakan" (selesai, dikeluarkan,
            // izin). Berhenti mencoba; salinan lokal tetap ada.
            if (error?.status === 403) syncStoppedRef.current = true;
            break;
          }
        }
        entry.running = null;
        refreshUnsyncedCount();
        return ok;
      })();
      return entry.running;
    },
    [examId, refreshUnsyncedCount, sendAnswerNow],
  );

  const retryUnsyncedAnswers = useCallback(() => {
    if (!examId || syncStoppedRef.current || finishLockRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;
    listLocalAnswers(studentId, examId)
      .filter((row) => !row.synced)
      .forEach((row) => {
        if (!syncQueueRef.current[row.question_id]?.running) {
          void queueAnswerSync(row.question_id, row.answer);
        }
      });
  }, [examId, queueAnswerSync, studentId]);

  useEffect(() => {
    syncStoppedRef.current = false;
    syncQueueRef.current = {};
  }, [examId]);

  useEffect(() => {
    if (!isCountdownReady) return undefined;
    const timer = window.setInterval(retryUnsyncedAnswers, ANSWER_RETRY_INTERVAL_MS);
    window.addEventListener("online", retryUnsyncedAnswers);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("online", retryUnsyncedAnswers);
    };
  }, [isCountdownReady, retryUnsyncedAnswers]);

  useEffect(() => {
    if (!Array.isArray(savedAnswers) || hasHydratedRef.current) return;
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
    // Jawaban yang dipilih di perangkat ini tetapi belum sampai ke server
    // (mis. koneksi putus lalu halaman dimuat ulang) lebih baru dari data
    // server: tampilkan dan kirim ulang.
    const pendingLocal = listLocalAnswers(studentId, examId).filter(
      (row) => !row.synced,
    );
    pendingLocal.forEach((row) => {
      nextAnswers[row.question_id] = row.answer;
    });
    setAnswers(nextAnswers);
    setDoubts(nextDoubts);
    hasHydratedRef.current = true;
    refreshUnsyncedCount();
    pendingLocal.forEach((row) => void queueAnswerSync(row.question_id, row.answer));
  }, [savedAnswers, studentId, examId, queueAnswerSync, refreshUnsyncedCount]);

  // Jawaban isian/uraian dikirim setelah siswa berhenti mengetik. Yang masih
  // menunggu dikirim segera saat ujian diselesaikan atau halaman ditutup,
  // bukan dibuang.
  const flushDebouncedAnswers = useCallback(() => {
    const timers = debounceTimersRef.current;
    debounceTimersRef.current = {};
    return Object.entries(timers).map(([questionId, entry]) => {
      clearTimeout(entry.timer);
      return queueAnswerSync(Number(questionId) || questionId, entry.value);
    });
  }, [queueAnswerSync]);

  const flushRef = useRef(flushDebouncedAnswers);
  useEffect(() => {
    flushRef.current = flushDebouncedAnswers;
  }, [flushDebouncedAnswers]);
  useEffect(() => () => void flushRef.current(), []);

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

  const localMeta = {
    studentId: user?.id,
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
  };


  const handleToggleDoubt = () => {
    if (!currentQuestion) return;
    const nextValue = !doubts[currentQuestion.id];
    saveLocalAnswer({
      ...localMeta,
      question: currentQuestion,
      number: currentIndex + 1,
      isDoubt: nextValue,
    });
    setDoubts((prev) => ({
      ...prev,
      [currentQuestion.id]: nextValue,
    }));
    if (examId) {
      saveAnswer({
        exam_id: examId,
        question_id: currentQuestion.id,
        is_doubt: nextValue,
      });
    }
  };

  const handleAnswerChange = (value) => {
    if (!currentQuestion) return;
    const questionId = currentQuestion.id;
    setAnswers((prev) => ({
      ...prev,
      [questionId]: value,
    }));
    saveLocalAnswer({
      ...localMeta,
      question: currentQuestion,
      number: currentIndex + 1,
      answer: value,
    });
    if (!examId) return;
    const isTextAnswer = [3, 4].includes(Number(currentQuestion.q_type));
    if (isTextAnswer) {
      const pending = debounceTimersRef.current[questionId];
      if (pending) clearTimeout(pending.timer);
      debounceTimersRef.current[questionId] = {
        value,
        timer: setTimeout(() => {
          delete debounceTimersRef.current[questionId];
          void queueAnswerSync(questionId, value);
        }, 500),
      };
    } else {
      void queueAnswerSync(questionId, value);
    }
  };

  // ---------------------------------------------------------------------
  // Selesaikan ujian: pastikan semua jawaban di perangkat sudah ada di
  // database sebelum status ujian ditutup. Prosesnya tampil ke siswa.
  // ---------------------------------------------------------------------
  const [finishFlow, setFinishFlow] = useState(null);

  const runFinish = useCallback(
    async ({ auto = false, force = false } = {}) => {
      if (!examId || finishLockRef.current) return;
      finishLockRef.current = true;
      const questionIds = new Set(questions.map((question) => String(question.id)));
      const base = { auto, step: 0, sent: 0, total: 0, missing: 0, error: null };
      setFinishFlow(base);

      try {
        // 1. Kirim yang masih tertunda, lalu baca jawaban di server.
        await Promise.allSettled([
          ...flushDebouncedAnswers(),
          ...Object.values(syncQueueRef.current)
            .map((entry) => entry.running)
            .filter(Boolean),
        ]);
        const serverRows = (await refetchSavedAnswers().unwrap()) || [];
        const serverMap = new Map(
          serverRows.map((row) => [String(row.question_id), row.answer_json]),
        );

        // Jawaban di perangkat: salinan localStorage, lalu jawaban di layar
        // (paling baru; juga menutup kasus penyimpanan lokal gagal).
        const deviceAnswers = new Map();
        listLocalAnswers(studentId, examId).forEach((row) => {
          deviceAnswers.set(String(row.question_id), row.answer);
        });
        Object.entries(answersRef.current).forEach(([questionId, value]) => {
          if (hasAnswerValue(value)) deviceAnswers.set(String(questionId), value);
        });

        const toSend = [...deviceAnswers.entries()].filter(
          ([questionId, value]) =>
            questionIds.has(questionId) &&
            (!hasAnswerValue(serverMap.get(questionId)) ||
              !isSameAnswer(serverMap.get(questionId), value)),
        );

        // 2. Kirim jawaban yang belum ada / berbeda di server.
        setFinishFlow({ ...base, step: 1, total: toSend.length });
        let sent = 0;
        for (const [questionId, value] of toSend) {
          try {
            await sendAnswerNow(Number(questionId), value);
          } catch {
            // dihitung ulang di langkah verifikasi
          }
          sent += 1;
          setFinishFlow({ ...base, step: 1, total: toSend.length, sent });
        }

        // 3. Periksa ulang: setiap jawaban di perangkat harus ada di server.
        setFinishFlow({ ...base, step: 2, total: toSend.length, sent });
        const verifyRows = toSend.length
          ? (await refetchSavedAnswers().unwrap()) || []
          : serverRows;
        const verified = new Set(
          verifyRows
            .filter((row) => hasAnswerValue(row.answer_json))
            .map((row) => String(row.question_id)),
        );
        const missing = [...deviceAnswers.keys()].filter(
          (questionId) => questionIds.has(questionId) && !verified.has(questionId),
        ).length;

        if (missing > 0 && !auto && !force) {
          setFinishFlow({
            ...base,
            step: 2,
            total: toSend.length,
            sent,
            missing,
            error: `${missing} jawaban belum tersimpan di server. Periksa koneksi internet lalu coba lagi.`,
          });
          finishLockRef.current = false;
          refreshUnsyncedCount();
          return;
        }

        // 4. Tutup ujian.
        setFinishFlow({ ...base, step: 3, total: toSend.length, sent, missing });
        await finishExam({ exam_id: examId }).unwrap();
        markLocalExamFinished(studentId, examId);
        setFinishFlow({ ...base, step: 4, total: toSend.length, sent, missing });
        message.success("Ujian berhasil diselesaikan.");
        window.setTimeout(() => leaveExamPage({ type: "exam:finished" }), 900);
      } catch (error) {
        finishLockRef.current = false;
        setFinishFlow((prev) => ({
          ...(prev || base),
          error:
            error?.data?.message ||
            "Gagal terhubung ke server. Periksa koneksi internet lalu coba lagi.",
        }));
      }
    },
    [
      examId,
      finishExam,
      flushDebouncedAnswers,
      leaveExamPage,
      questions,
      refetchSavedAnswers,
      refreshUnsyncedCount,
      sendAnswerNow,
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
                          {unsyncedCount} jawaban belum tersimpan, dicoba ulang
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
              {finishFlow.missing > 0 && !finishFlow.auto ? (
                <Button danger onClick={() => runFinish({ force: true })}>
                  Tetap selesaikan
                </Button>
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
            Setelah diselesaikan, jawaban tidak bisa diubah lagi. Sistem akan
            memeriksa jawaban di server dan mengirim jawaban yang tersimpan di
            perangkat ini bila ada yang belum masuk.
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
                      ? `${finishFlow.sent} dari ${finishFlow.total} jawaban dikirim`
                      : "Semua jawaban sudah ada di server"
                    : index === 2 && finishFlow.step > 2
                      ? finishFlow.missing > 0
                        ? `${finishFlow.missing} jawaban gagal tersimpan`
                        : "Semua jawaban tersimpan"
                      : null,
              }))}
            />
            {finishFlow.step === 1 && finishFlow.total > 0 ? (
              <Progress
                percent={Math.round((finishFlow.sent / finishFlow.total) * 100)}
                size="small"
              />
            ) : null}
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
