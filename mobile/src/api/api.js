// Instance RTK Query tunggal. Endpoint ditambahkan per fitur lewat
// api.injectEndpoints di src/features/<fitur>/api.js.
import { createApi } from "@reduxjs/toolkit/query/react";

import { sessionExpired } from "../features/auth/sessionSlice";
import { clearToken, getToken } from "../storage/authToken";
import { APP_VERSION } from "../utils/appConfig";
import { createBaseQuery } from "./baseQuery";

export const api = createApi({
  reducerPath: "api",
  baseQuery: createBaseQuery({
    getBaseUrl: ({ getState }) => getState().school.baseUrl,
    getToken,
    onUnauthorized: async ({ dispatch }) => {
      await clearToken();
      dispatch(sessionExpired());
      // Buang cache akun ini setelah request yang sedang berjalan selesai;
      // reset langsung akan membatalkan request itu (AbortError) dan
      // menghilangkan pesan "Sesi berakhir".
      setTimeout(() => dispatch(api.util.resetApiState()), 0);
    },
    appVersion: APP_VERSION,
  }),
  tagTypes: [
    "Me",
    "Home",
    "Attendance",
    "Notifications",
    "Academic",
    "Points",
    "Bills",
    "Savings",
    "Tahfiz",
    "StudentProfile",
  ],
  // Aplikasi selalu online: data diambil ulang saat kembali ke foreground
  // atau saat koneksi pulih (lihat setupAppListeners di store.js).
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});
