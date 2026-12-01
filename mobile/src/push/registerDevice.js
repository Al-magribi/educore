// Mendaftarkan / melepas token push perangkat ke server sekolah
// (docs/RANCANGAN.md §3.2 & §3.4). Thunk Redux; semua kegagalan ditelan karena
// notifikasi tidak boleh menghalangi masuk atau keluar.
import { getToken } from "../storage/authToken";
import { APP_VERSION } from "../utils/appConfig";
import { pushApi } from "./api";
import {
  deviceName,
  ensureAttendanceChannel,
  getExpoPushToken,
  getPushPermission,
} from "./notifications";
import { clearPushDevice, loadPushDevice, savePushDevice } from "./pushStorage";

export const PUSH_FEATURE = "attendance_push";

/** Server sekolah ini mendukung notifikasi aplikasi (appInfo.mobile.features). */
export const schoolSupportsPush = (state) => state.school.features.includes(PUSH_FEATURE);

/**
 * Daftarkan perangkat bila sudah login, server mendukung, dan izin diberikan.
 * Tidak meminta izin (itu tugas layar, dengan penjelasan lebih dulu).
 * @returns {Promise<{ registered: boolean, reason?: string }>}
 */
export const registerPushDevice = () => async (dispatch, getState) => {
  const state = getState();
  if (state.session.status !== "signedIn" || !getToken()) {
    return { registered: false, reason: "signed_out" };
  }
  if (!schoolSupportsPush(state)) return { registered: false, reason: "unsupported" };
  if ((await getPushPermission()) !== "granted") {
    return { registered: false, reason: "permission" };
  }

  try {
    await ensureAttendanceChannel();
    const result = await getExpoPushToken();
    if (!result.token) return { registered: false, reason: result.reason };

    await dispatch(
      pushApi.endpoints.registerDevice.initiate({
        expo_push_token: result.token,
        platform: "android",
        app_version: APP_VERSION,
        device_name: deviceName(),
      }),
    ).unwrap();
    await savePushDevice({ token: result.token, baseUrl: getState().school.baseUrl });
    return { registered: true };
  } catch {
    return { registered: false, reason: "error" };
  }
};

/** Lepas token dari server sekolah sebelum logout. Gagal = diabaikan. */
export const unregisterPushDevice = () => async (dispatch, getState) => {
  const saved = await loadPushDevice();
  if (saved && getToken() && saved.baseUrl === getState().school.baseUrl) {
    await dispatch(pushApi.endpoints.unregisterDevice.initiate(saved.token))
      .unwrap()
      .catch(() => {});
  }
  await clearPushDevice();
};
