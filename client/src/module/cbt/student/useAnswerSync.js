import { useCallback, useEffect, useRef, useState } from "react";
import { useSaveStudentExamAnswersBatchMutation } from "../../../service/cbt/ApiExam";
import { applySyncResults, listPendingAnswers } from "./localAnswers";

// Satu kiriman dibatasi jumlah dan ukurannya (uraian bisa panjang); sisanya
// menyusul di kiriman berikutnya.
const BATCH_MAX_ITEMS = 50;
const BATCH_MAX_BYTES = 512 * 1024;
// keepalive (saat halaman ditutup) dibatasi browser sekitar 64 KB.
const KEEPALIVE_MAX_BYTES = 60 * 1024;
// Gagal kirim: coba lagi dengan jeda yang makin panjang + acak, supaya ratusan
// perangkat tidak menyerbu server bersamaan saat koneksi lab pulih.
const RETRY_BASE_MS = 2000;
const RETRY_MAX_MS = 60000;

const takeBatch = (pending, maxBytes = BATCH_MAX_BYTES) => {
  const batch = [];
  let bytes = 0;
  for (const item of pending) {
    const size = JSON.stringify(item).length;
    if (batch.length && (batch.length >= BATCH_MAX_ITEMS || bytes + size > maxBytes)) {
      break;
    }
    if (!batch.length && size > maxBytes) break;
    batch.push(item);
    bytes += size;
  }
  return batch;
};

const retryDelay = (failures) => {
  const base = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * 2 ** Math.max(0, failures - 1));
  return Math.round(base * (0.7 + Math.random() * 0.6));
};

/**
 * Antrean kirim jawaban dari salinan di perangkat (localAnswers) ke server.
 *
 * - schedule(ms): kirim setelah jeda (yang paling cepat menang).
 * - pause()/drain(): dipakai saat menyelesaikan ujian, agar sisa jawaban
 *   dikirim bersama permintaan selesai, bukan berbarengan.
 * - sendKeepalive(): kirim yang tertunda saat halaman ditutup.
 * onAttemptChanged: sesi ujian diulang pengawas (409).
 * onBlocked: status ujian tidak mengizinkan simpan (403), mis. dikeluarkan.
 */
export const useAnswerSync = ({
  examId,
  studentId,
  attemptId,
  enabled,
  onAttemptChanged,
  onBlocked,
}) => {
  const [saveBatch] = useSaveStudentExamAnswersBatchMutation();
  const [pendingCount, setPendingCount] = useState(0);
  const stateRef = useRef({
    timer: null,
    dueAt: 0,
    inflight: null,
    failures: 0,
    stopped: false,
    paused: false,
  });
  const paramsRef = useRef({});
  const flushRef = useRef(null);

  useEffect(() => {
    paramsRef.current = {
      examId,
      studentId,
      attemptId,
      enabled,
      onAttemptChanged,
      onBlocked,
    };
  }, [examId, studentId, attemptId, enabled, onAttemptChanged, onBlocked]);

  const refreshCount = useCallback(() => {
    const { examId: exam, studentId: student } = paramsRef.current;
    setPendingCount(exam && student ? listPendingAnswers(student, exam).length : 0);
  }, []);

  const schedule = useCallback((delayMs = 0) => {
    const state = stateRef.current;
    if (state.stopped || state.paused) return;
    const dueAt = Date.now() + delayMs;
    if (state.timer && state.dueAt <= dueAt) return;
    if (state.timer) window.clearTimeout(state.timer);
    state.dueAt = dueAt;
    state.timer = window.setTimeout(() => {
      state.timer = null;
      void flushRef.current?.();
    }, delayMs);
  }, []);

  const flush = useCallback(async () => {
    const state = stateRef.current;
    if (state.inflight) return state.inflight;
    if (state.timer) {
      window.clearTimeout(state.timer);
      state.timer = null;
    }
    const { examId: exam, studentId: student, attemptId: attempt, enabled: on } =
      paramsRef.current;
    if (!on || state.stopped || state.paused || !exam || !student || !attempt) {
      return false;
    }
    const batch = takeBatch(listPendingAnswers(student, exam));
    if (!batch.length) {
      refreshCount();
      return true;
    }

    state.inflight = (async () => {
      try {
        const response = await saveBatch({
          exam_id: exam,
          attempt_id: attempt,
          answers: batch,
        }).unwrap();
        applySyncResults(student, exam, response?.results || []);
        state.failures = 0;
        return true;
      } catch (error) {
        if (error?.status === 409) {
          state.stopped = true;
          paramsRef.current.onAttemptChanged?.(error.data);
        } else if (error?.status === 403) {
          state.stopped = true;
          paramsRef.current.onBlocked?.(error.data);
        } else {
          state.failures += 1;
        }
        return false;
      } finally {
        state.inflight = null;
        refreshCount();
      }
    })();

    const ok = await state.inflight;
    if (listPendingAnswers(student, exam).length) {
      schedule(ok ? 0 : retryDelay(state.failures));
    }
    return ok;
  }, [refreshCount, saveBatch, schedule]);

  useEffect(() => {
    flushRef.current = flush;
  }, [flush]);

  // Sesi baru (masuk ulang / diulang): mulai dari keadaan bersih.
  useEffect(() => {
    const state = stateRef.current;
    state.stopped = false;
    state.paused = false;
    state.failures = 0;
  }, [examId, attemptId]);

  useEffect(() => {
    if (!enabled) return undefined;
    const state = stateRef.current;
    const onOnline = () => {
      state.failures = 0;
      schedule(0);
    };
    window.addEventListener("online", onOnline);
    return () => {
      window.removeEventListener("online", onOnline);
      if (state.timer) window.clearTimeout(state.timer);
      state.timer = null;
    };
  }, [enabled, schedule]);

  /** Hentikan kiriman berkala dan tunggu kiriman yang sedang berjalan. */
  const drain = useCallback(async () => {
    const state = stateRef.current;
    state.paused = true;
    if (state.timer) {
      window.clearTimeout(state.timer);
      state.timer = null;
    }
    if (state.inflight) await state.inflight.catch(() => null);
  }, []);

  const resume = useCallback(() => {
    stateRef.current.paused = false;
    refreshCount();
    schedule(0);
  }, [refreshCount, schedule]);

  const sendKeepalive = useCallback(() => {
    const { examId: exam, studentId: student, attemptId: attempt } = paramsRef.current;
    if (!exam || !student || !attempt || stateRef.current.stopped) return;
    const batch = takeBatch(listPendingAnswers(student, exam), KEEPALIVE_MAX_BYTES);
    if (!batch.length) return;
    try {
      // Hasilnya tidak ditunggu: saat halaman dibuka lagi, client_seq dari
      // server menandai mana yang sudah masuk.
      fetch(`/api/cbt/student-exams/${exam}/answers/batch`, {
        method: "POST",
        credentials: "include",
        keepalive: true,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ attempt_id: attempt, answers: batch }),
      }).catch(() => null);
    } catch {
      // halaman sudah ditutup
    }
  }, []);

  return {
    pendingCount,
    refreshCount,
    schedule,
    flush,
    drain,
    resume,
    sendKeepalive,
  };
};
