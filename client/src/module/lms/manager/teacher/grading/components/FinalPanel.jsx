import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  App,
  Button,
  Empty,
  Flex,
  Grid,
  Popconfirm,
  Segmented,
  Skeleton,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { Award, FileSpreadsheet, RefreshCw, Save, Trash2 } from "lucide-react";

import { CardTitle, MuseCard } from "../../../../../../components/ui/muse";
import {
  useDeleteGradingFinalMutation,
  useGetGradingFinalQuery,
  useSubmitGradingFinalMutation,
} from "../../../../../../service/lms/ApiGrading";
import { isEmptyValue, semesterOfMonth, useCellDraft } from "../gradingUtils";
import { FillColumnButton, ScoreInput, StudentCell, UnsavedAlert, ColTitle } from "./GradeParts";
import GradingImportDrawer from "./GradingImportDrawer";
import SyncFormativeFromExamModal from "./SyncFormativeFromExamModal";

const { Text } = Typography;
const KEY = "final";

const FinalPanel = ({ subject, classId, className, periodName, onDirtyChange, confirmDiscard }) => {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const kkm = subject?.kkm ? Number(subject.kkm) : null;
  const [semester, setSemester] = useState(() => semesterOfMonth(dayjs().month() + 1));
  const [importOpen, setImportOpen] = useState(false);
  const [syncOpen, setSyncOpen] = useState(false);
  const contextLabel = `Semester ${semester}`;

  const { data, isLoading, isFetching, error, refetch } = useGetGradingFinalQuery(
    { subjectId: subject?.id, classId, semester },
    { skip: !subject?.id || !classId },
  );
  const [submitFinal, { isLoading: isSaving }] = useSubmitGradingFinalMutation();
  const [deleteFinal, { isLoading: isDeleting }] = useDeleteGradingFinalMutation();
  const draft = useCellDraft();

  useEffect(() => {
    onDirtyChange?.(draft.count);
  }, [draft.count, onDirtyChange]);

  const students = useMemo(() => data?.data?.students || [], [data]);
  const savedMap = useMemo(
    () => Object.fromEntries(students.map((student) => [student.student_id, student.final_grade ?? null])),
    [students],
  );
  const filledCount = students.filter((student) => student.final_grade != null).length;
  const originalOf = (studentId) => savedMap[studentId] ?? null;
  const valueOf = (studentId) => draft.get(studentId, KEY, originalOf(studentId));

  const submitItems = async (items) => {
    await submitFinal({ subject_id: subject.id, class_id: classId, semester, items }).unwrap();
    message.success(`Nilai akhir semester ${semester} tersimpan untuk ${items.length} siswa.`);
  };

  const handleSave = async () => {
    const items = Object.keys(draft.draft).map((studentId) => ({
      student_id: Number(studentId),
      final_grade: valueOf(Number(studentId)),
    }));
    if (!items.length) return;
    try {
      await submitItems(items);
      await refetch();
      draft.reset();
    } catch (err) {
      message.error(err?.data?.message || "Nilai akhir gagal disimpan. Coba lagi.");
    }
  };

  const handleImport = async ({ parsed }) => {
    const items = parsed.matches
      .filter((match) => match.values[KEY] != null)
      .map((match) => ({ student_id: match.student.student_id, final_grade: match.values[KEY] }));
    await submitItems(items);
    await refetch();
  };

  const handleDeleteAll = async () => {
    try {
      await deleteFinal({ subject_id: subject.id, class_id: classId, semester }).unwrap();
      draft.reset();
      message.success(`Semua nilai akhir semester ${semester} di kelas ${className || "ini"} dihapus.`);
    } catch (err) {
      message.error(err?.data?.message || "Nilai akhir gagal dihapus.");
    }
  };

  const handleFill = (value, overwrite) => {
    students.forEach((student) => {
      if (overwrite || isEmptyValue(valueOf(student.student_id))) {
        draft.setCell(student.student_id, KEY, value, originalOf(student.student_id));
      }
    });
  };

  const columns = [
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
      render: (_, record) => <StudentCell name={record.full_name} nis={record.nis} />,
    },
    {
      title: (
        <Flex align='center' justify='center' gap={2}>
          {<ColTitle>Nilai Akhir</ColTitle>}
          <FillColumnButton label='Nilai Akhir' onFill={handleFill} />
        </Flex>
      ),
      key: KEY,
      width: 150,
      align: "center",
      render: (_, record, rowIndex) => (
        <ScoreInput
          gridId='final'
          colIndex={0}
          rowIndex={rowIndex}
          kkm={kkm}
          width={88}
          label={`Nilai akhir ${record.full_name}`}
          value={valueOf(record.student_id)}
          changed={draft.has(record.student_id, KEY)}
          onChange={(value) => draft.setCell(record.student_id, KEY, value, originalOf(record.student_id))}
        />
      ),
    },
    {
      title: <ColTitle>Keterangan</ColTitle>,
      key: "status",
      width: 140,
      responsive: ["sm"],
      render: (_, record) => {
        const value = valueOf(record.student_id);
        if (isEmptyValue(value)) return <Text type='secondary'>Belum diisi</Text>;
        if (!kkm) return <Text type='secondary'>-</Text>;
        return Number(value) >= kkm ? <Tag color='green'>Tuntas</Tag> : <Tag color='red'>Belum tuntas</Tag>;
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
            title='Nilai akhir gagal dimuat'
            description={error?.data?.message}
            action={<Button size='small' onClick={refetch}>Coba lagi</Button>}
          />
        </div>
      );
    }
    if (!students.length) {
      return <Empty style={{ padding: 32 }} description='Belum ada siswa terdaftar di kelas ini pada periode aktif.' />;
    }
    return (
      <Table
        rowKey='student_id'
        columns={columns}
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
            icon={<Award size={16} />}
            title='Nilai Akhir (Ujian Akhir Semester)'
            description={`${filledCount}/${students.length} siswa terisi${kkm ? ` · KKM ${kkm}` : ""}`}
          />
          <Segmented
            value={semester}
            onChange={(value) =>
              confirmDiscard(draft.count, () => {
                draft.reset();
                setSemester(value);
              })
            }
            options={[
              { value: 1, label: "Semester 1" },
              { value: 2, label: "Semester 2" },
            ]}
          />
        </Flex>
        <Flex gap={8} wrap justify='flex-end' style={{ marginTop: 12 }}>
          <Button icon={<RefreshCw size={16} />} onClick={() => setSyncOpen(true)} style={isMobile ? { flex: "1 1 45%" } : undefined}>
            Ambil dari Ujian
          </Button>
          <Button icon={<FileSpreadsheet size={16} />} onClick={() => setImportOpen(true)} style={isMobile ? { flex: "1 1 45%" } : undefined}>
            Impor Excel
          </Button>
          <Popconfirm
            title={`Hapus semua nilai akhir semester ${semester}?`}
            description={`Nilai akhir ${filledCount} siswa di kelas ${className || "ini"} akan dihapus.`}
            okText='Hapus'
            okButtonProps={{ danger: true }}
            cancelText='Batal'
            onConfirm={handleDeleteAll}
            disabled={!filledCount}
          >
            <Button danger icon={<Trash2 size={16} />} loading={isDeleting} disabled={!filledCount} style={isMobile ? { flex: "1 1 45%" } : undefined}>
              Hapus Semua
            </Button>
          </Popconfirm>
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
      </MuseCard>

      <UnsavedAlert count={draft.count} saving={isSaving} onSave={handleSave} onDiscard={draft.reset} />

      <MuseCard flush>{renderBody()}</MuseCard>

      <SyncFormativeFromExamModal
        open={syncOpen}
        onClose={() => setSyncOpen(false)}
        targetType='final'
        subjectId={subject?.id}
        classId={classId}
        semester={semester}
        onSynced={async () => {
          setSyncOpen(false);
          await refetch();
        }}
      />

      <GradingImportDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        kind='final'
        subjectName={subject?.name}
        className={className}
        periodName={periodName}
        contextLabel={contextLabel}
        students={students}
        getValue={(studentId) => originalOf(studentId)}
        onSubmit={handleImport}
      />
    </Flex>
  );
};

export default FinalPanel;
