// baseQuery dinamis: base URL dari sekolah yang dipilih, Bearer dari SecureStore.
// Semua request aplikasi lewat sini (mobile/CLAUDE.md §2). Jangan fetch langsung.
import { fetchBaseQuery } from "@reduxjs/toolkit/query";

import { SESSION_EXPIRED_MESSAGE } from "../features/auth/sessionSlice";
import { ERROR_MESSAGES, NO_SCHOOL } from "./errors";

export const CLIENT_ID = "educore-mobile";
export const DEFAULT_TIMEOUT_MS = 15000;

const ABSOLUTE_URL = /^https?:\/\//i;

export const joinUrl = (baseUrl, path) =>
  `${baseUrl.replace(/\/+$/, "")}/${String(path).replace(/^\/+/, "")}`;

/** Header standar aplikasi (dipakai juga untuk unduhan berkas, src/api/download.js). */
export const buildHeaders = ({ token, appVersion, accept = "application/json" }) => ({
  Accept: accept,
  "X-Client": CLIENT_ID,
  "X-App-Version": appVersion,
  ...(token ? { Authorization: `Bearer ${token}` } : {}),
});

/**
 * @param {object} options
 * @param {(api) => string|null} options.getBaseUrl   mis. state.school.baseUrl
 * @param {() => string|null} options.getToken        token di memori
 * @param {(api) => Promise<void>|void} options.onUnauthorized  dipanggil sekali saat 401 dengan token
 * @param {string} options.appVersion
 * @param {typeof fetch} [options.fetchFn]            untuk tes
 * @param {number} [options.timeout]
 */
export function createBaseQuery({
  getBaseUrl,
  getToken,
  onUnauthorized,
  appVersion,
  fetchFn,
  timeout = DEFAULT_TIMEOUT_MS,
}) {
  const rawBaseQuery = fetchBaseQuery({
    baseUrl: "",
    timeout,
    fetchFn,
    // Autentikasi hanya lewat Bearer. Cookie dari /signin tidak dipakai.
    credentials: "omit",
  });

  return async function baseQuery(args, api, extraOptions) {
    const request = typeof args === "string" ? { url: args } : { ...args };

    // URL absolut hanya untuk memeriksa domain baru (app-info) sebelum disimpan.
    if (!ABSOLUTE_URL.test(request.url)) {
      const baseUrl = getBaseUrl(api);
      if (!baseUrl) {
        return { error: { status: NO_SCHOOL, data: { message: ERROR_MESSAGES.noSchool } } };
      }
      request.url = joinUrl(baseUrl, request.url);
    }

    const token = getToken();
    // Header dari request tidak boleh menimpa Authorization.
    const { Authorization, ...standard } = buildHeaders({ token, appVersion });
    request.headers = {
      ...standard,
      ...request.headers,
      ...(Authorization ? { Authorization } : {}),
    };

    const result = await rawBaseQuery(request, api, extraOptions);

    // 401 tanpa token = salah kata sandi saat login: biarkan pesan server.
    // 401 dengan token = sesi dicabut/kedaluwarsa: hapus sesi sekali saja,
    // walaupun beberapa request gagal bersamaan.
    if (result.error?.status === 401 && token) {
      if (getToken() === token) await onUnauthorized(api);
      return {
        ...result,
        error: { ...result.error, data: { message: SESSION_EXPIRED_MESSAGE } },
      };
    }

    return result;
  };
}
