// Sekolah yang sedang dipakai. Sumber base URL satu-satunya (mobile/CLAUDE.md §2).
import { createSlice } from "@reduxjs/toolkit";

const empty = {
  host: null,
  baseUrl: null,
  school: null,
  features: [],
  apiVersion: null,
};

const initialState = {
  // unknown: storage belum dibaca · none: belum memilih sekolah · selected
  status: "unknown",
  ...empty,
  // Diisi saat cek ulang app-info menemukan aplikasi harus diperbarui atau
  // sekolah mematikan aplikasi: { reason, message }.
  blocked: null,
};

const fromSaved = (saved) => ({
  status: "selected",
  host: saved.host,
  baseUrl: saved.baseUrl,
  school: saved.school ?? null,
  features: saved.features ?? [],
  apiVersion: saved.apiVersion ?? 1,
  blocked: null,
});

const schoolSlice = createSlice({
  name: "school",
  initialState,
  reducers: {
    /** payload: SavedSchool | null (hasil loadSchool) */
    schoolHydrated: (_state, { payload }) =>
      payload ? fromSaved(payload) : { status: "none", ...empty, blocked: null },
    /** payload: SavedSchool */
    schoolSelected: (_state, { payload }) => fromSaved(payload),
    schoolCleared: () => ({ status: "none", ...empty, blocked: null }),
    /** payload: { school, features, apiVersion } dari cek ulang app-info */
    schoolInfoUpdated: (state, { payload }) => {
      state.school = payload.school;
      state.features = payload.features;
      state.apiVersion = payload.apiVersion;
      state.blocked = null;
    },
    /** payload: { reason: "update_required"|"disabled", message } */
    schoolBlocked: (state, { payload }) => {
      state.blocked = payload;
    },
  },
});

export const {
  schoolHydrated,
  schoolSelected,
  schoolCleared,
  schoolInfoUpdated,
  schoolBlocked,
} = schoolSlice.actions;
export default schoolSlice.reducer;

export const selectSchool = (state) => state.school;
export const selectBaseUrl = (state) => state.school.baseUrl;

/** Fitur yang didukung server sekolah ini (appInfo.mobile.features). */
export const selectHasFeature = (state, feature) =>
  state.school.features.includes(feature);
