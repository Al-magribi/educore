// Bayar satu tagihan. Mengikuti cara bayar sekolah (payment.mode):
// - midtrans: buat transaksi, lalu buka halaman Midtrans di browser;
// - bank_transfer: pilih rekening, unggah foto bukti transfer dari galeri.
// Setara modal checkout di menu Keuangan → Pembayaran website.
import * as ImagePicker from "expo-image-picker";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Image, Linking, Pressable, StyleSheet, View } from "react-native";

import { getErrorMessage } from "../../api/errors";
import { colors, radius, spacing, touchTarget } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  Skeleton,
  TextField,
  displayName,
} from "../../ui";
import { ExternalLink, ImagePlus, Landmark } from "../../ui/icons";
import { useChildren } from "../attendance/useChildren";
import { useCreatePaymentMutation, useGetBillsQuery } from "./api";
import { formatRupiah, parseRupiahInput, validatePayAmount } from "./financeFormat";

function BankOption({ account, selected, onSelect }) {
  return (
    <Pressable
      onPress={onSelect}
      accessibilityRole="radio"
      accessibilityState={{ selected }}
      accessibilityLabel={`${account.bank_name} ${account.account_number} atas nama ${account.account_name}`}
      style={[styles.bank, selected && styles.bankSelected]}
    >
      <Landmark size={22} color={selected ? colors.primary : colors.muted} />
      <View style={styles.bankText}>
        <AppText variant="label" style={styles.bankName}>
          {account.bank_name}
        </AppText>
        <AppText variant="heading" selectable>
          {account.account_number}
        </AppText>
        <AppText variant="caption" tone="muted">
          a.n. {account.account_name}
          {account.branch ? ` · ${account.branch}` : ""}
        </AppText>
      </View>
      <View style={[styles.radio, selected && styles.radioOn]} />
    </Pressable>
  );
}

function Done({ title, message, redirectUrl }) {
  return (
    <Card style={styles.done}>
      <AppText variant="heading">{title}</AppText>
      <AppText variant="body">{message}</AppText>
      {redirectUrl ? (
        <Button
          title="Buka halaman pembayaran lagi"
          variant="secondary"
          icon={ExternalLink}
          onPress={() => Linking.openURL(redirectUrl).catch(() => {})}
          block
        />
      ) : null}
      <Button title="Kembali ke tagihan" onPress={() => router.back()} block />
    </Card>
  );
}

/**
 * @param {object} props
 * @param {number} props.studentId
 * @param {string} props.itemKey
 */
export default function PayScreen({ studentId, itemKey }) {
  const { students } = useChildren();
  const child = students.find((student) => student.id === studentId);
  const { currentData: data, error, isFetching, refetch } = useGetBillsQuery(
    { studentId },
    { skip: !studentId },
  );
  const [createPayment, { isLoading: submitting }] = useCreatePaymentMutation();

  const [amountText, setAmountText] = useState(null); // null = sisa tagihan
  const [bankId, setBankId] = useState(null);
  const [proof, setProof] = useState(null);
  const [notes, setNotes] = useState("");
  const [submitError, setSubmitError] = useState(null);
  const [result, setResult] = useState(null);

  if (result) {
    return (
      <Screen edges={["left", "right"]}>
        <Done {...result} />
      </Screen>
    );
  }

  if (!data) {
    return (
      <Screen edges={["left", "right"]}>
        {error ? (
          <ErrorState error={error} onRetry={refetch} retrying={isFetching} />
        ) : (
          <Skeleton lines={5} />
        )}
      </Screen>
    );
  }

  const item = data.items.find((entry) => entry.key === itemKey);
  const mode = data.payment.mode;

  if (!item || !item.can_pay || mode === "unavailable") {
    return (
      <Screen edges={["left", "right"]}>
        <EmptyState
          title="Tagihan ini tidak bisa dibayar sekarang"
          message={
            item?.status === "pending"
              ? "Pembayaran sebelumnya masih diverifikasi sekolah."
              : "Tagihan sudah lunas atau pembayaran lewat aplikasi belum tersedia."
          }
          actionLabel="Kembali ke tagihan"
          onAction={() => router.back()}
        />
      </Screen>
    );
  }

  const remaining = item.remaining_amount;
  const amount = item.allow_partial
    ? amountText === null
      ? remaining
      : parseRupiahInput(amountText)
    : remaining;
  const amountError = item.allow_partial ? validatePayAmount(amount, remaining) : null;
  const banks = data.payment.bank_accounts;
  const bank = banks.find((account) => account.id === bankId) ?? (banks.length === 1 ? banks[0] : null);
  const isTransfer = mode === "bank_transfer";
  const ready = !amountError && (!isTransfer || (bank && proof));
  const childName = displayName(child?.full_name ?? data.student?.full_name ?? "");

  const pickProof = async () => {
    setSubmitError(null);
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
    });
    if (picked.canceled || !picked.assets?.[0]) return;
    const asset = picked.assets[0];
    setProof({
      uri: asset.uri,
      name: asset.fileName || `bukti-transfer-${Date.now()}.jpg`,
      type: asset.mimeType || "image/jpeg",
    });
  };

  const submit = async () => {
    setSubmitError(null);
    try {
      const response = await createPayment({
        studentId,
        pay: item.pay,
        amount: item.allow_partial ? amount : undefined,
        bankAccountId: isTransfer ? bank.id : undefined,
        notes: notes.trim() || undefined,
        proof: isTransfer ? proof : undefined,
      }).unwrap();

      if (response.method === "midtrans" && response.redirect_url) {
        await Linking.openURL(response.redirect_url).catch(() => {});
        setResult({
          title: "Selesaikan pembayaran di Midtrans",
          message:
            "Halaman pembayaran sudah dibuka. Status tagihan diperbarui otomatis setelah pembayaran diterima.",
          redirectUrl: response.redirect_url,
        });
      } else {
        setResult({
          title: "Bukti transfer terkirim",
          message: "Pembayaran menunggu verifikasi sekolah. Status tagihan akan berubah setelah diverifikasi.",
        });
      }
    } catch (err) {
      setSubmitError(getErrorMessage(err));
    }
  };

  const confirm = () => {
    Alert.alert(
      "Lanjutkan pembayaran?",
      `${item.title} untuk ${childName}: ${formatRupiah(amount)}.` +
        (isTransfer ? `\nTransfer ke ${bank.bank_name} ${bank.account_number}.` : ""),
      [
        { text: "Batal", style: "cancel" },
        { text: isTransfer ? "Kirim bukti" : "Bayar", onPress: submit },
      ],
    );
  };

  return (
    <Screen edges={["left", "right"]}>
      <Card style={styles.itemCard}>
        <AppText variant="caption" tone="muted">
          {childName}
        </AppText>
        <AppText variant="heading">{item.title}</AppText>
        {item.subtitle ? (
          <AppText variant="body" tone="muted">
            {item.subtitle}
          </AppText>
        ) : null}
        <View style={styles.line}>
          <AppText variant="body">Sisa tagihan</AppText>
          <AppText variant="label" style={styles.value}>
            {formatRupiah(remaining)}
          </AppText>
        </View>
      </Card>

      {item.allow_partial ? (
        <TextField
          label="Nominal yang dibayar"
          hint="Tagihan ini boleh dicicil."
          keyboardType="number-pad"
          value={amountText ?? String(remaining)}
          onChangeText={setAmountText}
          error={amountText !== null ? amountError : undefined}
        />
      ) : null}

      {isTransfer ? (
        <View style={styles.section}>
          <AppText variant="label" tone="heading">
            1. Transfer {formatRupiah(amount ?? 0)} ke rekening sekolah
          </AppText>
          {banks.map((account) => (
            <BankOption
              key={account.id}
              account={account}
              selected={bank?.id === account.id}
              onSelect={() => setBankId(account.id)}
            />
          ))}
          <AppText variant="label" tone="heading">
            2. Unggah foto bukti transfer
          </AppText>
          {proof ? (
            <Image source={{ uri: proof.uri }} style={styles.preview} resizeMode="contain" />
          ) : null}
          <Button
            title={proof ? "Ganti foto" : "Pilih foto dari galeri"}
            variant="secondary"
            icon={ImagePlus}
            onPress={pickProof}
            block
          />
          <TextField
            label="Catatan (opsional)"
            value={notes}
            onChangeText={setNotes}
            placeholder="Mis. transfer dari rekening ayah"
            maxLength={200}
          />
        </View>
      ) : (
        <InlineAlert
          tone="info"
          message="Anda akan diarahkan ke halaman Midtrans untuk memilih cara bayar (transfer bank, e-wallet, dll)."
        />
      )}

      {submitError ? <InlineAlert tone="danger" message={submitError} /> : null}

      <Button
        title={isTransfer ? "Kirim bukti transfer" : `Bayar ${formatRupiah(amount ?? 0)}`}
        onPress={confirm}
        disabled={!ready}
        loading={submitting}
        block
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  itemCard: { gap: spacing.xs },
  line: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: spacing.sm,
  },
  value: { color: colors.navy, fontSize: 15 },
  section: { gap: spacing.md },
  bank: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
    minHeight: touchTarget,
    padding: spacing.md,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  bankSelected: { borderColor: colors.primary, backgroundColor: colors.bg },
  bankText: { flex: 1, gap: 2 },
  bankName: { color: colors.text },
  radio: {
    width: 20,
    height: 20,
    borderRadius: radius.full,
    borderWidth: 2,
    borderColor: colors.border,
  },
  radioOn: { borderColor: colors.primary, borderWidth: 6 },
  preview: {
    width: "100%",
    height: 220,
    borderRadius: radius.md,
    backgroundColor: colors.bg,
  },
  done: { gap: spacing.md },
});
