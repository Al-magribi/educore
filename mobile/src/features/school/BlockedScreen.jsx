// Ditampilkan menggantikan seluruh aplikasi bila cek ulang app-info menemukan
// aplikasi harus diperbarui atau sekolah mematikan aplikasi.
import { ArrowLeftRight, Download, RefreshCw } from "../../ui/icons";
import { StyleSheet, View } from "react-native";
import { useDispatch } from "react-redux";

import { spacing } from "../../theme/tokens";
import { Button, EmptyState, Screen } from "../../ui";
import { openPlayStore } from "../../utils/playStore";
import { signOut } from "../auth/session";

export default function BlockedScreen({ blocked, onRetry }) {
  const dispatch = useDispatch();
  const updateRequired = blocked.reason === "update_required";

  return (
    <Screen contentContainerStyle={styles.center}>
      <EmptyState
        icon={updateRequired ? Download : ArrowLeftRight}
        title={updateRequired ? "Aplikasi perlu diperbarui" : "Aplikasi belum tersedia"}
        message={blocked.message}
      />
      <View style={styles.actions}>
        {updateRequired ? (
          <Button title="Perbarui aplikasi" icon={Download} onPress={openPlayStore} block />
        ) : (
          <Button
            title="Ganti sekolah"
            icon={ArrowLeftRight}
            onPress={() => dispatch(signOut({ forgetSchool: true }))}
            block
          />
        )}
        <Button title="Periksa lagi" variant="text" icon={RefreshCw} onPress={onRetry} block />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: "center" },
  actions: { gap: spacing.sm },
});
