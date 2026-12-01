// Status izin notifikasi untuk layar (Beranda: ajakan, Akun: status + aksi).
import { useCallback, useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import { useDispatch, useSelector } from "react-redux";

import { getPushPermission, requestPushPermission } from "./notifications";
import { isPromptDismissed, setPromptDismissed } from "./pushStorage";
import { registerPushDevice, schoolSupportsPush } from "./registerDevice";

/**
 * @returns {{
 *   supported: boolean,
 *   status: "unknown"|"granted"|"denied"|"undetermined",
 *   promptDismissed: boolean,
 *   requesting: boolean,
 *   request: () => Promise<void>,
 *   dismissPrompt: () => Promise<void>,
 *   openSettings: () => void,
 * }}
 */
export function usePushPermission() {
  const dispatch = useDispatch();
  const supported = useSelector(schoolSupportsPush);
  const [status, setStatus] = useState("unknown");
  const [promptDismissed, setDismissed] = useState(true);
  const [requesting, setRequesting] = useState(false);

  useEffect(() => {
    let mounted = true;
    const load = () =>
      Promise.all([getPushPermission(), isPromptDismissed()]).then(([next, dismissed]) => {
        if (!mounted) return;
        setStatus(next);
        setDismissed(dismissed);
      });
    load();
    // Kembali dari pengaturan Android: baca ulang status izin.
    const sub = AppState.addEventListener("change", (next) => {
      if (next === "active") load();
    });
    return () => {
      mounted = false;
      sub.remove();
    };
  }, []);

  const request = useCallback(async () => {
    setRequesting(true);
    try {
      const next = await requestPushPermission();
      setStatus(next);
      if (next === "granted") await dispatch(registerPushDevice());
    } finally {
      setRequesting(false);
    }
  }, [dispatch]);

  const dismissPrompt = useCallback(async () => {
    setDismissed(true);
    await setPromptDismissed(true);
  }, []);

  const openSettings = useCallback(() => {
    Linking.openSettings().catch(() => {});
  }, []);

  return { supported, status, promptDismissed, requesting, request, dismissPrompt, openSettings };
}
