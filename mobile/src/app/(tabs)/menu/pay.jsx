// Parameter: ?student_id=101&key=spp-7
import { useLocalSearchParams } from "expo-router";

import PayScreen from "../../../features/finance/PayScreen";

export default function PayRoute() {
  const { student_id: studentId, key } = useLocalSearchParams();
  return <PayScreen studentId={Number(studentId)} itemKey={String(key ?? "")} />;
}
