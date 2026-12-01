// Masuk & keluar. Satu-satunya tempat token disimpan/dihapus selain 401 di api.js.
import { api } from "../../api/api";
import { clearToken, getToken, saveToken } from "../../storage/authToken";
import { clearSchool } from "../../storage/schoolStorage";
import { unregisterPushDevice } from "../../push/registerDevice";
import { schoolCleared } from "../school/schoolSlice";
import { authApi } from "./api";
import { ROLE_DENIED_MESSAGE, isMobileRole } from "./roles";
import { signedIn, signedOut } from "./sessionSlice";

export const NO_MOBILE_TOKEN_MESSAGE =
  "Server sekolah belum mendukung login dari aplikasi. Hubungi sekolah.";

/**
 * Login. Melempar Error berisi pesan untuk pengguna bila ditolak.
 * Error dari server (salah kata sandi, akun nonaktif) dilempar apa adanya
 * (objek error RTK Query) agar pesannya bisa dibaca dengan getErrorMessage.
 */
export const signIn =
  ({ username, password }) =>
  async (dispatch) => {
    const result = await dispatch(
      authApi.endpoints.signIn.initiate({ username, password }),
    ).unwrap();

    if (!isMobileRole(result?.user?.role)) {
      // Cabut sesi yang baru dibuat agar tidak menggantung di server.
      if (result?.token) {
        await dispatch(authApi.endpoints.logout.initiate(result.token)).unwrap().catch(() => {});
      }
      throw new Error(ROLE_DENIED_MESSAGE);
    }
    if (!result.token) throw new Error(NO_MOBILE_TOKEN_MESSAGE);

    await saveToken(result.token);
    dispatch(signedIn(result.user));
    return result.user;
  };

/**
 * Keluar (dan opsional lupakan sekolah). Kegagalan server diabaikan: sesi
 * lokal tetap dihapus.
 * @param {{ forgetSchool?: boolean, notice?: string }} [options]
 */
export const signOut =
  ({ forgetSchool = false, notice } = {}) =>
  async (dispatch) => {
    // Lepas token push dulu (butuh sesi), lalu cabut sesi di server.
    await dispatch(unregisterPushDevice());
    if (getToken()) {
      await dispatch(authApi.endpoints.logout.initiate()).unwrap().catch(() => {});
    }
    await clearToken();
    dispatch(api.util.resetApiState());
    if (forgetSchool) {
      await clearSchool();
      dispatch(schoolCleared());
    }
    dispatch(signedOut(notice ? { notice } : undefined));
  };
