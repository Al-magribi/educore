// Mata Pelajaran (siswa): daftar mapel kelas, setara menu LMS → Mata Pelajaran
// di website. Ketuk mapel untuk membuka bab dan materinya.
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, spacing, touchTarget } from "../../theme/tokens";
import {
  AppText,
  Card,
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  Skeleton,
} from "../../ui";
import { BookOpenText, ChevronRight } from "../../ui/icons";
import { useGetSubjectsQuery } from "./api";
import { subjectContentLabel } from "./lmsFormat";

function SubjectRow({ subject }) {
  const detail = [subject.teacher_name, subjectContentLabel(subject)].filter(Boolean).join(" · ");
  return (
    <Pressable
      onPress={() =>
        router.push({ pathname: "/menu/subject", params: { id: subject.id, name: subject.name } })
      }
      accessibilityRole="button"
      accessibilityLabel={subject.name}
      accessibilityHint={`Buka materi ${subject.name}`}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <View style={styles.iconBox}>
        <BookOpenText size={22} color={colors.navy} />
      </View>
      <View style={styles.text}>
        <AppText variant="label" style={styles.title}>
          {subject.name}
        </AppText>
        <AppText variant="caption" tone="muted">
          {detail}
        </AppText>
      </View>
      <ChevronRight size={20} color={colors.muted} />
    </Pressable>
  );
}

export default function SubjectsScreen() {
  const { data, error, isLoading, isFetching, refetch } = useGetSubjectsQuery();

  let body;
  if (isLoading) {
    body = <Skeleton lines={6} />;
  } else if (error && !data) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (data?.notice) {
    body = <InlineAlert tone="info" message={data.notice} />;
  } else if (!data?.subjects?.length) {
    body = (
      <EmptyState
        title="Belum ada mata pelajaran"
        message="Mata pelajaran kelasmu akan muncul setelah sekolah mengaturnya."
      />
    );
  } else {
    body = (
      <Card padded={false}>
        {data.subjects.map((subject, index) => (
          <View key={subject.id}>
            {index > 0 ? <View style={styles.divider} /> : null}
            <SubjectRow subject={subject} />
          </View>
        ))}
      </Card>
    );
  }

  return (
    <Screen edges={["left", "right"]} onRefresh={refetch} refreshing={isFetching && Boolean(data)}>
      {data?.class_name ? (
        <AppText variant="body" tone="muted">
          Kelas {data.class_name}
          {data.periode_name ? ` · ${data.periode_name}` : ""}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: touchTarget + spacing.lg,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  pressed: { backgroundColor: colors.bg },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: radius.sm,
    backgroundColor: colors.ice,
    alignItems: "center",
    justifyContent: "center",
  },
  text: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15 },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.border,
    marginLeft: spacing.lg + 44 + spacing.md,
  },
});
