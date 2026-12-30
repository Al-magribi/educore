import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  App,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Flex,
  Grid,
  Input,
  List,
  Select,
  Skeleton,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import {
  BookOpenText,
  Download,
  FileSpreadsheet,
  Medal,
  RefreshCcw,
  TrendingUp,
  Users,
} from "lucide-react";
import PageHeader from "../../../components/ui/PageHeader";
import {
  CardTitle,
  MuseCard,
  StatCard,
} from "../../../components/ui/muse";
import { museColors, museRadius } from "../../../config/theme";
import {
  useGetLegerOptionsQuery,
  useGetLegerQuery,
  useLazyGetLegerQuery,
} from "../../../service/lms/ApiLeger";
import {
  downloadAllLeger,
  downloadClassLeger,
  subjectLabel,
} from "./legerExcel";

const { Text } = Typography;

const defaultSemester = () => (new Date().getMonth() + 1 >= 7 ? 1 : 2);

const formatScore = (value) =>
  value === null || value === undefined
    ? "-"
    : Number(value).toLocaleString("id-ID", { maximumFractionDigits: 2 });

const ScoreText = ({ value, kkm, strong = false }) => {
  if (value === null || value === undefined) {
    return <Text type='secondary'>-</Text>;
  }
  const below = kkm !== null && kkm !== undefined && Number(value) < Number(kkm);
  return (
    <Text
      strong={strong}
      style={{ color: below ? museColors.danger : museColors.text }}
    >
      {formatScore(value)}
    </Text>
  );
};

const errorText = (error, fallback) => error?.data?.message || fallback;

const Leger = () => {
  const { message } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;

  const [periodeId, setPeriodeId] = useState();
  const [semester, setSemester] = useState(defaultSemester);
  const [classId, setClassId] = useState();
  const [search, setSearch] = useState("");
  const [detailStudent, setDetailStudent] = useState(null);
  const [downloadingAll, setDownloadingAll] = useState(false);

  const {
    data: optionsRes,
    isLoading: optionsLoading,
    error: optionsError,
  } = useGetLegerOptionsQuery({ periodeId });
  const options = optionsRes?.data;
  const classes = useMemo(() => options?.classes || [], [options]);
  const isHomeroomView = Boolean(options?.is_homeroom_view);
  const activePeriodeId = options?.periode?.id;

  // Pilih kelas pertama otomatis; reset bila kelas tidak ada di periode terpilih.
  useEffect(() => {
    if (!classes.length) {
      setClassId(undefined);
      return;
    }
    if (!classes.some((item) => item.id === classId)) {
      setClassId(classes[0].id);
    }
  }, [classes, classId]);

  const {
    data: legerRes,
    isFetching,
    isLoading,
    error,
    refetch,
  } = useGetLegerQuery(
    { classId, semester, periodeId: activePeriodeId },
    { skip: !classId || !activePeriodeId },
  );
  const [fetchLeger] = useLazyGetLegerQuery();

  const leger = legerRes?.data;
  const subjects = useMemo(() => leger?.subjects || [], [leger]);
  const students = useMemo(() => leger?.students || [], [leger]);
  const meta = leger?.meta;
  const unconfigured = subjects.filter((item) => !item.weighting.configured);

  const filteredStudents = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return students;
    return students.filter(
      (item) =>
        item.full_name?.toLowerCase().includes(keyword) ||
        String(item.nis || "").includes(keyword),
    );
  }, [students, search]);

  const handleDownload = () => {
    if (!leger) return;
    downloadClassLeger(leger);
    message.success(`Leger kelas ${meta.class_name} berhasil diunduh`);
  };

  const handleDownloadAll = async () => {
    setDownloadingAll(true);
    try {
      const results = [];
      for (const item of classes) {
        const res = await fetchLeger(
          { classId: item.id, semester, periodeId: activePeriodeId },
          true,
        ).unwrap();
        if (res?.data?.students?.length) results.push(res.data);
      }
      if (!results.length) {
        message.warning("Belum ada siswa di kelas mana pun pada periode ini");
        return;
      }
      downloadAllLeger(results, {
        periodeName: options?.periode?.name || "",
        semester,
      });
      message.success(`Leger ${results.length} kelas berhasil diunduh`);
    } catch (err) {
      message.error(errorText(err, "Leger semua kelas gagal diunduh"));
    } finally {
      setDownloadingAll(false);
    }
  };

  const columns = useMemo(
    () => [
      {
        title: "NO",
        key: "no",
        width: 56,
        align: "center",
        fixed: "left",
        render: (_, __, index) => index + 1,
      },
      {
        title: "NAMA SISWA",
        dataIndex: "full_name",
        width: 240,
        fixed: "left",
        render: (value, record) => (
          <Button
            type='link'
            onClick={() => setDetailStudent(record)}
            style={{ padding: 0, height: "auto", textAlign: "left" }}
          >
            <div style={{ whiteSpace: "normal" }}>
              <Text strong>{value}</Text>
              <Text
                type='secondary'
                style={{ display: "block", fontSize: 12, fontWeight: 400 }}
              >
                NIS {record.nis || "-"}
              </Text>
            </div>
          </Button>
        ),
      },
      ...subjects.map((subject) => ({
        title: (
          <Tooltip
            title={`${subject.subject_name}${
              subject.teacher_name ? ` · ${subject.teacher_name}` : ""
            }${subject.weighting.configured ? "" : " · bobot belum diatur"}`}
          >
            <span
              style={{
                display: "block",
                whiteSpace: "normal",
                lineHeight: 1.3,
                color: subject.weighting.configured
                  ? undefined
                  : museColors.accent,
              }}
            >
              {subjectLabel(subject).toUpperCase()}
            </span>
          </Tooltip>
        ),
        key: `s-${subject.subject_id}`,
        width: 120,
        align: "center",
        render: (_, record) => (
          <ScoreText
            value={record.scores?.[subject.subject_id]?.report_grade}
            kkm={subject.kkm}
          />
        ),
      })),
      {
        title: "JUMLAH",
        dataIndex: "total",
        width: 96,
        align: "center",
        render: (value) => formatScore(value),
      },
      {
        title: "RATA-RATA",
        dataIndex: "average",
        width: 110,
        align: "center",
        sorter: (a, b) => (a.average ?? -1) - (b.average ?? -1),
        render: (value) => <ScoreText value={value} strong />,
      },
      {
        title: "PERINGKAT",
        dataIndex: "rank",
        width: 110,
        align: "center",
        fixed: screens.lg ? "right" : undefined,
        sorter: (a, b) => (a.rank ?? 9999) - (b.rank ?? 9999),
        render: (value) =>
          value ? (
            <Tag color={value <= 3 ? "gold" : "default"} style={{ margin: 0 }}>
              {value}
            </Tag>
          ) : (
            "-"
          ),
      },
    ],
    [subjects, screens.lg],
  );

  const tableSummary = () =>
    subjects.length ? (
      <Table.Summary fixed>
        <Table.Summary.Row>
          <Table.Summary.Cell index={0} colSpan={2}>
            <Text strong>Rata-rata Kelas</Text>
          </Table.Summary.Cell>
          {subjects.map((subject, index) => (
            <Table.Summary.Cell
              key={subject.subject_id}
              index={index + 2}
              align='center'
            >
              <ScoreText value={subject.average} kkm={subject.kkm} strong />
            </Table.Summary.Cell>
          ))}
          <Table.Summary.Cell index={subjects.length + 2} />
          <Table.Summary.Cell index={subjects.length + 3} align='center'>
            <ScoreText value={meta?.class_average} strong />
          </Table.Summary.Cell>
          <Table.Summary.Cell index={subjects.length + 4} />
        </Table.Summary.Row>
      </Table.Summary>
    ) : null;

  const renderContent = () => {
    if (optionsLoading) return <Skeleton active paragraph={{ rows: 6 }} />;
    if (optionsError) {
      return (
        <Alert
          type='error'
          showIcon
          title={errorText(optionsError, "Data leger gagal dimuat.")}
        />
      );
    }
    if (!options?.periode) {
      return (
        <MuseCard>
          <Empty description='Periode aktif belum diatur. Hubungi admin satuan untuk mengaktifkan periode.' />
        </MuseCard>
      );
    }
    if (!classes.length) {
      return (
        <MuseCard>
          <Empty
            description={
              isHomeroomView
                ? "Anda belum ditetapkan sebagai wali kelas pada periode ini."
                : "Belum ada kelas di satuan ini. Tambahkan kelas di Data Pokok."
            }
          />
        </MuseCard>
      );
    }
    if (error) {
      return (
        <MuseCard>
          <Alert
            type='error'
            showIcon
            title={errorText(error, "Leger gagal dimuat.")}
          />
        </MuseCard>
      );
    }
    if (isLoading || !leger) {
      return (
        <MuseCard>
          <Skeleton active paragraph={{ rows: 8 }} />
        </MuseCard>
      );
    }

    const emptyText = !students.length
      ? "Belum ada siswa terdaftar di kelas ini pada periode terpilih."
      : !subjects.length
        ? "Belum ada mata pelajaran yang diampu di kelas ini. Atur pengampu di menu Mata Pelajaran."
        : "Tidak ada siswa yang cocok dengan pencarian.";

    return (
      <>
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: isMobile ? 16 : 24,
          }}
        >
          <StatCard
            title='Jumlah Siswa'
            value={meta.total_students}
            icon={<Users size={24} />}
          />
          <StatCard
            title='Mata Pelajaran'
            value={meta.total_subjects}
            note={
              unconfigured.length
                ? `${unconfigured.length} mapel bobotnya belum diatur`
                : undefined
            }
            icon={<BookOpenText size={24} />}
            tone='purple'
          />
          <StatCard
            title='Rata-rata Kelas'
            value={formatScore(meta.class_average)}
            icon={<TrendingUp size={24} />}
            tone='success'
          />
          <StatCard
            title='Wali Kelas'
            value={
              <span style={{ fontSize: 18 }}>
                {meta.homeroom_teacher || "-"}
              </span>
            }
            icon={<Medal size={24} />}
            tone='warning'
          />
        </div>

        {unconfigured.length ? (
          <Alert
            type='warning'
            showIcon
            title='Sebagian nilai rapor belum bisa dihitung'
            description={`Bobot nilai rapor belum diatur oleh guru pengampu untuk: ${unconfigured
              .map((item) => item.subject_name)
              .join(", ")}. Guru dapat mengaturnya di Mata Pelajaran > Rekap > Nilai Raport.`}
          />
        ) : null}

        <MuseCard
          flush
          title={
            <CardTitle
              title={`Leger ${meta.class_name}`}
              description={`${meta.periode_name} · Semester ${meta.semester} · nilai merah di bawah KKM`}
            />
          }
          extra={
            !isMobile ? (
              <Input.Search
                allowClear
                placeholder='Cari nama atau NIS'
                onChange={(e) => setSearch(e.target.value)}
                style={{ width: 240 }}
              />
            ) : null
          }
        >
          {isMobile ? (
            <div style={{ padding: 16 }}>
              <Input.Search
                allowClear
                placeholder='Cari nama atau NIS'
                onChange={(e) => setSearch(e.target.value)}
                style={{ marginBottom: 12 }}
              />
              <List
                loading={isFetching}
                dataSource={filteredStudents}
                locale={{ emptyText: <Empty description={emptyText} /> }}
                renderItem={(item, index) => (
                  <List.Item
                    onClick={() => setDetailStudent(item)}
                    style={{
                      border: `1px solid ${museColors.divider}`,
                      borderRadius: museRadius.item,
                      padding: 12,
                      marginBottom: 8,
                      cursor: "pointer",
                    }}
                  >
                    <Flex justify='space-between' align='center' gap={8} style={{ width: "100%" }}>
                      <div style={{ minWidth: 0 }}>
                        <Text strong ellipsis style={{ display: "block" }}>
                          {index + 1}. {item.full_name}
                        </Text>
                        <Text type='secondary' style={{ fontSize: 12 }}>
                          NIS {item.nis || "-"} · {item.graded_subjects}/
                          {subjects.length} mapel
                        </Text>
                      </div>
                      <Flex vertical align='flex-end' gap={4}>
                        <ScoreText value={item.average} strong />
                        {item.rank ? (
                          <Tag color={item.rank <= 3 ? "gold" : "default"} style={{ margin: 0 }}>
                            Peringkat {item.rank}
                          </Tag>
                        ) : null}
                      </Flex>
                    </Flex>
                  </List.Item>
                )}
              />
            </div>
          ) : (
            <Table
              rowKey='student_id'
              dataSource={filteredStudents}
              columns={columns}
              loading={isFetching}
              pagination={false}
              scroll={{ x: "max-content" }}
              sticky
              summary={filteredStudents.length ? tableSummary : undefined}
              locale={{ emptyText: <Empty description={emptyText} /> }}
            />
          )}
        </MuseCard>
      </>
    );
  };

  const detailScores = detailStudent
    ? subjects.map((subject) => ({
        ...subject,
        ...(detailStudent.scores?.[subject.subject_id] || {}),
      }))
    : [];

  return (
    <Flex vertical gap={24} style={{ width: "100%", minWidth: 0 }}>
      <PageHeader
        title='Leger Nilai Rapor'
        description={
          isHomeroomView
            ? "Rekap nilai rapor semua mata pelajaran untuk siswa di kelas perwalian Anda."
            : "Rekap nilai rapor semua mata pelajaran per kelas dan per siswa."
        }
        extra={
          <>
            <Tooltip title='Muat ulang'>
              <Button
                aria-label='Muat ulang leger'
                icon={<RefreshCcw size={16} />}
                onClick={refetch}
                disabled={!classId}
              />
            </Tooltip>
            {!isHomeroomView && classes.length > 1 ? (
              <Button
                icon={<FileSpreadsheet size={16} />}
                loading={downloadingAll}
                onClick={handleDownloadAll}
              >
                Unduh Semua Kelas
              </Button>
            ) : null}
            <Button
              type='primary'
              icon={<Download size={16} />}
              disabled={!students.length || isFetching}
              onClick={handleDownload}
            >
              Download Excel
            </Button>
          </>
        }
      />

      <MuseCard>
        <Flex gap={12} wrap='wrap'>
          <Select
            aria-label='Periode'
            value={activePeriodeId}
            onChange={(value) => {
              setPeriodeId(value);
              setClassId(undefined);
            }}
            loading={optionsLoading}
            style={{ width: isMobile ? "100%" : 220 }}
            placeholder='Periode'
            options={(options?.periodes || []).map((item) => ({
              value: item.id,
              label: item.is_active ? `${item.name} (aktif)` : item.name,
            }))}
          />
          <Select
            aria-label='Semester'
            value={semester}
            onChange={setSemester}
            style={{ width: isMobile ? "100%" : 160 }}
            options={[
              { value: 1, label: "Semester 1" },
              { value: 2, label: "Semester 2" },
            ]}
          />
          <Select
            aria-label='Kelas'
            value={classId}
            onChange={setClassId}
            disabled={isHomeroomView || !classes.length}
            loading={optionsLoading}
            style={{ width: isMobile ? "100%" : 240 }}
            placeholder='Pilih kelas'
            showSearch={{ optionFilterProp: "label" }}
            options={classes.map((item) => ({
              value: item.id,
              label: item.name,
            }))}
          />
        </Flex>
      </MuseCard>

      {renderContent()}

      <Drawer
        open={Boolean(detailStudent)}
        onClose={() => setDetailStudent(null)}
        width={isMobile ? "100%" : 640}
        title={
          <CardTitle
            title={detailStudent?.full_name}
            description={`NIS ${detailStudent?.nis || "-"} · ${meta?.class_name || ""} · Semester ${semester}`}
          />
        }
      >
        {detailStudent ? (
          <Flex vertical gap={16}>
            <Descriptions
              size='small'
              column={isMobile ? 1 : 3}
              bordered
              items={[
                { key: "total", label: "Jumlah", children: formatScore(detailStudent.total) },
                {
                  key: "avg",
                  label: "Rata-rata",
                  children: <ScoreText value={detailStudent.average} strong />,
                },
                { key: "rank", label: "Peringkat", children: detailStudent.rank || "-" },
              ]}
            />
            <Table
              rowKey='subject_id'
              size='small'
              pagination={false}
              scroll={{ x: "max-content" }}
              dataSource={detailScores}
              columns={[
                {
                  title: "MATA PELAJARAN",
                  dataIndex: "subject_name",
                  render: (value, record) => (
                    <div>
                      <Text strong>{value}</Text>
                      <Text type='secondary' style={{ display: "block", fontSize: 12 }}>
                        KKM {record.kkm ?? "-"}
                      </Text>
                    </div>
                  ),
                },
                { title: "FORMATIF", dataIndex: "formative_average", align: "center", render: formatScore },
                { title: "SUMATIF", dataIndex: "summative_average", align: "center", render: formatScore },
                { title: "AKHIR", dataIndex: "final_grade", align: "center", render: formatScore },
                {
                  title: "RAPOR",
                  dataIndex: "report_grade",
                  align: "center",
                  render: (value, record) =>
                    record.weighting?.configured ? (
                      <ScoreText value={value} kkm={record.kkm} strong />
                    ) : (
                      <Tooltip title='Bobot belum diatur guru pengampu'>
                        <Tag style={{ margin: 0 }}>Belum</Tag>
                      </Tooltip>
                    ),
                },
              ]}
            />
          </Flex>
        ) : null}
      </Drawer>
    </Flex>
  );
};

export default Leger;
