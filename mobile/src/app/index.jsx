// Titik masuk: arahkan ke layar sesuai sekolah & sesi tersimpan (RANCANGAN.md §3.1).
// Token divalidasi ke /api/auth/load-user saat area tab dibuka (useSessionUser).
import { Redirect } from "expo-router";
import { useSelector } from "react-redux";

import { selectSession } from "../features/auth/sessionSlice";
import { selectSchool } from "../features/school/schoolSlice";

export default function Index() {
  const school = useSelector(selectSchool);
  const session = useSelector(selectSession);

  if (school.status !== "selected") return <Redirect href="/school" />;
  if (session.status !== "signedIn") return <Redirect href="/login" />;
  return <Redirect href="/home" />;
}
