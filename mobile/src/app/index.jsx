// Titik masuk. Nanti: arahkan ke /school, /login, atau /home sesuai domain & token tersimpan.
import { Redirect } from "expo-router";

export default function Index() {
  return <Redirect href="/school" />;
}
