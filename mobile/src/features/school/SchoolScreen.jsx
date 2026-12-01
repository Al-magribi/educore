// Layar pertama: masukkan domain sekolah → cek app-info → konfirmasi
// (docs/RANCANGAN.md §3.1).
import { School } from "../../ui/icons";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useDispatch } from "react-redux";

import { saveSchool } from "../../storage/schoolStorage";
import { colors, radius, spacing } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  InlineAlert,
  SchoolLogo,
  Screen,
  TextField,
} from "../../ui";
import { ALLOW_INSECURE_SERVER, APP_VERSION } from "../../utils/appConfig";
import { normalizeDomain } from "../../utils/normalizeDomain";
import { openPlayStore } from "../../utils/playStore";
import { useLazyGetAppInfoQuery } from "./api";
import { appInfoErrorMessage, evaluateAppInfo, resolveLogoUrl } from "./appInfo";
import { schoolSelected } from "./schoolSlice";

export default function SchoolScreen() {
  const dispatch = useDispatch();
  const [checkAppInfo, { isFetching }] = useLazyGetAppInfoQuery();
  const [domain, setDomain] = useState("");
  const [error, setError] = useState(null);
  const [needsUpdate, setNeedsUpdate] = useState(false);
  // { host, baseUrl, school, features, apiVersion } setelah app-info valid
  const [candidate, setCandidate] = useState(null);
  const [saving, setSaving] = useState(false);

  const check = async () => {
    setError(null);
    setNeedsUpdate(false);
    const normalized = normalizeDomain(domain, { allowInsecure: ALLOW_INSECURE_SERVER });
    if (!normalized.ok) {
      setError(normalized.error);
      return;
    }

    const response = await checkAppInfo(normalized.baseUrl);
    if (response.error) {
      setError(appInfoErrorMessage(response.error));
      return;
    }
    const result = evaluateAppInfo(response.data, APP_VERSION);
    if (!result.ok) {
      if (result.reason === "update_required") setNeedsUpdate(true);
      else setError(result.message);
      return;
    }
    setCandidate({
      host: normalized.host,
      baseUrl: normalized.baseUrl,
      school: result.school,
      features: result.features,
      apiVersion: result.apiVersion,
    });
  };

  const confirm = async () => {
    setSaving(true);
    try {
      await saveSchool(candidate);
      // Guard rute di _layout.jsx otomatis membuka layar Login.
      dispatch(schoolSelected(candidate));
    } catch {
      setSaving(false);
      setError("Gagal menyimpan sekolah. Coba lagi.");
      setCandidate(null);
    }
  };

  if (candidate) {
    return (
      <Screen contentContainerStyle={styles.center}>
        <AppText variant="title" accessibilityRole="header" style={styles.textCenter}>
          Apakah ini sekolah Anda?
        </AppText>
        <Card style={styles.confirmCard}>
          <SchoolLogo uri={resolveLogoUrl(candidate.baseUrl, candidate.school.logo_url)} size={88} />
          <AppText variant="heading" style={styles.textCenter}>
            {candidate.school.name}
          </AppText>
          <AppText variant="body" tone="muted" style={styles.textCenter}>
            {candidate.host}
          </AppText>
        </Card>
        <View style={styles.actions}>
          <Button title="Ya, ini sekolah saya" onPress={confirm} loading={saving} block />
          <Button
            title="Bukan, ganti domain"
            variant="text"
            onPress={() => setCandidate(null)}
            disabled={saving}
            block
          />
        </View>
      </Screen>
    );
  }

  return (
    <Screen contentContainerStyle={styles.center}>
      <View style={styles.brand}>
        <View style={styles.brandIcon}>
          <School size={36} color={colors.onDark} />
        </View>
        <AppText variant="title" accessibilityRole="header" style={styles.textCenter}>
          Selamat datang di EduCore
        </AppText>
        <AppText tone="muted" style={styles.textCenter}>
          Masukkan alamat website sekolah Anda, misalnya sekolah.sch.id. Tanyakan ke sekolah
          bila belum tahu.
        </AppText>
      </View>

      <View style={styles.form}>
        <TextField
          label="Domain sekolah"
          placeholder="sekolah.sch.id"
          value={domain}
          onChangeText={(text) => {
            setDomain(text);
            if (error) setError(null);
          }}
          error={error}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="off"
          keyboardType="url"
          returnKeyType="go"
          onSubmitEditing={check}
          editable={!isFetching}
        />

        {needsUpdate ? (
          <InlineAlert
            tone="warning"
            title="Aplikasi perlu diperbarui"
            message="Perbarui aplikasi EduCore untuk melanjutkan."
          >
            <Button title="Perbarui aplikasi" variant="secondary" onPress={openPlayStore} />
          </InlineAlert>
        ) : null}

        <Button title="Lanjutkan" onPress={check} loading={isFetching} block />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: "center" },
  textCenter: { textAlign: "center" },
  brand: { alignItems: "center", gap: spacing.sm },
  brandIcon: {
    width: 72,
    height: 72,
    borderRadius: radius.lg,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  form: { gap: spacing.lg },
  confirmCard: { alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xl },
  actions: { gap: spacing.sm },
});
