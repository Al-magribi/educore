// Logo sekolah yang sedang terhubung (dari app-info). Ikon sekolah bila
// sekolah belum mengatur logo atau gambarnya gagal dimuat.
import { useSelector } from "react-redux";

import { SchoolLogo } from "../../ui";
import { resolveLogoUrl } from "./appInfo";
import { selectSchool } from "./schoolSlice";

export default function CurrentSchoolLogo({ size = 48, style }) {
  const { baseUrl, school } = useSelector(selectSchool);
  return <SchoolLogo uri={resolveLogoUrl(baseUrl, school?.logo_url)} size={size} style={style} />;
}
