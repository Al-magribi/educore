// Pembungkus expo-notifications (SDK 58): handler foreground, channel Android,
// izin, dan token push Expo. Satu-satunya file yang memanggil modul native ini.
import { isRunningInExpoGo } from "expo";
import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { AndroidImportance } from "expo-notifications";
import { Platform } from "react-native";

import { colors } from "../theme/tokens";
import { ATTENDANCE_CHANNEL_ID, ATTENDANCE_CHANNEL_NAME } from "./pushData";

let handlerConfigured = false;

/** Notifikasi yang datang saat aplikasi terbuka tetap tampil sebagai banner. */
export function configureForegroundHandler() {
  if (handlerConfigured) return;
  handlerConfigured = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Channel "absensi" (importance HIGH). Wajib ada sebelum meminta izin di
 * Android 13+ agar dialog izin muncul. Aman dipanggil berulang.
 */
export async function ensureAttendanceChannel() {
  if (Platform.OS !== "android") return;
  await Notifications.setNotificationChannelAsync(ATTENDANCE_CHANNEL_ID, {
    name: ATTENDANCE_CHANNEL_NAME,
    description: "Kabar saat siswa tiba, pulang, atau absensinya diperbarui sekolah.",
    importance: AndroidImportance.HIGH,
    vibrationPattern: [0, 250, 250, 250],
    lightColor: colors.primary,
  });
}

/** @returns {Promise<"granted"|"denied"|"undetermined">} */
export async function getPushPermission() {
  try {
    const { status } = await Notifications.getPermissionsAsync();
    return status === "granted" || status === "denied" ? status : "undetermined";
  } catch {
    return "undetermined";
  }
}

/**
 * Minta izin (dialog sistem). Bila sebelumnya ditolak permanen, Android tidak
 * menampilkan dialog lagi; arahkan ke pengaturan.
 * @returns {Promise<"granted"|"denied"|"undetermined">}
 */
export async function requestPushPermission() {
  await ensureAttendanceChannel().catch(() => {});
  try {
    const { status } = await Notifications.requestPermissionsAsync();
    return status === "granted" ? "granted" : "denied";
  } catch {
    return "denied";
  }
}

/** projectId EAS, diisi `eas init` di app.config.js (extra.eas.projectId). */
export const getProjectId = () =>
  Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;

/**
 * Expo Go (SDK 53+) tidak mendukung push remote di Android: fungsi token
 * melempar error. Di sana push dilewati; layar lain tetap bisa dicoba.
 */
export const pushTokenUnsupported = () => isRunningInExpoGo();

/**
 * Pantau pergantian token push. Di Expo Go mengembalikan subscription kosong.
 * @param {() => void} listener
 */
export function addPushTokenListener(listener) {
  if (pushTokenUnsupported()) return { remove() {} };
  return Notifications.addPushTokenListener(listener);
}

/**
 * Token push Expo perangkat ini.
 * @returns {Promise<{ token: string } | { token: null, reason: string }>}
 */
export async function getExpoPushToken() {
  if (pushTokenUnsupported()) return { token: null, reason: "expo_go" };
  if (!Device.isDevice) return { token: null, reason: "emulator" };
  const projectId = getProjectId();
  if (!projectId) return { token: null, reason: "no_project_id" };
  const { data } = await Notifications.getExpoPushTokenAsync({ projectId });
  return data ? { token: data } : { token: null, reason: "no_token" };
}

export const deviceName = () => Device.modelName ?? null;

export {
  DEFAULT_ACTION_IDENTIFIER,
  addNotificationReceivedListener,
  clearLastNotificationResponse,
  useLastNotificationResponse,
} from "expo-notifications";
