// Ubah Data Siswa: form per bagian (sama dengan form website). Hanya field
// yang berubah yang dikirim; server menggabungkannya dengan data lama.
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";

import { getErrorMessage } from "../../api/errors";
import { colors, radius, spacing, touchTarget } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  ErrorState,
  InlineAlert,
  Screen,
  SegmentedSwitch,
  Skeleton,
  TextField,
  displayName,
} from "../../ui";
import { Plus, Trash2 } from "../../ui/icons";
import { useGetStudentProfileQuery, useUpdateStudentProfileMutation } from "./api";
import {
  PROFILE_SECTIONS,
  changedFields,
  formToProfile,
  parseDisplayDate,
  profileToForm,
  toDisplayDate,
} from "./profileFields";

const GENDER_OPTIONS = [
  { key: "L", label: "Laki-laki" },
  { key: "P", label: "Perempuan" },
];

const KEYBOARD = { number: "decimal-pad", nik: "number-pad", phone: "phone-pad" };

function Field({ field, value, error, onChange }) {
  if (field.kind === "gender") {
    return (
      <View style={styles.field}>
        <AppText variant="label">{field.label}</AppText>
        <SegmentedSwitch options={GENDER_OPTIONS} value={value} onChange={onChange} />
        {error ? (
          <AppText variant="caption" tone="danger">
            {error}
          </AppText>
        ) : null}
      </View>
    );
  }
  return (
    <TextField
      label={field.label}
      value={value}
      onChangeText={onChange}
      error={error}
      keyboardType={KEYBOARD[field.kind] ?? "default"}
      placeholder={field.kind === "date" ? "HH-BB-TTTT, mis. 03-05-2012" : undefined}
      multiline={field.kind === "multiline"}
      maxLength={field.kind === "nik" ? 16 : field.kind === "multiline" ? 500 : 120}
      autoCapitalize={field.kind ? "none" : "words"}
    />
  );
}

const siblingsToForm = (siblings) =>
  (siblings ?? []).map((item) => ({
    name: item.name ?? "",
    gender: item.gender ?? null,
    birth: toDisplayDate(item.birth_date),
  }));

/** Saudara di form → nilai server + error per baris. */
function formToSiblings(rows) {
  const errors = {};
  const values = rows.map((row, index) => {
    const birth = parseDisplayDate(row.birth);
    if (!row.name.trim()) errors[index] = "Nama saudara wajib diisi.";
    else if (birth === undefined) errors[index] = "Tulis tanggal seperti 03-05-2012.";
    return { name: row.name.trim(), gender: row.gender, birth_date: birth ?? null };
  });
  return { values, errors };
}

function EditForm({ studentId, data }) {
  const [form, setForm] = useState(() => profileToForm(data.profile));
  const [siblings, setSiblings] = useState(() => siblingsToForm(data.siblings));
  const [errors, setErrors] = useState({});
  const [siblingErrors, setSiblingErrors] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [save, { isLoading }] = useUpdateStudentProfileMutation();

  const setField = (key) => (value) => setForm((prev) => ({ ...prev, [key]: value }));
  const setSibling = (index, patch) =>
    setSiblings((prev) => prev.map((row, i) => (i === index ? { ...row, ...patch } : row)));

  const submit = async () => {
    setSubmitError(null);
    const profile = formToProfile(form);
    const sib = formToSiblings(siblings);
    setErrors(profile.errors);
    setSiblingErrors(sib.errors);
    if (Object.keys(profile.errors).length || Object.keys(sib.errors).length) {
      setSubmitError("Periksa kembali isian yang ditandai.");
      return;
    }

    const changes = changedFields(data.profile, profile.values);
    const siblingsChanged =
      JSON.stringify(sib.values) !==
      JSON.stringify(
        data.siblings.map((s) => ({ name: s.name, gender: s.gender, birth_date: s.birth_date })),
      );
    if (Object.keys(changes).length === 0 && !siblingsChanged) {
      router.back();
      return;
    }

    try {
      await save({
        studentId,
        profile: Object.keys(changes).length ? changes : undefined,
        siblings: siblingsChanged ? sib.values : undefined,
      }).unwrap();
      Alert.alert("Tersimpan", `Data ${displayName(data.student.full_name)} berhasil diperbarui.`);
      router.back();
    } catch (err) {
      setSubmitError(getErrorMessage(err));
    }
  };

  return (
    <>
      <AppText variant="body" tone="muted">
        {displayName(data.student.full_name)}
      </AppText>

      {PROFILE_SECTIONS.map((section) => (
        <Card key={section.key} style={styles.card}>
          <AppText variant="label" tone="heading">
            {section.title}
          </AppText>
          {section.fields.map((field) => (
            <Field
              key={field.key}
              field={field}
              value={form[field.key]}
              error={errors[field.key]}
              onChange={setField(field.key)}
            />
          ))}
        </Card>
      ))}

      <Card style={styles.card}>
        <AppText variant="label" tone="heading">
          Saudara kandung
        </AppText>
        {siblings.map((row, index) => (
          <View key={index} style={styles.sibling}>
            <View style={styles.siblingHead}>
              <AppText variant="label" style={styles.flex}>
                Saudara {index + 1}
              </AppText>
              <Pressable
                onPress={() => setSiblings((prev) => prev.filter((_, i) => i !== index))}
                accessibilityRole="button"
                accessibilityLabel={`Hapus saudara ${index + 1}`}
                style={styles.iconButton}
              >
                <Trash2 size={20} color={colors.danger} />
              </Pressable>
            </View>
            <TextField
              label="Nama"
              value={row.name}
              onChangeText={(name) => setSibling(index, { name })}
              autoCapitalize="words"
              maxLength={120}
            />
            <SegmentedSwitch
              options={GENDER_OPTIONS}
              value={row.gender}
              onChange={(gender) => setSibling(index, { gender })}
            />
            <TextField
              label="Tanggal lahir"
              value={row.birth}
              onChangeText={(birth) => setSibling(index, { birth })}
              keyboardType="number-pad"
              placeholder="HH-BB-TTTT"
              error={siblingErrors[index]}
            />
          </View>
        ))}
        <Button
          title="Tambah saudara"
          variant="secondary"
          icon={Plus}
          onPress={() => setSiblings((prev) => [...prev, { name: "", gender: null, birth: "" }])}
          block
        />
      </Card>

      {submitError ? <InlineAlert tone="danger" message={submitError} /> : null}
      <Button title="Simpan perubahan" onPress={submit} loading={isLoading} block />
    </>
  );
}

/**
 * @param {object} props
 * @param {number} props.studentId
 */
export default function ProfileEditScreen({ studentId }) {
  const { currentData: data, error, isFetching, refetch } = useGetStudentProfileQuery(
    { studentId },
    { skip: !studentId },
  );

  return (
    <Screen edges={["left", "right"]}>
      {data ? (
        <EditForm key={studentId} studentId={studentId} data={data} />
      ) : error ? (
        <ErrorState error={error} onRetry={refetch} retrying={isFetching} />
      ) : (
        <Skeleton lines={8} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  field: { gap: spacing.xs },
  sibling: {
    gap: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  siblingHead: { flexDirection: "row", alignItems: "center" },
  flex: { flex: 1 },
  iconButton: {
    width: touchTarget,
    height: touchTarget,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.md,
  },
});
