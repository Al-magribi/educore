// Deteksi siswa meninggalkan layar ujian (docs/RANCANGAN.md §4.7): AppState +
// fokus jendela + split screen dari modul native exam-guard.
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import { addWindowStateListener, getWindowState } from "../../../modules/exam-guard";
import { isAwayState } from "./examSession";

/**
 * Memanggil `onLeave` sekali saat siswa meninggalkan layar ujian dan `onReturn`
 * saat kembali. Kejadian beruntun (inactive → background, hilang fokus lalu
 * split screen) digabung jadi satu pasang leave/return.
 *
 * Jangan menampilkan Alert/Modal React Native di layar ujian selama aktif:
 * dialog adalah jendela sendiri, jadi ikut terhitung kehilangan fokus.
 *
 * @param {{ enabled: boolean, onLeave: () => void, onReturn: () => void }} options
 */
export function useExamGuard({ enabled, onLeave, onReturn }) {
  const handlers = useRef({ onLeave, onReturn });
  useEffect(() => {
    handlers.current = { onLeave, onReturn };
  }, [onLeave, onReturn]);

  useEffect(() => {
    if (!enabled) return undefined;
    const state = { appState: AppState.currentState ?? "active", ...getWindowState() };
    let away = false;

    const update = (patch) => {
      Object.assign(state, patch);
      const next = isAwayState(state);
      if (next === away) return;
      away = next;
      if (next) handlers.current.onLeave?.();
      else handlers.current.onReturn?.();
    };

    const appSubscription = AppState.addEventListener("change", (appState) =>
      update({ appState }),
    );
    const removeWindowListener = addWindowStateListener(({ focused, multiWindow }) =>
      update({ focused, multiWindow }),
    );
    update({});

    return () => {
      appSubscription.remove();
      removeWindowListener();
    };
  }, [enabled]);
}

/** Split screen saat ini (untuk menolak mulai ujian di layar terpisah). */
export function useMultiWindow() {
  const [multiWindow, setMultiWindow] = useState(() => getWindowState().multiWindow);
  useEffect(
    () => addWindowStateListener((state) => setMultiWindow(Boolean(state.multiWindow))),
    [],
  );
  return multiWindow;
}
