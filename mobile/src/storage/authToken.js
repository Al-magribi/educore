// Token sesi (JWT 90 hari) disimpan HANYA di expo-secure-store (Android Keystore).
// Jangan menulis token ke log, AsyncStorage, Redux, atau laporan error.
// Lihat mobile/CLAUDE.md §2 dan docs/RANCANGAN.md §4.2.
//
// Nilai disalin ke memori setelah loadToken() agar baseQuery tidak membaca
// Keystore di setiap request.
import * as SecureStore from "expo-secure-store";

const KEY = "educore.auth_token";

let cached = null;

/** Baca token dari SecureStore ke memori. Dipanggil sekali saat aplikasi mulai. */
export async function loadToken() {
  try {
    cached = (await SecureStore.getItemAsync(KEY)) || null;
  } catch {
    // Keystore rusak (mis. setelah restore backup): anggap belum login.
    cached = null;
  }
  return cached;
}

/** Token di memori; null bila belum login atau loadToken() belum dipanggil. */
export function getToken() {
  return cached;
}

export async function saveToken(token) {
  if (!token || typeof token !== "string") {
    throw new Error("Token kosong tidak boleh disimpan.");
  }
  await SecureStore.setItemAsync(KEY, token);
  cached = token;
}

export async function clearToken() {
  cached = null;
  try {
    await SecureStore.deleteItemAsync(KEY);
  } catch {
    // Tidak ada yang bisa dilakukan; token di memori sudah dihapus.
  }
}
