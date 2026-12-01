// Poin Siswa (orang tua): ringkasan, riwayat catatan, dan aturan poin sekolah,
// setara menu "Poin Siswa" di website.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, spacing, touchTarget } from "../../theme/tokens";
import {
  AppText,
  Card,
  ChildSwitcher,
  EmptyState,
  ErrorState,
  Screen,
  Skeleton,
} from "../../ui";
import { useChildren } from "../attendance/useChildren";
import PointEntryRow from "./PointEntryRow";
import { useGetStudentPointsQuery } from "./api";
import { formatBalance } from "./pointFormat";

const VIEWS = [
  { key: "history", label: "Riwayat" },
  { key: "rules", label: "Aturan poin" },
];

function ViewSwitch({ value, onChange }) {
  return (
    <View style={styles.switch} accessibilityRole="tablist">
      {VIEWS.map((view) => {
        const active = view.key === value;
        return (
          <Pressable
            key={view.key}
            onPress={() => onChange(view.key)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={[styles.switchItem, active && styles.switchItemActive]}
          >
            <AppText variant="label" style={{ color: active ? colors.onDark : colors.navy }}>
              {view.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

function SummaryCard({ data }) {
  const { summary } = data;
  return (
    <Card style={styles.summary}>
      <View style={styles.summaryRow}>
        <View style={styles.summaryItem}>
          <AppText variant="caption" tone="muted">
            Prestasi
          </AppText>
          <AppText variant="heading" style={{ color: colors.successText }}>
            +{summary.reward_total}
          </AppText>
          <AppText variant="caption" tone="muted">
            {summary.reward_count} catatan
          </AppText>
        </View>
        <View style={styles.summaryItem}>
          <AppText variant="caption" tone="muted">
            Pelanggaran
          </AppText>
          <AppText variant="heading" style={{ color: colors.dangerText }}>
            −{summary.punishment_total}
          </AppText>
          <AppText variant="caption" tone="muted">
            {summary.punishment_count} catatan
          </AppText>
        </View>
        {data.show_balance && summary.balance !== null ? (
          <View style={styles.summaryItem}>
            <AppText variant="caption" tone="muted">
              Poin bersih
            </AppText>
            <AppText variant="heading">{formatBalance(summary.balance)}</AppText>
          </View>
        ) : null}
      </View>
      {data.periode_name ? (
        <AppText variant="caption" tone="muted">
          Periode {data.periode_name}
        </AppText>
      ) : null}
    </Card>
  );
}

function RuleGroups({ title, groups, sign, color }) {
  if (groups.length === 0) return null;
  return (
    <View style={styles.ruleBlock}>
      <AppText variant="heading">{title}</AppText>
      {groups.map((group) => (
        <Card key={group.category} style={styles.ruleCard}>
          <AppText variant="label" tone="heading">
            {group.category}
          </AppText>
          {group.rules.map((rule, index) => (
            <View key={`${group.category}:${index}`} style={styles.ruleRow}>
              <View style={styles.ruleText}>
                <AppText variant="body">{rule.name}</AppText>
                {rule.description ? (
                  <AppText variant="caption" tone="muted">
                    {rule.description}
                  </AppText>
                ) : null}
              </View>
              <AppText variant="label" style={{ color }}>
                {sign}
                {rule.value}
              </AppText>
            </View>
          ))}
        </Card>
      ))}
    </View>
  );
}

export default function PointsScreen() {
  const { home, isParent, students, selected, select } = useChildren();
  const [view, setView] = useState("history");

  const waitingForChild = home.isLoading || (isParent && !selected);
  const { currentData: data, error, isFetching, refetch } = useGetStudentPointsQuery(
    { studentId: selected?.id },
    { skip: waitingForChild || !selected },
  );
  const loading = waitingForChild || (isFetching && !data);

  let body;
  if (loading) {
    body = <Skeleton lines={5} />;
  } else if (home.error && !home.data) {
    body = <ErrorState error={home.error} onRetry={home.refetch} retrying={home.isFetching} />;
  } else if (students.length === 0) {
    body = (
      <EmptyState
        title="Belum ada anak yang terhubung"
        message="Hubungi sekolah untuk menghubungkan data anak ke akun ini."
      />
    );
  } else if (error) {
    body = <ErrorState error={error} onRetry={refetch} retrying={isFetching} />;
  } else if (data) {
    const hasRules = data.rules.reward.length + data.rules.punishment.length > 0;
    body = (
      <>
        <SummaryCard data={data} />
        <ViewSwitch value={view} onChange={setView} />
        {view === "history" ? (
          data.entries.length === 0 ? (
            <EmptyState
              title="Belum ada catatan poin"
              message="Catatan prestasi dan pelanggaran dari sekolah akan muncul di sini."
            />
          ) : (
            <View style={styles.list}>
              {data.entries.map((entry) => (
                <PointEntryRow key={entry.id} entry={entry} />
              ))}
            </View>
          )
        ) : hasRules ? (
          <>
            <RuleGroups
              title="Prestasi"
              groups={data.rules.reward}
              sign="+"
              color={colors.successText}
            />
            <RuleGroups
              title="Pelanggaran"
              groups={data.rules.punishment}
              sign="−"
              color={colors.dangerText}
            />
          </>
        ) : (
          <EmptyState
            title="Aturan poin belum diatur"
            message="Sekolah belum menetapkan aturan poin untuk periode ini."
          />
        )}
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
      {selected && students.length > 0 ? (
        <AppText variant="body" tone="muted">
          {selected.full_name}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  summary: { gap: spacing.md },
  summaryRow: { flexDirection: "row", gap: spacing.md },
  summaryItem: { flex: 1, gap: 2 },
  switch: {
    flexDirection: "row",
    padding: spacing.xs,
    gap: spacing.xs,
    borderRadius: radius.md,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  switchItem: {
    flex: 1,
    minHeight: touchTarget - spacing.sm,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: radius.sm,
  },
  switchItemActive: { backgroundColor: colors.navy },
  list: { gap: spacing.md },
  ruleBlock: { gap: spacing.md },
  ruleCard: { gap: spacing.sm },
  ruleRow: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  ruleText: { flex: 1, gap: 2 },
});
