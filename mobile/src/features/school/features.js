// Fitur per role dari appInfo.mobile.features (docs/RANCANGAN.md §4.6).
//
// Kunci tanpa awalan berlaku untuk orang tua (bentuk lama, sebelum menu siswa
// ada). Untuk siswa, server mengumumkan kunci yang sama dengan awalan
// "student:" (mis. "student:finance_savings"). Server yang lebih lama dari
// aplikasi tidak mengumumkannya, sehingga siswa tidak membuka endpoint yang
// masih membalas 403 untuknya.
import { useCallback } from "react";
import { useSelector } from "react-redux";

import { selectUserRole } from "../auth/sessionSlice";

export const STUDENT_PREFIX = "student:";

/** Kunci fitur yang harus diumumkan server untuk role ini. */
export function featureKey(role, feature) {
  return role === "student" ? `${STUDENT_PREFIX}${feature}` : feature;
}

/**
 * @param {string[]} features  appInfo.mobile.features
 * @param {string|null} role
 * @param {string|null} feature  null = fitur inti (selalu ada)
 */
export function hasFeature(features, role, feature) {
  if (!feature) return true;
  if (!role) return false;
  return (features ?? []).includes(featureKey(role, feature));
}

/** `has(feature)` untuk user yang sedang login di sekolah ini. */
export function useHasFeature() {
  const role = useSelector(selectUserRole);
  const features = useSelector((state) => state.school.features);
  return useCallback((feature) => hasFeature(features, role, feature), [features, role]);
}
