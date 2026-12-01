// Login siswa & orang tua (docs/RANCANGAN.md §3.2).
import { useRef, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useDispatch, useSelector } from "react-redux";

import { getErrorMessage } from "../../api/errors";
import { spacing } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  InlineAlert,
  SchoolLogo,
  Screen,
  TextField,
} from "../../ui";
import { resolveLogoUrl } from "../school/appInfo";
import { selectSchool } from "../school/schoolSlice";
import { signIn, signOut } from "./session";
import { noticeDismissed, selectSession } from "./sessionSlice";

export default function LoginScreen() {
  const dispatch = useDispatch();
  const { school, baseUrl, host } = useSelector(selectSchool);
  const { notice } = useSelector(selectSession);
  const passwordRef = useRef(null);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  const schoolName = school?.name ?? host;

  const submit = async () => {
    const errors = {};
    if (!username.trim()) errors.username = "Username wajib diisi.";
    if (!password) errors.password = "Kata sandi wajib diisi.";
    setFieldErrors(errors);
    setError(null);
    if (Object.keys(errors).length) return;

    if (notice) dispatch(noticeDismissed());
    setLoading(true);
    try {
      await dispatch(signIn({ username: username.trim(), password }));
      // Berhasil: guard rute membuka Beranda; layar ini dilepas.
    } catch (e) {
      setError(e instanceof Error ? e.message : getErrorMessage(e));
      setLoading(false);
    }
  };

  const changeSchool = () => {
    Alert.alert(
      "Ganti sekolah?",
      `Anda akan meninggalkan ${schoolName} dan memasukkan domain sekolah lain.`,
      [
        { text: "Batal", style: "cancel" },
        { text: "Ganti sekolah", onPress: () => dispatch(signOut({ forgetSchool: true })) },
      ],
    );
  };

  return (
    <Screen contentContainerStyle={styles.center}>
      <Card style={styles.schoolCard}>
        <SchoolLogo uri={resolveLogoUrl(baseUrl, school?.logo_url)} size={56} />
        <View style={styles.schoolText}>
          <AppText variant="heading" numberOfLines={2}>
            {schoolName}
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={1}>
            {host}
          </AppText>
        </View>
      </Card>

      <View style={styles.form}>
        <View style={styles.titleBlock}>
          <AppText variant="title" accessibilityRole="header">
            Masuk
          </AppText>
          <AppText tone="muted">Pakai akun siswa atau orang tua yang sama dengan website sekolah.</AppText>
        </View>

        {notice ? <InlineAlert tone="info" message={notice} /> : null}
        {error ? <InlineAlert tone="danger" message={error} /> : null}

        <TextField
          label="Username"
          value={username}
          onChangeText={setUsername}
          error={fieldErrors.username}
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="username"
          textContentType="username"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          submitBehavior="submit"
          editable={!loading}
        />
        <TextField
          ref={passwordRef}
          label="Kata sandi"
          value={password}
          onChangeText={setPassword}
          error={fieldErrors.password}
          secure
          autoCapitalize="none"
          autoCorrect={false}
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={submit}
          editable={!loading}
        />

        <Button title="Masuk" onPress={submit} loading={loading} block />
        <Button title="Ganti sekolah" variant="text" onPress={changeSchool} disabled={loading} block />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: { justifyContent: "center" },
  schoolCard: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  schoolText: { flex: 1, gap: 2 },
  form: { gap: spacing.lg },
  titleBlock: { gap: spacing.xs },
});
