// Dipasang sekali di layout tab (hanya saat login):
// - daftarkan token push saat masuk, saat kembali ke foreground, dan saat token berganti;
// - notifikasi masuk saat aplikasi terbuka → muat ulang inbox & Beranda;
// - notifikasi diketuk (juga saat aplikasi dibuka dari notifikasi) → tandai
//   dibaca, lalu buka Absensi anak & tanggal terkait.
import { router } from "expo-router";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { useDispatch } from "react-redux";

import { api } from "../api/api";
import { notificationsApi } from "../features/notifications/api";
import {
  DEFAULT_ACTION_IDENTIFIER,
  addNotificationReceivedListener,
  addPushTokenListener,
  clearLastNotificationResponse,
  useLastNotificationResponse,
} from "./notifications";
import { dataOfResponse, notificationIdOf, responseKey, routeForNotification } from "./pushData";
import { registerPushDevice } from "./registerDevice";

export function usePushSetup() {
  const dispatch = useDispatch();
  const lastResponse = useLastNotificationResponse();
  const handled = useRef(new Set());

  useEffect(() => {
    dispatch(registerPushDevice());

    const appStateSub = AppState.addEventListener("change", (next) => {
      // Izin bisa baru diaktifkan dari pengaturan Android.
      if (next === "active") dispatch(registerPushDevice());
    });
    const tokenSub = addPushTokenListener(() => dispatch(registerPushDevice()));
    const receivedSub = addNotificationReceivedListener(() => {
      dispatch(api.util.invalidateTags(["Notifications", "Home", "Attendance"]));
    });

    return () => {
      appStateSub.remove();
      tokenSub.remove();
      receivedSub.remove();
    };
  }, [dispatch]);

  useEffect(() => {
    if (!lastResponse || lastResponse.actionIdentifier !== DEFAULT_ACTION_IDENTIFIER) return;
    const key = responseKey(lastResponse);
    if (!key || handled.current.has(key)) return;
    handled.current.add(key);
    clearLastNotificationResponse();

    const data = dataOfResponse(lastResponse);
    const id = notificationIdOf(data);
    if (id) {
      dispatch(notificationsApi.endpoints.markNotificationsRead.initiate({ ids: [id] }));
    }
    dispatch(api.util.invalidateTags(["Home", "Attendance"]));
    router.navigate(routeForNotification(data), { withAnchor: true });
  }, [dispatch, lastResponse]);
}
