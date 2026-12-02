import { useEffect, useState } from "react";

import { jakartaMinutes } from "./lmsFormat";

/** Menit sekarang (WIB), diperbarui tiap menit untuk penanda jadwal. */
export function useNowMinutes() {
  const [minutes, setMinutes] = useState(() => jakartaMinutes());
  useEffect(() => {
    const timer = setInterval(() => setMinutes(jakartaMinutes()), 60 * 1000);
    return () => clearInterval(timer);
  }, []);
  return minutes;
}
