// EmptyState & ErrorState: ikon + kalimat langkah berikutnya + tombol aksi.
import { CircleAlert, CloudOff, Inbox, RefreshCw } from "./icons";
import { StyleSheet, View } from "react-native";

import { getErrorMessage, isConnectionError } from "../api/errors";
import { colors, radius, spacing } from "../theme/tokens";
import AppText from "./AppText";
import Button from "./Button";

function StateView({ icon: Icon, iconColor, iconBg, title, message, action, style }) {
  return (
    <View style={[styles.container, style]} accessibilityRole="summary">
      <View style={[styles.iconBox, { backgroundColor: iconBg }]}>
        <Icon size={28} color={iconColor} />
      </View>
      <AppText variant="heading" style={styles.center}>
        {title}
      </AppText>
      {message ? (
        <AppText tone="muted" style={styles.center}>
          {message}
        </AppText>
      ) : null}
      {action ? <View style={styles.action}>{action}</View> : null}
    </View>
  );
}

/**
 * @param {object} props
 * @param {string} props.title    mis. "Belum ada data absensi bulan ini."
 * @param {string} [props.message]
 * @param {string} [props.actionLabel]
 * @param {() => void} [props.onAction]
 */
export function EmptyState({ title, message, actionLabel, onAction, icon = Inbox, style }) {
  return (
    <StateView
      icon={icon}
      iconColor={colors.navy}
      iconBg={colors.ice}
      title={title}
      message={message}
      style={style}
      action={
        actionLabel && onAction ? (
          <Button title={actionLabel} variant="secondary" onPress={onAction} />
        ) : null
      }
    />
  );
}

/**
 * @param {object} props
 * @param {object} [props.error]    error RTK Query; pesannya diambil otomatis
 * @param {string} [props.message]  menimpa pesan dari error
 * @param {() => void} [props.onRetry]
 * @param {boolean} [props.retrying]
 */
export function ErrorState({ error, title, message, onRetry, retrying = false, style }) {
  const offline = isConnectionError(error);
  return (
    <StateView
      icon={offline ? CloudOff : CircleAlert}
      iconColor={colors.dangerText}
      iconBg={colors.dangerSoft}
      title={title ?? (offline ? "Tidak bisa terhubung" : "Gagal memuat data")}
      message={message ?? getErrorMessage(error)}
      style={style}
      action={
        onRetry ? (
          <Button title="Coba lagi" icon={RefreshCw} onPress={onRetry} loading={retrying} />
        ) : null
      }
    />
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  iconBox: {
    width: 56,
    height: 56,
    borderRadius: radius.full,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.sm,
  },
  center: { textAlign: "center" },
  action: { marginTop: spacing.md, alignSelf: "stretch", alignItems: "center" },
});
