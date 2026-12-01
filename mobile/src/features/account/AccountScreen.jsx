// Akun: profil, anak terhubung, status notifikasi, sekolah, Keluar & Ganti
// sekolah (dengan konfirmasi).
import { ArrowLeftRight, LogOut } from "../../ui/icons";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useDispatch, useSelector } from "react-redux";

import { colors, radius, spacing } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  SchoolLogo,
  Screen,
  ScreenHeader,
  SkeletonBlock,
  displayName,
} from "../../ui";
import { APP_VERSION } from "../../utils/appConfig";
import { useChildren } from "../attendance/useChildren";
import { useLoadUserQuery } from "../auth/api";
import { roleLabel } from "../auth/roles";
import { signOut } from "../auth/session";
import { selectUser } from "../auth/sessionSlice";
import PushPermissionCard from "../notifications/PushPermissionCard";
import { resolveLogoUrl } from "../school/appInfo";
import { selectSchool } from "../school/schoolSlice";

const initials = (name) =>
  String(name ?? "")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join("") || "?";

function InfoLine({ label, value }) {
  if (!value) return null;
  return (
    <View style={styles.infoLine}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="body">{value}</AppText>
    </View>
  );
}

export default function AccountScreen() {
  const dispatch = useDispatch();
  const sessionUser = useSelector(selectUser);
  const { data: loadedUser, isLoading, refetch, isFetching } = useLoadUserQuery();
  const { school, host, baseUrl } = useSelector(selectSchool);
  const { isParent, students, home } = useChildren();
  const [leaving, setLeaving] = useState(false);

  const user = loadedUser ?? sessionUser;
  const schoolName = school?.name ?? host;

  const leave = (forgetSchool) => {
    setLeaving(true);
    dispatch(signOut({ forgetSchool }));
  };

  const confirmSignOut = () =>
    Alert.alert("Keluar dari akun?", `Anda akan keluar dari akun di ${schoolName}.`, [
      { text: "Batal", style: "cancel" },
      { text: "Keluar", style: "destructive", onPress: () => leave(false) },
    ]);

  const confirmChangeSchool = () =>
    Alert.alert(
      "Ganti sekolah?",
      `Anda akan keluar dari ${schoolName} dan memasukkan domain sekolah lain.`,
      [
        { text: "Batal", style: "cancel" },
        { text: "Ganti sekolah", style: "destructive", onPress: () => leave(true) },
      ],
    );

  return (
    <Screen
      onRefresh={() => {
        refetch();
        home.refetch();
      }}
      refreshing={isFetching && !isLoading}
    >
      <ScreenHeader title="Akun" />

      <Card style={styles.profile}>
        <View style={styles.avatar} accessibilityElementsHidden>
          <AppText variant="heading" tone="onDark">
            {initials(user?.full_name)}
          </AppText>
        </View>
        <View style={styles.flex}>
          {user ? (
            <>
              <AppText variant="heading" numberOfLines={2}>
                {displayName(user.full_name)}
              </AppText>
              <AppText variant="body" tone="muted">
                {roleLabel(user.role)}
                {user.username ? ` · ${user.username}` : ""}
              </AppText>
            </>
          ) : (
            <View style={styles.skeleton}>
              <SkeletonBlock width="70%" height={18} />
              <SkeletonBlock width="40%" />
            </View>
          )}
        </View>
      </Card>

      {user?.role === "student" ? (
        <Card style={styles.section}>
          <AppText variant="heading">Data siswa</AppText>
          <InfoLine label="NIS" value={user.nis} />
          <InfoLine label="Kelas" value={user.class_name} />
          <InfoLine label="Satuan" value={user.homebase_name} />
        </Card>
      ) : null}

      {isParent ? (
        <Card style={styles.section}>
          <AppText variant="heading">Anak terhubung</AppText>
          {students.length === 0 ? (
            <AppText tone="muted">Belum ada anak yang terdaftar di tahun ajaran ini. Hubungi sekolah bila ini keliru.</AppText>
          ) : (
            students.map((s) => (
              <InfoLine
                key={s.id}
                label={[s.nis && `NIS ${s.nis}`, s.class_name].filter(Boolean).join(" · ")}
                value={displayName(s.full_name)}
              />
            ))
          )}
        </Card>
      ) : null}

      <PushPermissionCard mode="status" />

      <Card style={styles.section}>
        <AppText variant="heading">Sekolah</AppText>
        <View style={styles.schoolRow}>
          <SchoolLogo uri={resolveLogoUrl(baseUrl, school?.logo_url)} size={48} />
          <View style={styles.flex}>
            <AppText variant="label" numberOfLines={2} style={styles.schoolName}>
              {schoolName}
            </AppText>
            <AppText variant="caption" tone="muted" numberOfLines={1}>
              {host}
            </AppText>
          </View>
        </View>
        <Button
          title="Ganti sekolah"
          variant="secondary"
          icon={ArrowLeftRight}
          onPress={confirmChangeSchool}
          disabled={leaving}
          block
        />
      </Card>

      <View style={styles.footer}>
        <Button
          title="Keluar"
          variant="danger"
          icon={LogOut}
          onPress={confirmSignOut}
          loading={leaving}
          block
        />
        <AppText variant="caption" tone="muted" style={styles.version}>
          EduCore versi {APP_VERSION}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, gap: 2 },
  profile: { flexDirection: "row", alignItems: "center", gap: spacing.lg },
  avatar: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    backgroundColor: colors.navy,
    alignItems: "center",
    justifyContent: "center",
  },
  skeleton: { gap: spacing.sm },
  section: { gap: spacing.md },
  infoLine: { gap: 2 },
  schoolRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  schoolName: { fontSize: 15, color: colors.text },
  footer: { gap: spacing.md },
  version: { textAlign: "center" },
});
