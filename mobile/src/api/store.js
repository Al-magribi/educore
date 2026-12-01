import NetInfo from "@react-native-community/netinfo";
import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from "@reduxjs/toolkit/query";
import { AppState } from "react-native";

import childReducer from "../features/attendance/childSlice";
import sessionReducer from "../features/auth/sessionSlice";
import schoolReducer from "../features/school/schoolSlice";
import { api } from "./api";

export const makeStore = () =>
  configureStore({
    reducer: {
      [api.reducerPath]: api.reducer,
      session: sessionReducer,
      school: schoolReducer,
      child: childReducer,
    },
    middleware: (getDefaultMiddleware) => getDefaultMiddleware().concat(api.middleware),
  });

export const store = makeStore();

/**
 * Pengganti listener browser bawaan RTK Query untuk React Native:
 * foreground/background dari AppState, online/offline dari NetInfo.
 * @returns {() => void} unsubscribe
 */
export function setupAppListeners(dispatch = store.dispatch) {
  return setupListeners(dispatch, (d, { onFocus, onFocusLost, onOnline, onOffline }) => {
    let appState = AppState.currentState;
    const appStateSub = AppState.addEventListener("change", (next) => {
      if (appState.match(/inactive|background/) && next === "active") d(onFocus());
      if (next.match(/inactive|background/)) d(onFocusLost());
      appState = next;
    });

    let wasOnline = true;
    const unsubscribeNet = NetInfo.addEventListener(({ isConnected }) => {
      if (isConnected === null) return;
      if (isConnected && !wasOnline) d(onOnline());
      if (!isConnected && wasOnline) d(onOffline());
      wasOnline = isConnected;
    });

    return () => {
      appStateSub.remove();
      unsubscribeNet();
    };
  });
}
