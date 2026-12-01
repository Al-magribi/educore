import { api } from "../api/api";

export const pushApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Body: { expo_push_token, platform, app_version, device_name } (RANCANGAN.md §4.3). */
    registerDevice: build.mutation({
      query: (body) => ({ url: "/api/mobile/devices", method: "POST", body }),
    }),
    /** Menonaktifkan token perangkat ini di server sekolah. */
    unregisterDevice: build.mutation({
      query: (token) => ({
        url: `/api/mobile/devices/${encodeURIComponent(token)}`,
        method: "DELETE",
        timeout: 5000,
      }),
    }),
  }),
});
