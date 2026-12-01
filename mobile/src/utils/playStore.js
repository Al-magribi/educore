import { Linking } from "react-native";

import { PLAY_STORE_PACKAGE } from "./appConfig";

/** Buka halaman aplikasi di Play Store (app Play Store, atau browser bila tidak ada). */
export async function openPlayStore() {
  try {
    await Linking.openURL(`market://details?id=${PLAY_STORE_PACKAGE}`);
  } catch {
    await Linking.openURL(`https://play.google.com/store/apps/details?id=${PLAY_STORE_PACKAGE}`);
  }
}
