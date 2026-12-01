// Validasi sesi tersimpan saat masuk area tab: load-user dengan Bearer.
// 401 ditangani baseQuery (sesi berakhir). Role selain siswa/orang tua dikeluarkan.
import { useEffect } from "react";
import { useDispatch } from "react-redux";

import { useLoadUserQuery } from "./api";
import { ROLE_DENIED_MESSAGE, isMobileRole } from "./roles";
import { signOut } from "./session";
import { userLoaded } from "./sessionSlice";

export function useSessionUser() {
  const dispatch = useDispatch();
  const { data } = useLoadUserQuery();

  useEffect(() => {
    if (!data) return;
    if (isMobileRole(data.role)) dispatch(userLoaded(data));
    else dispatch(signOut({ notice: ROLE_DENIED_MESSAGE }));
  }, [data, dispatch]);
}
