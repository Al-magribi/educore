// Status sesi login. Token TIDAK disimpan di sini (lihat src/storage/authToken.js).
import { createSlice } from "@reduxjs/toolkit";

export const SESSION_EXPIRED_MESSAGE = "Sesi berakhir, silakan masuk lagi.";

const initialState = {
  // unknown: storage belum dibaca · signedOut · signedIn
  status: "unknown",
  user: null,
  // Pesan yang ditampilkan sekali di layar Login (mis. sesi berakhir).
  notice: null,
};

const sessionSlice = createSlice({
  name: "session",
  initialState,
  reducers: {
    /** payload: { hasToken: boolean } */
    sessionHydrated: (state, { payload }) => {
      state.status = payload.hasToken ? "signedIn" : "signedOut";
    },
    /** payload: user dari /api/auth/signin */
    signedIn: (state, { payload }) => {
      state.status = "signedIn";
      state.user = payload ?? null;
      state.notice = null;
    },
    /** payload: user dari /api/auth/load-user */
    userLoaded: (state, { payload }) => {
      state.user = payload ?? null;
    },
    /** payload (opsional): { notice } */
    signedOut: (state, { payload }) => {
      state.status = "signedOut";
      state.user = null;
      state.notice = payload?.notice ?? null;
    },
    sessionExpired: (state) => {
      state.status = "signedOut";
      state.user = null;
      state.notice = SESSION_EXPIRED_MESSAGE;
    },
    noticeDismissed: (state) => {
      state.notice = null;
    },
  },
});

export const {
  sessionHydrated,
  signedIn,
  userLoaded,
  signedOut,
  sessionExpired,
  noticeDismissed,
} = sessionSlice.actions;
export default sessionSlice.reducer;

export const selectSession = (state) => state.session;
export const selectUser = (state) => state.session.user;
export const selectUserRole = (state) => state.session.user?.role ?? null;
export const selectIsSignedIn = (state) => state.session.status === "signedIn";
