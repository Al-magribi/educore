import { api } from "../../api/api";

export const APP_INFO_TIMEOUT_MS = 10000;

export const schoolApi = api.injectEndpoints({
  endpoints: (build) => ({
    /**
     * Arg baseUrl: memeriksa domain baru (layar domain).
     * Arg undefined: sekolah yang tersimpan (cek ulang saat aplikasi dibuka).
     */
    getAppInfo: build.query({
      query: (baseUrl) => ({
        url: baseUrl ? `${baseUrl}/api/mobile/app-info` : "/api/mobile/app-info",
        timeout: APP_INFO_TIMEOUT_MS,
      }),
      keepUnusedDataFor: 0,
    }),
  }),
});

export const { useGetAppInfoQuery, useLazyGetAppInfoQuery } = schoolApi;
