// Cek ulang app-info sekolah tersimpan saat aplikasi dibuka & kembali ke depan:
// nama/logo/fitur terbaru, dan blokir bila aplikasi harus diperbarui atau
// sekolah mematikan aplikasi. Gangguan koneksi diabaikan (aplikasi tetap jalan).
import { useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";

import { saveSchool } from "../../storage/schoolStorage";
import { APP_VERSION } from "../../utils/appConfig";
import { useGetAppInfoQuery } from "./api";
import { evaluateAppInfo } from "./appInfo";
import { schoolBlocked, schoolInfoUpdated, selectSchool } from "./schoolSlice";

export function useSchoolInfoRefresh() {
  const dispatch = useDispatch();
  const school = useSelector(selectSchool);
  const hasSchool = school.status === "selected";
  const { data, refetch } = useGetAppInfoQuery(undefined, {
    skip: !hasSchool,
    refetchOnFocus: true,
  });

  const { host, baseUrl } = school;

  useEffect(() => {
    if (!data || !host) return;
    const result = evaluateAppInfo(data, APP_VERSION);
    if (result.ok) {
      dispatch(schoolInfoUpdated(result));
      saveSchool({
        host,
        baseUrl,
        school: result.school,
        features: result.features,
        apiVersion: result.apiVersion,
      }).catch(() => {});
    } else if (result.reason !== "not_educore") {
      // "not_educore" di sekolah yang dulu valid biasanya portal Wi-Fi/halaman
      // perawatan: jangan blokir, tunggu cek berikutnya.
      dispatch(schoolBlocked({ reason: result.reason, message: result.message }));
    }
  }, [data, host, baseUrl, dispatch]);

  return { refetch };
}
