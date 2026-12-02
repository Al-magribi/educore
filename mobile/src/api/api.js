// Instance RTK Query tunggal. Endpoint ditambahkan per fitur lewat
// api.injectEndpoints di src/features/<fitur>/api.js.
import { createApi } from "@reduxjs/toolkit/query/react";

import { sessionExpired } from "../features/auth/sessionSlice";
import { clearToken, getToken } from "../storage/authToken";
import { APP_VERSION } from "../utils/appConfig";
import { createBaseQuery } from "./baseQuery";
import { createDownloader } from "./download";
import { downloadToCache } from "./nativeDownload";

const getBaseUrl = ({ getState }) => getState().school.baseUrl;

const onUnauthorized = async ({ dispatch }) => {
  await clearToken();
  dispatch(sessionExpired());
  // Buang cache akun ini setelah request yang sedang berjalan selesai;
  // reset langsung akan membatalkan request itu (AbortError) dan
  // menghilangkan pesan "Sesi berakhir".
  setTimeout(() => dispatch(api.util.resetApiState()), 0);
};

/**
 * Unduh berkas ber-login ke cache. Dipakai di queryFn endpoint fitur:
 * `queryFn: (arg, api) => downloadFile({ url, params, fileName }, api)`.
 */
export const downloadFile = createDownloader({
  getBaseUrl,
  getToken,
  onUnauthorized,
  appVersion: APP_VERSION,
  downloadFn: downloadToCache,
});

export const api = createApi({
  reducerPath: "api",
  baseQuery: createBaseQuery({
    getBaseUrl,
    getToken,
    onUnauthorized,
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
    "StudentDocuments",
    "Schedule",
    "Subjects",
    "Exams",
    "ClassCash",
  ],
  // Aplikasi selalu online: data diambil ulang saat kembali ke foreground
  // atau saat koneksi pulih (lihat setupAppListeners di store.js).
  refetchOnFocus: true,
  refetchOnReconnect: true,
  endpoints: () => ({}),
});
