import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import { App, Empty, Flex, Grid, Select, Skeleton, Tabs, Tag, Typography } from "antd";
import { Award, ClipboardCheck, FileCheck, Smile } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { MuseCard } from "../../../../../components/ui/muse";
import {
  useGetGradingClassesQuery,
  useGetGradingMetaQuery,
} from "../../../../../service/lms/ApiGrading";
import { useGetChaptersQuery } from "../../../../../service/lms/ApiLms";

const AttitudePanel = lazy(() => import("./components/AttitudePanel"));
const ScoreGridPanel = lazy(() => import("./components/ScoreGridPanel"));
const FinalPanel = lazy(() => import("./components/FinalPanel"));

const { Text } = Typography;

const SECTIONS = [
  { key: "sikap", label: "Sikap", icon: <Smile size={14} /> },
  { key: "formatif", label: "Formatif", icon: <ClipboardCheck size={14} /> },
  { key: "sumatif", label: "Sumatif", icon: <FileCheck size={14} /> },
  { key: "akhir", label: "Nilai Akhir", icon: <Award size={14} /> },
];

/**
 * Penilaian guru per mapel: Sikap (bulanan), Formatif & Sumatif (per penilaian),
 * Nilai Akhir (per semester). Bagian aktif disimpan di `?sub=`.
 * Tiap bagian menyimpan perubahan sendiri; berpindah kelas/bagian saat ada
 * perubahan yang belum disimpan selalu dikonfirmasi.
 */
const Grading = ({ subject }) => {
  const { modal } = App.useApp();
  const screens = Grid.useBreakpoint();
  const isMobile = !screens.md;
  const [searchParams, setSearchParams] = useSearchParams();
  const sub = SECTIONS.some((item) => item.key === searchParams.get("sub"))
    ? searchParams.get("sub")
    : "sikap";
  const [selectedClassId, setClassId] = useState(null);
  const [dirtyCount, setDirtyCount] = useState(0);

  const { data: metaRes } = useGetGradingMetaQuery();
  const periodName = metaRes?.data?.activePeriode?.name || "";
  const { data: classRes, isLoading: isClassLoading } = useGetGradingClassesQuery(
    { subjectId: subject?.id },
    { skip: !subject?.id },
  );
  const classes = useMemo(() => classRes?.data || [], [classRes]);
  const classId = classes.some((item) => String(item.id) === String(selectedClassId))
    ? selectedClassId
    : (classes[0]?.id ?? null);
  const { data: chapterRes } = useGetChaptersQuery(
    { subjectId: subject?.id, classId },
    { skip: !subject?.id || !classId },
  );
  const chapters = chapterRes?.data || [];
  const className = classes.find((item) => String(item.id) === String(classId))?.name || "";

  useEffect(() => {
    if (!dirtyCount) return undefined;
    const warn = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirtyCount]);

  const confirmDiscard = useCallback(
    (count, action) => {
      if (!count) {
        action();
        return;
      }
      modal.confirm({
        title: "Buang perubahan yang belum disimpan?",
        content: `${count} nilai yang Anda ubah belum disimpan dan akan hilang.`,
        okText: "Buang perubahan",
        okButtonProps: { danger: true },
        cancelText: "Kembali",
        onOk: action,
      });
    },
    [modal],
  );

  const switchTo = (next) =>
    confirmDiscard(dirtyCount, () => {
      setDirtyCount(0);
      next();
    });

  const panelProps = {
    subject,
    classId,
    className,
    periodName,
    chapters,
    onDirtyChange: setDirtyCount,
    confirmDiscard,
  };

  const renderPanel = () => {
    const key = `${sub}-${classId}`;
    if (sub === "formatif") return <ScoreGridPanel key={key} kind='formative' {...panelProps} />;
    if (sub === "sumatif") return <ScoreGridPanel key={key} kind='summative' {...panelProps} />;
    if (sub === "akhir") return <FinalPanel key={key} {...panelProps} />;
    return <AttitudePanel key={key} {...panelProps} />;
  };

  if (!isClassLoading && !classes.length) {
    return (
      <MuseCard>
        <Empty description='Anda belum ditugaskan mengajar mapel ini di kelas mana pun. Hubungi admin satuan untuk mengatur pembagian mengajar.' />
      </MuseCard>
    );
  }

  return (
    <Flex vertical gap={16} style={{ width: "100%", minWidth: 0 }}>
      <MuseCard styles={{ body: { padding: isMobile ? 12 : "8px 16px" } }}>
        <Flex justify='space-between' align='center' gap={12} wrap>
          <Tabs
            activeKey={sub}
            size={isMobile ? "small" : "middle"}
            onChange={(next) =>
              switchTo(() =>
                setSearchParams(
                  (prev) => {
                    const params = new URLSearchParams(prev);
                    params.set("sub", next);
                    return params;
                  },
                  { replace: true },
                ),
              )
            }
            items={SECTIONS.map((item) => ({
              key: item.key,
              label: (
                <Flex align='center' gap={6} style={{ whiteSpace: "nowrap" }}>
                  {item.icon}
                  {item.label}
                </Flex>
              ),
            }))}
            style={{ marginBottom: -16, minWidth: 0, maxWidth: "100%" }}
          />
          <Flex align='center' gap={8} wrap style={{ width: isMobile ? "100%" : "auto" }}>
            {periodName ? <Tag color='green' style={{ margin: 0 }}>{periodName}</Tag> : null}
            <Text type='secondary'>Kelas</Text>
            <Select
              value={classId}
              loading={isClassLoading}
              onChange={(value) => switchTo(() => setClassId(value))}
              options={classes.map((item) => ({ value: item.id, label: item.name }))}
              placeholder='Pilih kelas'
              aria-label='Pilih kelas'
              style={{ flex: isMobile ? 1 : undefined, minWidth: 160 }}
            />
          </Flex>
        </Flex>
      </MuseCard>

      {classId ? (
        <Suspense fallback={<Skeleton active paragraph={{ rows: 8 }} />}>{renderPanel()}</Suspense>
      ) : (
        <Skeleton active paragraph={{ rows: 8 }} />
      )}
    </Flex>
  );
};

export default Grading;
