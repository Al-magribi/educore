import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  App,
  Button,
  DatePicker,
  Empty,
  Flex,
  Grid,
  Input,
  Skeleton,
  Table,
  Tag,
  Typography,
} from "antd";
import dayjs from "dayjs";
import { FileSpreadsheet, Save, Smile } from "lucide-react";

import { CardTitle, MuseCard } from "../../../../../../components/ui/muse";
import { museColors } from "../../../../../../config/theme";
import {
  useGetGradingAttitudeQuery,
  useSubmitGradingAttitudeMutation,
} from "../../../../../../service/lms/ApiGrading";
import {
  ATTITUDE_ASPECTS,
  averageOf,
  formatAverage,
  isEmptyValue,
  monthNameOf,
  semesterOfMonth,
  useCellDraft,
} from "../gradingUtils";
import {
  FillColumnButton,
  ScoreInput,
  StudentCell,
  UnsavedAlert,
  ColTitle,
} from "./GradeParts";
import GradingImportDrawer from "./GradingImportDrawer";

const { Text } = Typography;
const NOTE = "teacher_note";

const AttitudePanel = ({ subject, classId, className, periodName, onDirtyChange, confirmDiscard }) => {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const [month, setMonth] = useState(() => dayjs().format("YYYY-MM"));
  const [importOpen, setImportOpen] = useState(false);
  const monthName = monthNameOf(month);
  const semester = semesterOfMonth(dayjs(month, "YYYY-MM").month() + 1);
  const contextLabel = `${monthName} ${dayjs(month, "YYYY-MM").year()} (Semester ${semester})`;

  const { data, isLoading, isFetching, error, refetch } = useGetGradingAttitudeQuery(
    { subjectId: subject?.id, classId, month: monthName, semester },
    { skip: !subject?.id || !classId || !monthName },
  );
  const [submitAttitude, { isLoading: isSaving }] = useSubmitGradingAttitudeMutation();
  const draft = useCellDraft();

  useEffect(() => {
    onDirtyChange?.(draft.count);
  }, [draft.count, onDirtyChange]);

  const students = useMemo(() => data?.data?.students || [], [data]);
  const saved = useMemo(() => {
    const map = {};
    students.forEach((student) => {
      map[student.student_id] = student.has_record
        ? {
            kinerja: student.kinerja,
            kedisiplinan: student.kedisiplinan,
            keaktifan: student.keaktifan,
            percaya_diri: student.percaya_diri,
            [NOTE]: student.teacher_note || "",
          }
        : {};
    });
    return map;
  }, [students]);
  const filledCount = students.filter((student) => student.has_record).length;

  const originalOf = (studentId, key) =>
    saved[studentId]?.[key] ?? (key === NOTE ? "" : null);
  const valueOf = (studentId, key) => draft.get(studentId, key, originalOf(studentId, key));

  const buildItem = (studentId, values) => ({
    student_id: studentId,
    ...Object.fromEntries(ATTITUDE_ASPECTS.map(({ key }) => [key, values[key] ?? null])),
    teacher_note: values[NOTE] || "",
  });

  const submitItems = async (items) => {
    await submitAttitude({
      subject_id: subject.id,
      class_id: classId,
      month: monthName,
      semester,
      items,
    }).unwrap();
    message.success(`Nilai sikap ${monthName} tersimpan untuk ${items.length} siswa.`);
  };

  const handleSave = async () => {
    const items = Object.keys(draft.draft).map((studentId) => {
      const id = Number(studentId);
      const values = {};
      [...ATTITUDE_ASPECTS.map((aspect) => aspect.key), NOTE].forEach((key) => {
        values[key] = valueOf(id, key);
      });
      return buildItem(id, values);
    });
    if (!items.length) return;
    try {
      await submitItems(items);
      await refetch();
      draft.reset();
    } catch (err) {
      message.error(err?.data?.message || "Nilai sikap gagal disimpan. Coba lagi.");
    }
  };

  const handleImport = async ({ parsed }) => {
    const items = parsed.matches
      .filter(({ values }) => Object.keys(values).length)
      .map(({ student, values }) => {
      const merged = {};
      [...ATTITUDE_ASPECTS.map((aspect) => aspect.key), NOTE].forEach((key) => {
        merged[key] = values[key] ?? originalOf(student.student_id, key);
      });
      return buildItem(student.student_id, merged);
    });
    await submitItems(items);
    await refetch();
  };

  const handleFill = (key, value, overwrite) => {
    students.forEach((student) => {
      if (overwrite || isEmptyValue(valueOf(student.student_id, key))) {
        draft.setCell(student.student_id, key, value, originalOf(student.student_id, key));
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
      fixed: "left",
      width: isMobile ? 150 : 230,
      render: (_, record) => (
        <Flex vertical gap={2}>
          <StudentCell name={record.full_name} nis={record.nis} />
          {!record.has_record && !draft.draft[record.student_id] ? (
            <Tag style={{ margin: 0, width: "fit-content" }}>Belum dinilai</Tag>
          ) : null}
        </Flex>
      ),
    },
    ...ATTITUDE_ASPECTS.map((aspect, colIndex) => ({
      title: (
        <Flex align='center' justify='center' gap={2}>
          {<ColTitle>{aspect.label}</ColTitle>}
          <FillColumnButton label={aspect.label} onFill={(value, overwrite) => handleFill(aspect.key, value, overwrite)} />
        </Flex>
      ),
      key: aspect.key,
      width: 140,
      align: "center",
      render: (_, record, rowIndex) => (
        <ScoreInput
          gridId='attitude'
          colIndex={colIndex}
          rowIndex={rowIndex}
          label={`${record.full_name}, ${aspect.label}`}
          value={valueOf(record.student_id, aspect.key)}
          changed={draft.has(record.student_id, aspect.key)}
          onChange={(value) =>
            draft.setCell(record.student_id, aspect.key, value, originalOf(record.student_id, aspect.key))
          }
        />
      ),
    })),
    {
      title: <ColTitle>Rata-rata</ColTitle>,
      key: "average",
      width: 104,
      align: "center",
      render: (_, record) => (
        <Text strong>
          {formatAverage(averageOf(ATTITUDE_ASPECTS.map((aspect) => valueOf(record.student_id, aspect.key))))}
        </Text>
      ),
    },
    {
      title: <ColTitle>Catatan Guru</ColTitle>,
      key: NOTE,
      width: 260,
      render: (_, record) => (
        <Input
          aria-label={`Catatan untuk ${record.full_name}`}
          placeholder='Opsional'
          value={valueOf(record.student_id, NOTE)}
          onChange={(event) =>
            draft.setCell(record.student_id, NOTE, event.target.value, originalOf(record.student_id, NOTE))
          }
          style={{
            fontWeight: 400,
            background: draft.has(record.student_id, NOTE) ? museColors.primarySoft : undefined,
          }}
        />
      ),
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
            title='Nilai sikap gagal dimuat'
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
            icon={<Smile size={16} />}
            title='Nilai Sikap Bulanan'
            description={`${filledCount}/${students.length} siswa sudah dinilai untuk ${contextLabel}`}
          />
          <Flex gap={8} wrap style={{ width: isMobile ? "100%" : "auto" }}>
            <DatePicker
              picker='month'
              format='MMMM YYYY'
              allowClear={false}
              value={dayjs(month, "YYYY-MM")}
              onChange={(value) => {
                if (!value) return;
                confirmDiscard(draft.count, () => {
                  draft.reset();
                  setMonth(value.format("YYYY-MM"));
                });
              }}
              aria-label='Bulan penilaian sikap'
              style={{ flex: isMobile ? "1 1 100%" : "0 0 180px" }}
            />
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
      </MuseCard>

      <UnsavedAlert count={draft.count} saving={isSaving} onSave={handleSave} onDiscard={draft.reset} />

      <MuseCard flush>{renderBody()}</MuseCard>

      <Text type='secondary' style={{ fontSize: 12 }}>
        Tips: tekan Enter untuk pindah ke siswa berikutnya. Kosongkan semua aspek dan catatan lalu simpan untuk menghapus nilai sikap siswa itu.
      </Text>

      <GradingImportDrawer
        open={importOpen}
        onClose={() => setImportOpen(false)}
        kind='attitude'
        subjectName={subject?.name}
        className={className}
        periodName={periodName}
        contextLabel={contextLabel}
        students={students}
        getValue={(studentId, key) => originalOf(studentId, key)}
        onSubmit={handleImport}
      />
    </Flex>
  );
};

export default AttitudePanel;
