// Membaca sekolah & token tersimpan saat aplikasi dibuka, sebelum splash ditutup.
import { clearToken, loadToken } from "../../storage/authToken";
import { loadSchool } from "../../storage/schoolStorage";
import { sessionHydrated } from "../auth/sessionSlice";
import { schoolHydrated } from "../school/schoolSlice";

export async function bootstrap(dispatch) {
  const [token, school] = await Promise.all([loadToken(), loadSchool()]);

  // Token tanpa sekolah tidak berguna (tidak tahu servernya): buang.
  if (token && !school) await clearToken();

  dispatch(schoolHydrated(school));
  dispatch(sessionHydrated({ hasToken: Boolean(token && school) }));
}
