import { api } from "../../api/api";

export const authApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Respons: { message, user, token } (token hanya untuk X-Client: educore-mobile). */
    signIn: build.mutation({
      query: ({ username, password }) => ({
        url: "/api/auth/signin",
        method: "POST",
        body: { username, password },
      }),
    }),
    loadUser: build.query({
      query: () => "/api/auth/load-user",
      providesTags: ["Me"],
    }),
    /**
     * Arg token (opsional): mencabut sesi yang belum disimpan, mis. akun guru
     * yang ditolak setelah login. Tanpa arg, memakai token tersimpan.
     */
    logout: build.mutation({
      query: (token) => ({
        url: "/api/auth/logout",
        method: "POST",
        timeout: 5000,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      }),
    }),
  }),
});

export const { useSignInMutation, useLoadUserQuery, useLogoutMutation } = authApi;
