// Satu mapel di Laporan Akademik: ringkasan 4 angka, ketuk untuk rincian.
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";

import { colors, radius, spacing } from "../../theme/tokens";
import { AppText, Card } from "../../ui";
import { ChevronDown, ChevronUp } from "../../ui/icons";
import { formatPercent, formatScore } from "./academicFormat";

function Metric({ label, value }) {
  return (
    <View style={styles.metric}>
      <AppText variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </AppText>
      <AppText variant="label" style={styles.metricValue}>
        {value}
      </AppText>
    </View>
  );
}

function Section({ title, children }) {
  return (
    <View style={styles.section}>
      <AppText variant="label" tone="heading">
        {title}
      </AppText>
      {children}
    </View>
  );
}

function Line({ label, value }) {
  return (
    <View style={styles.line}>
      <AppText variant="body" style={styles.lineLabel}>
        {label}
      </AppText>
      <AppText variant="label" style={styles.lineValue}>
        {value}
      </AppText>
    </View>
  );
}

function Details({ subject }) {
  const { attendance, attitude, formative, summative } = subject;
  return (
    <View style={styles.details}>
      <Section title="Kehadiran">
        <AppText variant="body">
          {attendance.meetings
            ? `${attendance.meetings} pertemuan · Hadir ${attendance.hadir}, Sakit ${attendance.sakit}, Izin ${attendance.izin}, Alpa ${attendance.alpa}`
            : "Belum ada pertemuan bulan ini."}
        </AppText>
      </Section>

      <Section title="Sikap">
        {attitude.average === null ? (
          <AppText variant="body" tone="muted">
            Belum ada nilai sikap.
          </AppText>
        ) : (
          <>
            <Line label="Kinerja" value={formatScore(attitude.kinerja)} />
            <Line label="Kedisiplinan" value={formatScore(attitude.kedisiplinan)} />
            <Line label="Keaktifan" value={formatScore(attitude.keaktifan)} />
            <Line label="Percaya diri" value={formatScore(attitude.percaya_diri)} />
          </>
        )}
        {attitude.note ? (
          <View style={styles.note}>
            <AppText variant="caption" tone="muted">
              Catatan guru
            </AppText>
            <AppText variant="body">{attitude.note}</AppText>
          </View>
        ) : null}
      </Section>

      <Section title="Formatif">
        {formative.entries.length === 0 ? (
          <AppText variant="body" tone="muted">
            Belum ada nilai formatif.
          </AppText>
        ) : (
          formative.entries.map((entry, index) => (
            <Line
              key={`f${index}`}
              label={`${entry.chapter} · ${entry.type}`}
              value={formatScore(entry.score)}
            />
          ))
        )}
      </Section>

      <Section title="Sumatif">
        {summative.entries.length === 0 ? (
          <AppText variant="body" tone="muted">
            Belum ada nilai sumatif.
          </AppText>
        ) : (
          summative.entries.map((entry, index) => (
            <View key={`s${index}`} style={styles.entry}>
              <Line label={`${entry.chapter} · ${entry.type}`} value={formatScore(entry.final)} />
              <AppText variant="caption" tone="muted">
                Tertulis {formatScore(entry.written)} · Keterampilan {formatScore(entry.skill)}
              </AppText>
            </View>
          ))
        )}
      </Section>
    </View>
  );
}

export default function SubjectReportCard({ subject }) {
  const [open, setOpen] = useState(false);
  const Chevron = open ? ChevronUp : ChevronDown;

  return (
    <Card padded={false}>
      <Pressable
        onPress={() => setOpen((value) => !value)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${subject.name}. ${open ? "Sembunyikan" : "Lihat"} rincian`}
        style={({ pressed }) => [styles.header, pressed && styles.pressed]}
      >
        <View style={styles.titleRow}>
          <AppText variant="label" style={styles.title} numberOfLines={2}>
            {subject.name}
          </AppText>
          <Chevron size={20} color={colors.muted} />
        </View>
        <View style={styles.metrics}>
          <Metric label="Hadir" value={formatPercent(subject.attendance.percent)} />
          <Metric label="Sikap" value={formatScore(subject.attitude.average)} />
          <Metric label="Formatif" value={formatScore(subject.formative.average)} />
          <Metric label="Sumatif" value={formatScore(subject.summative.average)} />
        </View>
      </Pressable>
      {open ? <Details subject={subject} /> : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  header: { padding: spacing.lg, gap: spacing.md, borderRadius: radius.md },
  pressed: { backgroundColor: colors.bg },
  titleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
  title: { flex: 1, color: colors.text, fontSize: 15 },
  metrics: { flexDirection: "row", gap: spacing.sm },
  metric: {
    flex: 1,
    backgroundColor: colors.bg,
    borderRadius: radius.sm,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    alignItems: "center",
    gap: 2,
  },
  metricValue: { color: colors.text, fontSize: 15 },
  details: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
    padding: spacing.lg,
    gap: spacing.lg,
  },
  section: { gap: spacing.xs },
  line: { flexDirection: "row", alignItems: "flex-start", gap: spacing.md },
  lineLabel: { flex: 1 },
  lineValue: { color: colors.text },
  entry: { gap: 0 },
  note: {
    marginTop: spacing.xs,
    padding: spacing.md,
    borderRadius: radius.sm,
    backgroundColor: colors.bg,
    gap: 2,
  },
});
