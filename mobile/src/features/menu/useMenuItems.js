import { useMemo } from "react";
import { useSelector } from "react-redux";

import { selectUserRole } from "../auth/sessionSlice";
import { visibleMenuItems } from "./menuItems";

/** Menu yang boleh dibuka user ini di sekolah ini. */
export function useMenuItems() {
  const role = useSelector(selectUserRole);
  const features = useSelector((state) => state.school.features);
  return useMemo(() => visibleMenuItems({ role, features }), [role, features]);
}
