// Berkas Siswa (orang tua): Ijazah, Akta Kelahiran, Kartu Keluarga. Lihat,
// unggah/ganti, dan hapus berkas, setara bagian "Dokumen" di website.
// Satu jenis hanya punya satu berkas; unggah ulang mengganti berkas lama.
import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";

import { getErrorMessage } from "../../api/errors";
import { openLocalFile } from "../../api/nativeDownload";
import { colors, radius, spacing } from "../../theme/tokens";
import {
  AppText,
  Button,
  Card,
  ChildSwitcher,
  displayName,
  EmptyState,
  ErrorState,
  InlineAlert,
  Screen,
  Skeleton,
  StatusBadge,
} from "../../ui";
import { Eye, FileText, FileUp, Trash2 } from "../../ui/icons";
import { formatDateLong } from "../../utils/datetime";
import { useChildren } from "../attendance/useChildren";
import {
  useDeleteStudentDocumentMutation,
  useDownloadStudentDocumentMutation,
  useGetStudentDocumentsQuery,
  useUploadStudentDocumentMutation,
} from "./api";
import { PICKER_MIME_TYPES, formatFileSize, toUploadFile } from "./documentFormat";

function DocumentCard({ item, busy, disabled, onOpen, onUpload, onDelete }) {
  const doc = item.document;
  const meta = doc
    ? [formatFileSize(doc.file_size), doc.updated_at ? formatDateLong(doc.updated_at) : null]
        .filter(Boolean)
        .join(" · ")
    : null;

  return (
    <Card style={styles.card}>
      <View style={styles.headRow}>
        <View style={styles.iconBox}>
          <FileText size={22} color={colors.primary} />
        </View>
        <AppText variant="label" tone="heading" style={styles.flex}>
          {item.label}
        </AppText>
        <StatusBadge
          label={doc ? "Sudah diunggah" : "Belum ada"}
          tone={doc ? "success" : "neutral"}
        />
      </View>

      {doc ? (
        <View style={styles.fileInfo}>
          <AppText variant="body" numberOfLines={2}>
            {doc.original_file_name}
          </AppText>
          {meta ? (
            <AppText variant="caption" tone="muted">
              {meta}
            </AppText>
          ) : null}
        </View>
      ) : (
        <AppText variant="body" tone="muted">
          Unggah berkas PDF, JPG, atau PNG (maks. 5 MB).
        </AppText>
      )}

      {doc ? (
        <Button
          title="Lihat berkas"
          variant="secondary"
          icon={Eye}
          onPress={onOpen}
          loading={busy === "open"}
          disabled={disabled}
          accessibilityLabel={`Lihat berkas ${item.label}`}
          block
        />
      ) : null}
      <Button
        title={doc ? "Ganti berkas" : "Unggah berkas"}
        variant={doc ? "text" : "primary"}
        icon={FileUp}
        onPress={onUpload}
        loading={busy === "upload"}
        disabled={disabled}
        accessibilityLabel={`${doc ? "Ganti" : "Unggah"} berkas ${item.label}`}
        block
      />
      {doc ? (
        <Button
          title="Hapus berkas"
          variant="danger"
          icon={Trash2}
          onPress={onDelete}
          loading={busy === "delete"}
          disabled={disabled}
          accessibilityLabel={`Hapus berkas ${item.label}`}
          block
        />
      ) : null}
    </Card>
  );
}

export default function DocumentsScreen() {
  const { home, isParent, students, selected, select } = useChildren();
  const waitingForChild = home.isLoading || (isParent && !selected);
  const {
    currentData: data,
    error,
    isFetching,
    refetch,
  } = useGetStudentDocumentsQuery(
    { studentId: selected?.id },
    { skip: waitingForChild || !selected },
  );
  const [uploadDocument] = useUploadStudentDocumentMutation();
  const [deleteDocument] = useDeleteStudentDocumentMutation();
  const [downloadDocument] = useDownloadStudentDocumentMutation();

  // { type, action } yang sedang berjalan; satu aksi pada satu waktu.
  const [busy, setBusy] = useState(null);
  const [notice, setNotice] = useState(null);
  const loading = waitingForChild || (isFetching && !data);
  const childName = displayName(selected?.full_name);

  const run = async (type, action, task) => {
    setBusy({ type, action });
    setNotice(null);
    try {
      await task();
    } finally {
      setBusy(null);
    }
  };

  const openDocument = (item) =>
    run(item.type, "open", async () => {
      const result = await downloadDocument({
        studentId: selected.id,
        document: item.document,
      });
      if (result.error) {
        setNotice({ tone: "danger", message: getErrorMessage(result.error) });
        return;
      }
      try {
        const opened = await openLocalFile(result.data.uri);
        if (!opened) {
          setNotice({
            tone: "warning",
            message: "Tidak ada aplikasi di HP ini untuk membuka berkas ini.",
          });
        }
      } catch {
        setNotice({ tone: "danger", message: "Berkas tidak bisa dibuka." });
      }
    });

  const sendUpload = (item, file) =>
    run(item.type, "upload", async () => {
      const result = await uploadDocument({
        studentId: selected.id,
        documentType: item.type,
        file,
      });
      setNotice(
        result.error
          ? { tone: "danger", message: getErrorMessage(result.error) }
          : {
              tone: "info",
              message: result.data?.message || `Berkas ${item.label} tersimpan.`,
            },
      );
    });

  const pickAndUpload = async (item) => {
    setNotice(null);
    const picked = await DocumentPicker.getDocumentAsync({
      type: PICKER_MIME_TYPES,
      copyToCacheDirectory: true,
      multiple: false,
    });
    if (picked.canceled || !picked.assets?.[0]) return;

    const { file, error: invalid } = toUploadFile(picked.assets[0], {
      maxBytes: data?.max_size_bytes,
      extensions: data?.extensions,
    });
    if (invalid) {
      setNotice({ tone: "warning", message: invalid });
      return;
    }
    if (!item.document) {
      sendUpload(item, file);
      return;
    }
    Alert.alert(
      `Ganti berkas ${item.label}?`,
      `Berkas ${item.label} ${childName} yang lama akan diganti dengan "${file.name}".`,
      [
        { text: "Batal", style: "cancel" },
        { text: "Ganti", onPress: () => sendUpload(item, file) },
      ],
    );
  };

  const confirmDelete = (item) =>
    Alert.alert(
      `Hapus berkas ${item.label}?`,
      `Berkas ${item.label} ${childName} akan dihapus dari data sekolah.`,
      [
        { text: "Batal", style: "cancel" },
        {
          text: "Hapus",
          style: "destructive",
          onPress: () =>
            run(item.type, "delete", async () => {
              const result = await deleteDocument({
                studentId: selected.id,
                documentId: item.document.id,
              });
              setNotice(
                result.error
                  ? { tone: "danger", message: getErrorMessage(result.error) }
                  : {
                      tone: "info",
                      message: result.data?.message || "Berkas dihapus.",
                    },
              );
            }),
        },
      ],
    );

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
    const uploaded = data.types.filter((item) => item.document).length;
    body = (
      <>
        <AppText variant="body" tone="muted">
          {uploaded} dari {data.types.length} berkas sudah diunggah.
        </AppText>
        {notice ? <InlineAlert tone={notice.tone} message={notice.message} /> : null}
        {data.types.map((item) => (
          <DocumentCard
            key={item.type}
            item={item}
            busy={busy?.type === item.type ? busy.action : null}
            disabled={Boolean(busy)}
            onOpen={() => openDocument(item)}
            onUpload={() => pickAndUpload(item)}
            onDelete={() => confirmDelete(item)}
          />
        ))}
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
      <ChildSwitcher
        students={students}
        selectedId={selected?.id}
        onSelect={(id) => {
          setNotice(null);
          select(id);
        }}
      />
      {selected && students.length === 1 ? (
        <AppText variant="body" tone="muted">
          {childName}
        </AppText>
      ) : null}
      {body}
    </Screen>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md },
  headRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  iconBox: {
    width: 40,
    height: 40,
    borderRadius: radius.sm,
    backgroundColor: colors.ice,
    alignItems: "center",
    justifyContent: "center",
  },
  fileInfo: { gap: 2 },
  flex: { flex: 1 },
});
