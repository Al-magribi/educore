import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  App,
  Button,
  Collapse,
  DatePicker,
  Empty,
  Flex,
  Select,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { Download, FileSpreadsheet, RotateCcw, Save } from "lucide-react";

import { MuseCard } from "../../../../../../components/ui/muse";
import {
  ImportDrawer,
  ImportStats,
  UploadDropzone,
} from "../../../../../../components/ui/muse/ImportKit";
import { museColors } from "../../../../../../config/theme";
import { downloadGradingTemplate, parseGradingFile } from "../gradingExcel";
import { KIND_META } from "../gradingUtils";
import { StudentCell, ColTitle } from "./GradeParts";

const { Text } = Typography;

/**
 * Impor Excel per jenis nilai: unduh template → unggah → periksa → simpan.
 * Nilai langsung masuk database lewat onSubmit; tidak perlu klik Simpan lagi di tabel.
 */
const GradingImportDrawer = ({
  open,
  onClose,
  kind,
  subjectName,
  className,
  periodName,
  contextLabel,
  students = [],
  columns = [],
  chapters = [],
  getValue,
  onSubmit,
}) => {
  const { message } = App.useApp();
  const [parsed, setParsed] = useState(null);
  const [error, setError] = useState(null);
  const [reading, setReading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [newMeta, setNewMeta] = useState({});
  const isScoreGrid = kind === "formative" || kind === "summative";
  const label = KIND_META[kind]?.label || "Nilai";

  useEffect(() => {
    if (!open) {
      setParsed(null);
      setError(null);
      setNewMeta({});
    }
  }, [open]);

  const handleDownload = () => {
    if (!students.length) {
      message.warning("Belum ada siswa di kelas ini.");
      return;
    }
    downloadGradingTemplate({
      kind,
      subjectName,
      className,
      periodName,
      contextLabel,
      students,
      columns,
      getValue,
    });
  };

  const handleFile = async (file) => {
    setReading(true);
    setError(null);
    try {
      const result = await parseGradingFile({ file, kind, students, columns });
      setParsed(result);
      const meta = {};
      result.fields
        .filter((field) => field.isNew)
        .forEach((field) => {
          meta[field.key] = { date: dayjs(), chapterId: undefined };
        });
      setNewMeta(meta);
    } catch (err) {
      setParsed(null);
      setError(err?.message || "File tidak dapat dibaca. Gunakan template dari halaman ini.");
    } finally {
      setReading(false);
    }
    return false;
  };

  const newFields = useMemo(
    () => (parsed?.fields || []).filter((field) => field.isNew),
    [parsed],
  );
  const missingChapter =
    kind === "formative" && newFields.some((field) => !newMeta[field.key]?.chapterId);
  const hasValues = Boolean(
    parsed?.matches.some((match) => Object.keys(match.values).length),
  );
  const canSave = hasValues && !missingChapter;

  const handleSave = async () => {
    setSaving(true);
    try {
      await onSubmit({ parsed, newMeta });
      onClose();
    } catch (err) {
      message.error(err?.data?.message || err?.message || "Nilai gagal disimpan. Coba lagi.");
    } finally {
      setSaving(false);
    }
  };

  const previewColumns = useMemo(() => {
    if (!parsed) return [];
    return [
      {
        title: <ColTitle>Siswa</ColTitle>,
        key: "student",
        fixed: "left",
        width: 220,
        render: (_, record) => <StudentCell name={record.student.full_name} nis={record.student.nis} />,
      },
      ...parsed.fields.map((field) => ({
        title: (
          <Flex vertical gap={2} style={{ minWidth: 0 }}>
            <Text strong ellipsis={{ tooltip: field.label }} style={{ fontSize: 12, maxWidth: 160 }}>
              {field.isNew ? field.label : field.existing?.chapterTitle || field.label}
            </Text>
            {field.isNew ? (
              <Tag color='blue' style={{ margin: 0, width: "fit-content" }}>
                Baru
              </Tag>
            ) : field.existing ? (
              <Text type='secondary' style={{ fontSize: 11 }}>
                {field.existing.whenLabel}
              </Text>
            ) : null}
          </Flex>
        ),
        key: field.key,
        width: field.isText ? 220 : 120,
        align: field.isText ? "left" : "center",
        render: (_, record) => {
          const value = record.values[field.key];
          if (value == null || value === "") return <Text type='secondary'>-</Text>;
          return field.isText ? (
            <Text ellipsis={{ tooltip: value }} style={{ maxWidth: 200 }}>
              {value}
            </Text>
          ) : (
            <Text strong>{value}</Text>
          );
        },
      })),
    ];
  }, [parsed]);

  return (
    <ImportDrawer
      open={open}
      onClose={onClose}
      icon={<FileSpreadsheet size={16} />}
      title={`Impor ${label} dari Excel`}
      description={[className, contextLabel].filter(Boolean).join(" · ")}
      status={parsed ? `${parsed.matches.length} siswa terbaca` : undefined}
      statusColor='blue'
      width={1000}
      actions={
        <Button icon={<Download size={16} />} onClick={handleDownload}>
          Unduh Template
        </Button>
      }
      footer={
        <Flex justify='flex-end' gap={8} wrap>
          <Button onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button
            type='primary'
            icon={<Save size={16} />}
            loading={saving}
            disabled={!canSave}
            onClick={handleSave}
          >
            Simpan ke Database
          </Button>
        </Flex>
      }
    >
      <Collapse
        size='small'
        items={[
          {
            key: "guide",
            label: "Cara impor nilai",
            children: (
              <ol style={{ margin: 0, paddingLeft: 18, color: museColors.textBody }}>
                <li>Klik Unduh Template. File sudah berisi daftar siswa kelas ini dan nilai yang tersimpan.</li>
                <li>Isi nilai 0–100. Sel kosong dilewati, jadi nilai lama tidak terhapus.</li>
                {isScoreGrid ? (
                  <li>
                    Kolom ber-[kode] memperbarui penilaian lama. Isi kolom Nilai Baru untuk penilaian
                    baru, lalu tentukan tanggal dan babnya di langkah berikut.
                  </li>
                ) : (
                  <li>
                    Nilai disimpan untuk <b>{contextLabel}</b>. Untuk {kind === "final" ? "semester" : "bulan"} lain,
                    tutup panel ini lalu ganti pilihannya di halaman.
                  </li>
                )}
                <li>Unggah file, periksa ringkasan, lalu klik Simpan ke Database.</li>
              </ol>
            ),
          },
        ]}
      />

      {parsed ? (
        <MuseCard styles={{ body: { padding: 16 } }}>
          <Flex justify='space-between' align='center' gap={12} wrap>
            <Flex align='center' gap={10} style={{ minWidth: 0 }}>
              <FileSpreadsheet size={20} color={museColors.success} />
              <Text strong ellipsis style={{ maxWidth: 420 }}>
                {parsed.fileName}
              </Text>
            </Flex>
            <Button icon={<RotateCcw size={14} />} onClick={() => setParsed(null)}>
              Ganti file
            </Button>
          </Flex>
        </MuseCard>
      ) : (
        <UploadDropzone
          beforeUpload={handleFile}
          disabled={reading}
          hint='Gunakan template dari tombol Unduh Template agar kolom dan siswa langsung cocok.'
          note='.xlsx / .xls'
        />
      )}

      {error ? <Alert type='error' showIcon title='File tidak dapat dibaca' description={error} /> : null}

      {parsed ? (
        <>
          <ImportStats
            items={[
              { label: "Baris siswa di file", value: parsed.rowCount },
              { label: "Siswa cocok", value: parsed.matches.length, color: museColors.success },
              { label: "Nilai siap disimpan", value: parsed.valueCount, color: museColors.primary },
              {
                label: "Perlu dicek",
                value: parsed.issues.length,
                color: parsed.issues.length ? museColors.danger : museColors.muted,
              },
            ]}
          />

          {parsed.issues.length ? (
            <Alert
              type='warning'
              showIcon
              title={`${parsed.issues.length} hal perlu dicek. Bagian ini tidak ikut disimpan.`}
              description={
                <ul style={{ margin: "4px 0 0", paddingLeft: 18, maxHeight: 160, overflowY: "auto" }}>
                  {parsed.issues.slice(0, 50).map((issue) => (
                    <li key={issue}>{issue}</li>
                  ))}
                </ul>
              }
            />
          ) : null}

          {newFields.length ? (
            <MuseCard
              title={`Penilaian baru (${newFields.length})`}
              styles={{ body: { paddingTop: 0 } }}
            >
              <Flex vertical gap={12}>
                <Text type='secondary'>
                  Tentukan tanggal{kind === "formative" ? " dan bab" : " dan bab (opsional)"} untuk tiap kolom baru.
                </Text>
                {newFields.map((field) => (
                  <Flex key={field.key} gap={12} wrap align='center'>
                    <Text strong style={{ minWidth: 140 }}>
                      {field.label}
                    </Text>
                    <DatePicker
                      format='DD/MM/YYYY'
                      allowClear={false}
                      value={newMeta[field.key]?.date}
                      onChange={(date) =>
                        setNewMeta((prev) => ({ ...prev, [field.key]: { ...prev[field.key], date } }))
                      }
                      style={{ width: 160 }}
                      aria-label={`Tanggal ${field.label}`}
                    />
                    <Select
                      showSearch
                      allowClear={kind !== "formative"}
                      optionFilterProp='label'
                      placeholder={kind === "formative" ? "Pilih bab" : "Tanpa bab"}
                      status={kind === "formative" && !newMeta[field.key]?.chapterId ? "warning" : undefined}
                      value={newMeta[field.key]?.chapterId}
                      onChange={(chapterId) =>
                        setNewMeta((prev) => ({ ...prev, [field.key]: { ...prev[field.key], chapterId } }))
                      }
                      options={chapters.map((chapter) => ({ value: chapter.id, label: chapter.title }))}
                      style={{ flex: "1 1 220px", minWidth: 200 }}
                      aria-label={`Bab ${field.label}`}
                    />
                  </Flex>
                ))}
                {missingChapter ? (
                  <Alert type='info' showIcon title='Pilih bab untuk semua kolom baru sebelum menyimpan.' />
                ) : null}
              </Flex>
            </MuseCard>
          ) : null}

          <MuseCard flush title='Pratinjau data'>
            {parsed.matches.length ? (
              <Table
                rowKey={(record) => record.student.student_id}
                columns={previewColumns}
                dataSource={parsed.matches}
                pagination={{ pageSize: 50, hideOnSinglePage: true }}
                scroll={{ x: "max-content" }}
                size='small'
              />
            ) : (
              <Empty
                style={{ padding: 24 }}
                description='Tidak ada siswa yang cocok. Pastikan kolom NIS tidak diubah dan file berasal dari kelas ini.'
              />
            )}
          </MuseCard>
        </>
      ) : null}
    </ImportDrawer>
  );
};

export default GradingImportDrawer;
