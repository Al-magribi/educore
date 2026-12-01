// Izin notifikasi (mobile/CLAUDE.md §5):
// - mode "prompt" (Beranda): penjelasan singkat sebelum dialog izin sistem,
//   tampil hanya bila izin belum pernah ditanyakan dan belum ditutup.
// - mode "status" (Akun): status izin + tombol aktifkan / buka pengaturan.
import { StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";

import { usePushPermission } from "../../push/usePushPermission";
import { colors, radius, spacing } from "../../theme/tokens";
import { AppText, Button, Card } from "../../ui";
import { Bell, BellOff } from "../../ui/icons";
import { selectUser } from "../auth/sessionSlice";

const explanation = (role) =>
  role === "student"
    ? "Dapatkan kabar saat kamu tercatat masuk dan pulang sekolah."
    : "Dapatkan kabar saat anak tiba dan pulang sekolah.";

function IconCircle({ Icon, active }) {
  return (
    <View
      style={[styles.iconCircle, { backgroundColor: active ? colors.ice : colors.bg }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Icon size={22} color={active ? colors.navy : colors.muted} />
    </View>
  );
}

export default function PushPermissionCard({ mode = "status" }) {
  const user = useSelector(selectUser);
  const { supported, status, promptDismissed, requesting, request, dismissPrompt, openSettings } =
    usePushPermission();

  if (!supported || status === "unknown") return null;

  if (mode === "prompt") {
    if (status !== "undetermined" || promptDismissed) return null;
    return (
      <Card style={styles.card}>
        <View style={styles.row}>
          <IconCircle Icon={Bell} active />
          <View style={styles.text}>
            <AppText variant="label">Aktifkan notifikasi</AppText>
            <AppText variant="body" tone="muted">
              {explanation(user?.role)}
            </AppText>
          </View>
        </View>
        <View style={styles.actions}>
          <Button title="Nanti saja" variant="text" onPress={dismissPrompt} />
          <Button title="Aktifkan" icon={Bell} onPress={request} loading={requesting} />
        </View>
      </Card>
    );
  }

  const granted = status === "granted";
  return (
    <Card style={styles.card}>
      <AppText variant="heading">Notifikasi</AppText>
      <View style={styles.row}>
        <IconCircle Icon={granted ? Bell : BellOff} active={granted} />
        <View style={styles.text}>
          <AppText variant="label">{granted ? "Aktif" : "Belum aktif"}</AppText>
          <AppText variant="body" tone="muted">
            {granted
              ? "Anda akan menerima kabar absensi datang dan pulang."
              : status === "denied"
                ? "Izin notifikasi ditolak. Aktifkan lewat pengaturan HP."
                : explanation(user?.role)}
          </AppText>
        </View>
      </View>
      {granted ? null : status === "denied" ? (
        <Button title="Buka pengaturan" variant="secondary" onPress={openSettings} block />
      ) : (
        <Button title="Aktifkan notifikasi" icon={Bell} onPress={request} loading={requesting} block />
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  row: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  text: { flex: 1, gap: 2 },
  iconCircle: {
    width: 48,
    height: 48,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm, flexWrap: "wrap" },
});
