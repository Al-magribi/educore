// Parameter: ?student_id=101
import { useLocalSearchParams } from "expo-router";

import ProfileEditScreen from "../../../features/profile/ProfileEditScreen";

export default function ProfileEditRoute() {
  const { student_id: studentId } = useLocalSearchParams();
  return <ProfileEditScreen studentId={Number(studentId)} />;
}
