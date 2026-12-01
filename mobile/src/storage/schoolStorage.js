// Sekolah yang dipilih (domain + info dari /api/mobile/app-info) disimpan di
// AsyncStorage. Data ini tidak rahasia. Token TIDAK boleh ditaruh di sini.
import AsyncStorage from "@react-native-async-storage/async-storage";

const KEY = "educore.school";
const SCHEMA_VERSION = 1;

/**
 * @typedef {object} SavedSchool
 * @property {string} host       mis. "smaalbayan.sch.id"
 * @property {string} baseUrl    mis. "https://smaalbayan.sch.id"
 * @property {{ name: string, logo_url?: string|null }} school
 * @property {string[]} features appInfo.mobile.features
 * @property {number} apiVersion appInfo.api_version
 */

/** @returns {Promise<SavedSchool|null>} */
export async function loadSchool() {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.v !== SCHEMA_VERSION || !parsed.baseUrl || !parsed.host) {
      return null;
    }
    const { v: _v, ...school } = parsed;
    return school;
  } catch {
    return null;
  }
}

/** @param {SavedSchool} school */
export async function saveSchool(school) {
  const { host, baseUrl, school: info, features, apiVersion } = school;
  await AsyncStorage.setItem(
    KEY,
    JSON.stringify({
      v: SCHEMA_VERSION,
      host,
      baseUrl,
      school: info,
      features: features ?? [],
      apiVersion: apiVersion ?? 1,
    }),
  );
}

export async function clearSchool() {
  await AsyncStorage.removeItem(KEY);
}
