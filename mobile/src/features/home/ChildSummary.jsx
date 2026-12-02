// Ringkasan Beranda orang tua untuk anak terpilih: kehadiran bulan ini lalu
// kartu kecil per menu (tagihan, tabungan, hafalan, poin). Kartu hanya tampil
// bila server sekolah mengumumkan fiturnya (appInfo.mobile.features), dan
// setiap kartu membuka layar menunya (withAnchor: daftar menu ada di bawahnya
// agar tombol kembali berfungsi).
import { router } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useSelector } from "react-redux";

import { colors, radius, spacing } from "../../theme/tokens";
import { AppText, AttendanceSummary, Card, Skeleton, SkeletonBlock } from "../../ui";
import { Award, BookOpen, ChevronRight, PiggyBank, Wallet } from "../../ui/icons";
import { currentMonthJakarta } from "../../utils/datetime";
import { useGetAttendanceQuery } from "../attendance/api";
import { useGetBillsQuery, useGetSavingsQuery } from "../finance/api";
import { useGetStudentPointsQuery } from "../points/api";
import { useGetTahfizReportQuery } from "../tahfiz/api";
import { billsTile, pointsTile, savingsTile, tahfizTile } from "./homeSummary";

const TONE_COLOR = {
  success: colors.successText,
  warning: colors.warningText,
  danger: colors.dangerText,
};

function SummaryTile({ icon: Icon, label, href, query, format }) {
  const { data, error, isLoading } = query;
  const text = data ? format(data) : null;
  return (
    <Pressable
      onPress={() => router.push(href, { withAnchor: true })}
      accessibilityRole="button"
      accessibilityLabel={text ? `${label}: ${text.value}, ${text.note}` : label}
      accessibilityHint={`Buka ${label}`}
      style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
    >
      <View style={styles.tileHeader}>
        <View style={styles.iconBox}>
          <Icon size={18} color={colors.navy} />
        </View>
        <ChevronRight size={18} color={colors.muted} />
      </View>
      <AppText variant="label" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
      {isLoading ? (
        <>
          <SkeletonBlock width="80%" height={22} />
          <SkeletonBlock width="60%" height={12} />
        </>
      ) : text ? (
        <>
          <AppText
            variant="heading"
            numberOfLines={1}
            adjustsFontSizeToFit
            style={text.tone ? { color: TONE_COLOR[text.tone] } : null}
          >
            {text.value}
          </AppText>
          <AppText variant="caption" tone="muted" numberOfLines={2}>
            {text.note}
          </AppText>
        </>
      ) : (
        <AppText variant="caption" tone="muted" numberOfLines={2}>
          {error?.data?.message ?? "Gagal dimuat. Tarik ke bawah untuk mencoba lagi."}
        </AppText>
      )}
    </Pressable>
  );
}

/** @param {{ studentId: number }} props */
export default function ChildSummary({ studentId }) {
  const features = useSelector((state) => state.school.features);
  const has = (feature) => features.includes(feature);
  const month = currentMonthJakarta();
  const arg = { studentId };
  const skipIf = (feature) => ({ skip: !studentId || (feature ? !has(feature) : false) });

  const attendance = useGetAttendanceQuery({ studentId, month }, skipIf(null));
  const bills = useGetBillsQuery(arg, skipIf("finance_bills"));
  const savings = useGetSavingsQuery(arg, skipIf("finance_savings"));
  const tahfiz = useGetTahfizReportQuery(arg, skipIf("tahfiz_report"));
  const points = useGetStudentPointsQuery(arg, skipIf("student_points"));

  const tiles = [
    has("finance_bills") && {
      key: "bills",
      icon: Wallet,
      label: "Sisa tagihan",
      href: "/menu/bills",
      query: bills,
      format: billsTile,
    },
    has("finance_savings") && {
      key: "savings",
      icon: PiggyBank,
      label: "Saldo tabungan",
      href: "/menu/savings",
      query: savings,
      format: savingsTile,
    },
    has("tahfiz_report") && {
      key: "tahfiz",
      icon: BookOpen,
      label: "Capaian hafalan",
      href: "/menu/tahfiz",
      query: tahfiz,
      format: tahfizTile,
    },
    has("student_points") && {
      key: "points",
      icon: Award,
      label: "Poin siswa",
      href: "/menu/points",
      query: points,
      format: pointsTile,
    },
  ].filter(Boolean);

  return (
    <>
      {attendance.isLoading ? (
        <Skeleton lines={2} />
      ) : attendance.data ? (
        <Pressable
          onPress={() => router.push("/menu/attendance", { withAnchor: true })}
          accessibilityRole="button"
          accessibilityHint="Buka riwayat absensi"
        >
          <AttendanceSummary summary={attendance.data.summary} title="Kehadiran bulan ini" />
        </Pressable>
      ) : null}
      {tiles.length > 0 ? (
        <Card padded={false} style={styles.grid}>
          {tiles.map(({ key, ...tile }) => (
            <View key={key} style={styles.cell}>
              <SummaryTile {...tile} />
            </View>
          ))}
        </Card>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: "row", flexWrap: "wrap", overflow: "hidden" },
  cell: {
    width: "50%",
    borderColor: colors.border,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tile: { padding: spacing.lg, gap: spacing.xs, minHeight: 128 },
  pressed: { backgroundColor: colors.bg },
  tileHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: spacing.xs,
  },
  iconBox: {
    width: 32,
    height: 32,
    borderRadius: radius.sm,
    backgroundColor: colors.ice,
    alignItems: "center",
    justifyContent: "center",
  },
});
