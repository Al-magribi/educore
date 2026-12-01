// Anak yang sedang dilihat orang tua; dipakai bersama oleh Beranda & Absensi.
import { createSlice } from "@reduxjs/toolkit";

import { sessionExpired, signedOut } from "../auth/sessionSlice";

const childSlice = createSlice({
  name: "child",
  initialState: { selectedId: null },
  reducers: {
    childSelected: (state, { payload }) => {
      state.selectedId = payload ?? null;
    },
  },
  extraReducers: (builder) => {
    const reset = (state) => {
      state.selectedId = null;
    };
    builder.addCase(signedOut, reset).addCase(sessionExpired, reset);
  },
});

export const { childSelected } = childSlice.actions;
export default childSlice.reducer;

export const selectSelectedChildId = (state) => state.child.selectedId;

/** Anak terpilih bila masih ada di daftar; kalau tidak, anak pertama. */
export function pickChild(students, selectedId) {
  if (!students?.length) return null;
  return students.find((s) => s.id === selectedId) ?? students[0];
}
