// Token push Expo yang terakhir didaftarkan ke server sekolah, untuk
// DELETE /api/mobile/devices/:token saat keluar. Token push bukan rahasia
// login (tidak bisa dipakai memanggil API), jadi boleh di AsyncStorage.
// Token SESI tetap hanya di SecureStore (src/storage/authToken.js).
import AsyncStorage from "@react-native-async-storage/async-storage";

const DEVICE_KEY = "educore.push.device";
const PROMPT_KEY = "educore.push.prompt_dismissed";

/** @returns {Promise<{ token: string, baseUrl: string } | null>} */
export async function loadPushDevice() {
  try {
    const raw = await AsyncStorage.getItem(DEVICE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.token && parsed?.baseUrl ? parsed : null;
  } catch {
    return null;
  }
}

export async function savePushDevice({ token, baseUrl }) {
  await AsyncStorage.setItem(DEVICE_KEY, JSON.stringify({ token, baseUrl }));
}

export async function clearPushDevice() {
  await AsyncStorage.removeItem(DEVICE_KEY).catch(() => {});
}

/** Pengguna menekan "Nanti saja" pada ajakan mengaktifkan notifikasi. */
export async function isPromptDismissed() {
  try {
    return (await AsyncStorage.getItem(PROMPT_KEY)) === "1";
  } catch {
    return false;
  }
}

export async function setPromptDismissed(dismissed) {
  if (dismissed) await AsyncStorage.setItem(PROMPT_KEY, "1");
  else await AsyncStorage.removeItem(PROMPT_KEY);
}
