import { Linking } from "react-native";

import { APP_DOWNLOAD_URL } from "./appConfig";

/** Unduh APK terbaru lewat browser. */
export const openAppUpdate = () => Linking.openURL(APP_DOWNLOAD_URL).catch(() => {});
