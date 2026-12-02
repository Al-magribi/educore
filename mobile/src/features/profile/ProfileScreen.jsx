// Data Siswa (orang tua): profil, data ayah/ibu, saudara, dan kelengkapan data,
// setara menu "Database" orang tua di website. Tombol Ubah membuka form.
import { router } from "expo-router";
import { StyleSheet, View } from "react-native";

import { colors, spacing } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  ChildSwitcher,
  displayName,
  EmptyState,
  ErrorState,
  ProgressBar,
  Screen,
  Skeleton,
  StatusBadge,
} from "../../ui";
import { PencilLine } from "../../ui/icons";
import { useChildren } from "../attendance/useChildren";
import { useGetStudentProfileQuery } from "./api";
import { GENDER_LABEL, PROFILE_SECTIONS, displayValue, toDisplayDate } from "./profileFields";

function Row({ label, value }) {
  return (
    <View style={styles.row}>
      <AppText variant="caption" tone="muted">
        {label}
      </AppText>
      <AppText variant="body" style={styles.value}>
        {value}
      </AppText>
    </View>
  );
}

export default function ProfileScreen() {
  const { home, isParent, students, selected, select } = useChildren();
  const waitingForChild = home.isLoading || (isParent && !selected);
  const { currentData: data, error, isFetching, refetch } = useGetStudentProfileQuery(
    { studentId: selected?.id },
    { skip: waitingForChild || !selected },
  );
  const loading = waitingForChild || (isFetching && !data);

  let body;
  if (loading) {
    body = <Skeleton lines={6} />;
  } else if (home.error && !home.data) {
    body = <ErrorState error={home.error} onRetry={home.refetch} retrying={home.isFetching} />;
  } else if (isParent && students.length === 0) {
    body = (
      <EmptyState
        title="Belum ada anak di tahun ajaran ini"
        message="Anak yang terhubung ke akun ini belum terdaftar di kelas pada tahun ajaran aktif. Hubungi sekolah bila ini keliru."
      />
    );
  } else if (error) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (data) {
    const { completion, school, profile, siblings } = data;
    body = (
      <>
        <Card style={styles.card}>
          <View style={styles.headRow}>
            <AppText variant="label" tone="heading" style={styles.flex}>
              Kelengkapan data
            </AppText>
            <StatusBadge
              label={completion.complete ? "Lengkap" : "Belum lengkap"}
              tone={completion.complete ? "success" : "warning"}
            />
          </View>
          <ProgressBar percent={completion.percent} label="Kelengkapan data" />
          <AppText variant="caption" tone="muted">
            {completion.percent}% terisi.{" "}
            {completion.complete
              ? "Terima kasih, data anak sudah lengkap."
              : "Lengkapi data agar administrasi sekolah tidak terhambat."}
          </AppText>
          <Button
            title="Ubah data"
            icon={PencilLine}
            onPress={() =>
              router.push({ pathname: "/menu/profile-edit", params: { student_id: selected.id } })
            }
            block
          />
        </Card>

        <Card style={styles.card}>
          <AppText variant="label" tone="heading">
            Sekolah
          </AppText>
          <Row label="Satuan pendidikan" value={school.education_unit || "–"} />
          <Row
            label="Kelas"
            value={[school.class_name, school.grade_name].filter(Boolean).join(" · ") || "–"}
          />
          <Row label="Tahun ajaran" value={school.academic_year || "–"} />
        </Card>

        {PROFILE_SECTIONS.map((section) => (
          <Card key={section.key} style={styles.card}>
            <AppText variant="label" tone="heading">
              {section.title}
            </AppText>
            {section.fields.map((field) => (
              <Row
                key={field.key}
                label={field.label}
                value={displayValue(field, profile[field.key])}
              />
            ))}
          </Card>
        ))}

        <Card style={styles.card}>
          <AppText variant="label" tone="heading">
            Saudara kandung
          </AppText>
          {siblings.length === 0 ? (
            <AppText variant="body" tone="muted">
              Belum ada data saudara.
            </AppText>
          ) : (
            siblings.map((sibling, index) => (
              <Row
                key={`${sibling.name}-${index}`}
                label={[GENDER_LABEL[sibling.gender], toDisplayDate(sibling.birth_date)]
                  .filter(Boolean)
                  .join(" · ")}
                value={sibling.name}
              />
            ))
          )}
        </Card>
      </>
    );
  }

  return (
    <Screen
      edges={["left", "right"]}
      onRefresh={() => {
        home.refetch();
        if (!waitingForChild && selected) refetch();
      }}
      refreshing={isFetching && Boolean(data)}
    >
      <ChildSwitcher students={students} selectedId={selected?.id} onSelect={select} />
      {selected && students.length === 1 ? (
        <AppText variant="body" tone="muted">
          {displayName(selected.full_name)}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  headRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  flex: { flex: 1 },
  row: { gap: 2 },
  value: { color: colors.text },
});
