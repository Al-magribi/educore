import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  App,
  Button,
  Empty,
  Flex,
  Grid,
  Popconfirm,
  Select,
  Skeleton,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  ClipboardList,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  Save,
  Trash2,
} from "lucide-react";

import { CardTitle, MuseCard } from "../../../../../../components/ui/muse";
import { museColors } from "../../../../../../config/theme";
import {
  useDeleteGradingFormativeColumnMutation,
  useDeleteGradingSummativeColumnMutation,
  useGetGradingFormativeQuery,
  useGetGradingSummativeQuery,
  useSaveGradingScoresMutation,
} from "../../../../../../service/lms/ApiGrading";
import {
  KIND_META,
  MONTH_NAMES,
  averageOf,
  buildScoreColumns,
  buildScoreValues,
  formatAverage,
  formatDate,
  isEmptyValue,
  useCellDraft,
} from "../gradingUtils";
import AddColumnModal from "./AddColumnModal";
import {
  FillColumnButton,
  ScoreInput,
  StudentCell,
  UnsavedAlert,
  ColTitle,
} from "./GradeParts";
import GradingImportDrawer from "./GradingImportDrawer";
import SyncFormativeFromExamModal from "./SyncFormativeFromExamModal";

const { Text } = Typography;
const ALL = "all";

const ColumnHeader = ({ column, onDelete, onFill }) => (
  <Flex vertical align='center' gap={2} style={{ minWidth: 0 }}>
    <Text strong ellipsis={{ tooltip: column.chapterTitle }} style={{ fontSize: 12, maxWidth: 112 }}>
      {column.chapterTitle}
    </Text>
    <Text type='secondary' style={{ fontSize: 11, fontWeight: 400 }}>
      {column.whenLabel || "-"}
    </Text>
    <Flex align='center' gap={2}>
      {column.isNew ? (
        <Tag color='blue' style={{ margin: 0 }}>
          Baru
        </Tag>
      ) : column.examName ? (
        <Tooltip title={`Diambil dari ujian: ${column.examName}`}>
          <Tag color='purple' style={{ margin: 0 }}>
            CBT
          </Tag>
        </Tooltip>
      ) : null}
      <FillColumnButton label={column.chapterTitle} onFill={onFill} />
      <Popconfirm
        title='Hapus penilaian ini?'
        description={
          column.isNew
            ? "Kolom baru ini belum tersimpan dan akan dibuang."
            : `Semua nilai ${column.chapterTitle} (${column.whenLabel}) di kelas ini ikut terhapus.`
        }
        okText='Hapus'
        okButtonProps={{ danger: true }}
        cancelText='Batal'
        onConfirm={onDelete}
      >
        <Tooltip title='Hapus penilaian'>
          <Button
            type='text'
            size='small'
            danger
            aria-label={`Hapus penilaian ${column.chapterTitle}`}
            icon={<Trash2 size={14} />}
          />
        </Tooltip>
      </Popconfirm>
    </Flex>
  </Flex>
);

const ScoreGridPanel = ({
  kind,
  subject,
  classId,
  className,
  periodName,
  chapters = [],
  onDirtyChange,
}) => {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const isFormative = kind === "formative";
  const meta = KIND_META[kind];
  const kkm = subject?.kkm ? Number(subject.kkm) : null;
  const queryArgs = { subjectId: subject?.id, classId };
  const skip = !subject?.id || !classId;

  const formativeQuery = useGetGradingFormativeQuery(queryArgs, { skip: skip || !isFormative });
  const summativeQuery = useGetGradingSummativeQuery(queryArgs, { skip: skip || isFormative });
  const { data, isLoading, isFetching, error, refetch } = isFormative ? formativeQuery : summativeQuery;

  const [saveScores, { isLoading: isSaving }] = useSaveGradingScoresMutation();
  const [deleteFormativeColumn] = useDeleteGradingFormativeColumnMutation();
  const [deleteSummativeColumn] = useDeleteGradingSummativeColumnMutation();

  const draft = useCellDraft();
  const [pendingColumns, setPendingColumns] = useState([]);
  const [monthFilter, setMonthFilter] = useState(ALL);
  const [chapterFilter, setChapterFilter] = useState(ALL);
  const [columnModal, setColumnModal] = useState(null);
  const [syncContext, setSyncContext] = useState(null);
  const [importOpen, setImportOpen] = useState(false);

  useEffect(() => {
    onDirtyChange?.(draft.count);
  }, [draft.count, onDirtyChange]);

  const students = useMemo(() => data?.data?.students || [], [data]);
  const savedColumns = useMemo(() => buildScoreColumns(data?.data?.slots), [data]);
  const savedValues = useMemo(() => buildScoreValues(students, kind), [students, kind]);
  const allColumns = useMemo(() => [...savedColumns, ...pendingColumns], [savedColumns, pendingColumns]);

  const monthOptions = useMemo(() => {
    const indexes = Array.from(new Set(allColumns.map((column) => column.monthIndex))).filter(
      (index) => index >= 0,
    );
    return [
      { value: ALL, label: "Semua bulan" },
      ...indexes.map((index) => ({ value: index, label: MONTH_NAMES[index] })),
    ];
  }, [allColumns]);
  const chapterOptions = useMemo(() => {
    const titles = Array.from(new Set(allColumns.map((column) => column.chapterTitle)));
    return [{ value: ALL, label: "Semua bab" }, ...titles.map((title) => ({ value: title, label: title }))];
  }, [allColumns]);

  const visibleColumns = allColumns.filter(
    (column) =>
      (monthFilter === ALL || column.monthIndex === monthFilter) &&
      (chapterFilter === ALL || column.chapterTitle === chapterFilter),
  );

  const originalOf = (studentId, column) =>
    column.isNew ? null : (savedValues[studentId]?.[column.key] ?? null);
  const valueOf = (studentId, column) => draft.get(studentId, column.key, originalOf(studentId, column));

  const submitColumns = async (columns) => {
    const res = await saveScores({
      kind,
      subject_id: subject.id,
      class_id: classId,
      columns,
    }).unwrap();
    message.success(
      `${meta.label} tersimpan: ${res?.data?.saved_count ?? 0} nilai${
        res?.data?.created?.length ? `, ${res.data.created.length} penilaian baru` : ""
      }.`,
    );
    return res;
  };

  const handleSave = async () => {
    const emptyNew = pendingColumns.find(
      (column) => !students.some((student) => !isEmptyValue(draft.get(student.student_id, column.key, null))),
    );
    if (emptyNew) {
      message.warning(
        `Penilaian baru ${emptyNew.chapterTitle} (${emptyNew.whenLabel}) belum berisi nilai. Isi nilainya atau hapus kolomnya.`,
      );
      return;
    }

    const columns = [];
    savedColumns.forEach((column) => {
      const scores = students
        .filter((student) => draft.has(student.student_id, column.key))
        .map((student) => ({ student_id: student.student_id, score: draft.get(student.student_id, column.key) }));
      if (scores.length) columns.push({ type: column.type, scores });
    });
    pendingColumns.forEach((column) => {
      columns.push({
        date: column.date,
        chapter_id: column.chapterId,
        scores: students
          .map((student) => ({ student_id: student.student_id, score: draft.get(student.student_id, column.key, null) }))
          .filter((item) => !isEmptyValue(item.score)),
      });
    });
    if (!columns.length) {
      message.info("Belum ada perubahan nilai.");
      return;
    }

    try {
      await submitColumns(columns);
      await refetch();
      draft.reset();
      setPendingColumns([]);
    } catch (err) {
      message.error(err?.data?.message || `${meta.label} gagal disimpan. Coba lagi.`);
    }
  };

  const handleDiscard = () => {
    draft.reset();
    setPendingColumns([]);
  };

  const handleAddColumn = (context) => {
    if (columnModal?.mode === "sync") {
      setSyncContext(context);
      setColumnModal(null);
      return;
    }
    const key = `new-${Date.now()}`;
    setPendingColumns((prev) => [
      ...prev,
      {
        key,
        isNew: true,
        date: context.date,
        chapterId: context.chapterId,
        chapterTitle: context.chapterTitle || "Tanpa bab",
        whenLabel: formatDate(context.date),
        monthIndex: MONTH_NAMES.indexOf(context.monthName),
      },
    ]);
    setMonthFilter(ALL);
    setChapterFilter(ALL);
    setColumnModal(null);
    message.info("Kolom baru ditambahkan di ujung kanan tabel. Isi nilainya lalu klik Simpan.");
  };

  const handleDeleteColumn = async (column) => {
    draft.removeColumn(column.key);
    if (column.isNew) {
      setPendingColumns((prev) => prev.filter((item) => item.key !== column.key));
      return;
    }
    try {
      const remove = isFormative ? deleteFormativeColumn : deleteSummativeColumn;
      await remove({ subject_id: subject.id, class_id: classId, type: column.type }).unwrap();
      message.success(`Penilaian ${column.chapterTitle} (${column.whenLabel}) dihapus.`);
    } catch (err) {
      message.error(err?.data?.message || "Penilaian gagal dihapus.");
    }
  };

  const handleFill = (column, value, overwrite) => {
    students.forEach((student) => {
      const current = valueOf(student.student_id, column);
      if (overwrite || isEmptyValue(current)) {
        draft.setCell(student.student_id, column.key, value, originalOf(student.student_id, column));
      }
    });
  };

  const handleImport = async ({ parsed, newMeta }) => {
    const columns = parsed.fields
      .map((field) => {
        const scores = parsed.matches
          .filter((match) => match.values[field.key] != null)
          .map((match) => ({ student_id: match.student.student_id, score: match.values[field.key] }));
        if (!scores.length) return null;
        if (field.isNew) {
          return {
            date: newMeta[field.key]?.date?.format("YYYY-MM-DD"),
            chapter_id: newMeta[field.key]?.chapterId || null,
            scores,
          };
        }
        return { type: field.existing.type, scores };
      })
      .filter(Boolean);
    await submitColumns(columns);
    await refetch();
  };

  const tableColumns = [
    {
      title: <ColTitle>No</ColTitle>,
      key: "no",
      width: 52,
      align: "center",
      render: (_, __, index) => <Text type='secondary'>{index + 1}</Text>,
    },
    {
      title: <ColTitle>Siswa</ColTitle>,
      key: "student",
      fixed: "left",
      width: isMobile ? 150 : 230,
      render: (_, record) => <StudentCell name={record.full_name} nis={record.nis} />,
    },
    ...visibleColumns.map((column, colIndex) => ({
      title: (
        <ColumnHeader
          column={column}
          onDelete={() => handleDeleteColumn(column)}
          onFill={(value, overwrite) => handleFill(column, value, overwrite)}
        />
      ),
      key: column.key,
      width: 128,
      align: "center",
      onHeaderCell: () => ({
        style: column.isNew ? { background: museColors.primarySoft } : undefined,
      }),
      render: (_, record, rowIndex) => (
        <ScoreInput
          gridId={kind}
          colIndex={colIndex}
          rowIndex={rowIndex}
          kkm={kkm}
          label={`${record.full_name}, ${column.chapterTitle} ${column.whenLabel}`}
          value={valueOf(record.student_id, column)}
          changed={draft.has(record.student_id, column.key)}
          onChange={(value) =>
            draft.setCell(record.student_id, column.key, value, originalOf(record.student_id, column))
          }
        />
      ),
    })),
    {
      title: <ColTitle>Rata-rata</ColTitle>,
      key: "average",
      width: 104,
      align: "center",
      render: (_, record) => {
        const average = averageOf(visibleColumns.map((column) => valueOf(record.student_id, column)));
        const below = kkm && average != null && average < kkm;
        return (
          <Text strong style={{ color: below ? museColors.danger : museColors.text }}>
            {formatAverage(average)}
          </Text>
        );
      },
    },
  ];

  const renderBody = () => {
    if (isLoading) return <Skeleton active paragraph={{ rows: 8 }} style={{ padding: 16 }} />;
    if (error) {
      return (
        <div style={{ padding: 16 }}>
          <Alert
            type='error'
            showIcon
            title={`Data ${meta.noun} gagal dimuat`}
            description={error?.data?.message}
            action={<Button size='small' onClick={refetch}>Coba lagi</Button>}
          />
        </div>
      );
    }
    if (!students.length) {
      return <Empty style={{ padding: 32 }} description='Belum ada siswa terdaftar di kelas ini pada periode aktif.' />;
    }
    if (!allColumns.length) {
      return (
        <Empty style={{ padding: 32 }} description={`Belum ada ${meta.noun}. Tambah penilaian untuk mulai mengisi, atau impor dari Excel.`}>
          <Flex gap={8} justify='center' wrap>
            <Button type='primary' icon={<Plus size={16} />} onClick={() => setColumnModal({ mode: "input" })}>
              Tambah Penilaian
            </Button>
            <Button icon={<FileSpreadsheet size={16} />} onClick={() => setImportOpen(true)}>
              Impor Excel
            </Button>
          </Flex>
        </Empty>
      );
    }
    if (!visibleColumns.length) {
      return <Empty style={{ padding: 32 }} description='Tidak ada penilaian pada filter ini.' />;
    }
    return (
      <Table
        rowKey='student_id'
        columns={tableColumns}
        dataSource={students}
        pagination={false}
        loading={isFetching && !isLoading}
        scroll={{ x: "max-content", y: isMobile ? undefined : "calc(100vh - 340px)" }}
        size='middle'
      />
    );
  };

  return (
    <Flex vertical gap={16} style={{ minWidth: 0 }}>
      <MuseCard styles={{ body: { padding: isMobile ? 12 : 16 } }}>
        <Flex justify='space-between' align='center' gap={12} wrap>
          <CardTitle
            icon={<ClipboardList size={16} />}
            title={`Nilai ${meta.label}`}
            description={`${savedColumns.length} penilaian · ${students.length} siswa${kkm ? ` · KKM ${kkm}` : ""}`}
          />
          <Flex gap={8} wrap style={{ width: isMobile ? "100%" : "auto" }}>
            <Button
              icon={<Plus size={16} />}
              onClick={() => setColumnModal({ mode: "input" })}
              style={isMobile ? { flex: "1 1 45%" } : undefined}
            >
              Tambah Penilaian
            </Button>
            <Button
              icon={<RefreshCw size={16} />}
              onClick={() => setColumnModal({ mode: "sync" })}
              style={isMobile ? { flex: "1 1 45%" } : undefined}
            >
              Ambil dari Ujian
            </Button>
            <Button
              icon={<FileSpreadsheet size={16} />}
              onClick={() => setImportOpen(true)}
              style={isMobile ? { flex: "1 1 45%" } : undefined}
            >
              Impor Excel
            </Button>
            <Button
              type='primary'
              icon={<Save size={16} />}
              loading={isSaving}
              disabled={!draft.count}
              onClick={handleSave}
              style={isMobile ? { flex: "1 1 45%" } : undefined}
            >
              {draft.count ? `Simpan (${draft.count})` : "Simpan"}
            </Button>
          </Flex>
        </Flex>
        {allColumns.length ? (
          <Flex gap={8} wrap style={{ marginTop: 12 }}>
            <Select
              value={monthFilter}
              onChange={setMonthFilter}
              options={monthOptions}
              style={{ width: isMobile ? "calc(50% - 4px)" : 180 }}
              aria-label='Filter bulan'
            />
            <Select
              value={chapterFilter}
              onChange={setChapterFilter}
              options={chapterOptions}
              showSearch
              optionFilterProp='label'
              style={{ width: isMobile ? "calc(50% - 4px)" : 240 }}
              aria-label='Filter bab'
            />
          </Flex>
        ) : null}
      </MuseCard>

      <UnsavedAlert count={draft.count} saving={isSaving} onSave={handleSave} onDiscard={handleDiscard} />

      <MuseCard flush>{renderBody()}</MuseCard>

      <Text type='secondary' style={{ fontSize: 12 }}>
        Tips: tekan Enter untuk pindah ke siswa berikutnya. Kosongkan sel lalu simpan untuk menghapus nilai siswa itu.
      </Text>

      <AddColumnModal
        open={Boolean(columnModal)}
        kind={kind}
        mode={columnModal?.mode}
        chapters={chapters}
        onCancel={() => setColumnModal(null)}
        onConfirm={handleAddColumn}
      />

      <SyncFormativeFromExamModal
        open={Boolean(syncContext)}
        onClose={() => setSyncContext(null)}
        targetType={kind}
        subjectId={subject?.id}
        classId={classId}
        month={syncContext?.monthName}
        semester={syncContext?.semester}
        chapterId={isFormative ? syncContext?.chapterId : undefined}
        recordedAt={syncContext?.date || null}
        onSynced={async () => {
          setSyncContext(null);
          await refetch();
        }}
      />

      <GradingImportDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        kind={kind}
        subjectName={subject?.name}
        className={className}
        periodName={periodName}
        students={students}
        columns={savedColumns}
        chapters={chapters}
        getValue={(studentId, key) => savedValues[studentId]?.[key]}
        onSubmit={handleImport}
      />
    </Flex>
  );
};

export default ScoreGridPanel;
