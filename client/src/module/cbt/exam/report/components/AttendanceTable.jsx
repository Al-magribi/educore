import React, { useMemo, useState } from "react";
import {
  Button,
  Card,
  Flex,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Tooltip,
  Typography,
  message,
} from "antd";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  DatabaseZap,
  CloudUpload,
  EyeOff,
  Globe,
  History,
  Inbox,
  Monitor,
  RefreshCcw,
  Search,
  Settings2,
  TriangleAlert,
  UserCheck,
  UserX,
} from "lucide-react";
import {
  useAllowExamStudentMutation,
  useFinishExamStudentMutation,
  useRepeatExamStudentMutation,
  useGetExamAttendanceQuery,
} from "../../../../../service/cbt/ApiExam";
import { InfiniteScrollList } from "../../../../../components";
import { museColors, museOnColor, museRadius, museShadow } from "../../../../../config/theme";
import {
  getViolationLabel,
  getViolationTagColor,
} from "../../../violationReasons";
import ViolationHistoryDrawer from "./ViolationHistoryDrawer";
import LateAnswersDrawer from "./LateAnswersDrawer";
import SignalIndicator from "../../../components/SignalIndicator";
import { NETWORK_STALE_SECONDS } from "../../../networkQuality";

const { Text, Title } = Typography;
const MotionDiv = motion.div;

const AttendanceTable = ({
  data,
  examId,
  isMobile = false,
  isLoading = false,
}) => {
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [historyStudent, setHistoryStudent] = useState(null);
  // undefined = tertutup, null = semua siswa, objek = satu siswa.
  const [lateStudent, setLateStudent] = useState(undefined);
  const totalLateAnswers = useMemo(
    () => data.reduce((sum, item) => sum + (Number(item.lateAnswers) || 0), 0),
    [data],
  );
  // Selama ada siswa yang mengerjakan, pengawas perlu melihat siswa yang keluar
  // layar hampir seketika; di luar itu cukup diperbarui jarang.
  const hasActiveStudent = useMemo(
    () => data.some((item) => item.status === "mengerjakan"),
    [data],
  );
  const awayStudents = useMemo(
    () => data.filter((item) => item.awaySeconds !== null && item.awaySeconds !== undefined),
    [data],
  );
  const { isLoading: pollingLoading, refetch: refetchAttendance } =
    useGetExamAttendanceQuery(
      { exam_id: examId },
      {
        skip: !examId,
        pollingInterval: hasActiveStudent ? 15 * 1000 : 3 * 60 * 1000,
        skipPollingIfUnfocused: true,
      },
    );
  const [allowExamStudent, { isLoading: allowLoading }] =
    useAllowExamStudentMutation();
  const [repeatExamStudent, { isLoading: repeatLoading }] =
    useRepeatExamStudentMutation();
  const [finishExamStudent, { isLoading: finishLoading }] =
    useFinishExamStudentMutation();
  const [statusFilter, setStatusFilter] = useState("all");
  const [searchText, setSearchText] = useState("");
  const [classFilter, setClassFilter] = useState("all");
  const tableLoading = isLoading || pollingLoading;
  const normalizeStatus = (value) => (value === "izin" ? "izinkan" : value);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    try {
      await refetchAttendance();
    } finally {
      setIsRefreshing(false);
    }
  };

  const classOptions = useMemo(() => {
    const classes = Array.from(
      new Set(data.map((item) => item.className).filter(Boolean)),
    );
    return classes.map((cls) => ({ value: cls, label: cls }));
  }, [data]);

  const filteredData = useMemo(() => {
    return data.filter((item) => {
      const normalizedStatus = normalizeStatus(item.status);
      const matchStatus =
        statusFilter === "all" ? true : normalizedStatus === statusFilter;
      const matchClass =
        classFilter === "all" ? true : item.className === classFilter;
      const matchSearch = `${item.nis} ${item.name} ${item.className}`
        .toLowerCase()
        .includes(searchText.toLowerCase());
      return matchStatus && matchClass && matchSearch;
    });
  }, [data, statusFilter, classFilter, searchText]);

  const statusCounts = useMemo(() => {
    const counts = {
      mengerjakan: 0,
      pelanggaran: 0,
      selesai: 0,
      belum_masuk: 0,
      izinkan: 0,
    };
    filteredData.forEach((item) => {
      const status = normalizeStatus(item.status);
      counts[status] = (counts[status] || 0) + 1;
    });
    return counts;
  }, [filteredData]);

  const getStatusLabel = (value) => {
    if (value === "mengerjakan") return "Mengerjakan";
    if (value === "pelanggaran") return "Pelanggaran";
    if (value === "selesai") return "Selesai";
    if (value === "izinkan") return "Diizinkan";
    return "Belum Masuk";
  };

  const truncateText = (value, max = 15) => {
    const text = String(value || "-");
    if (text.length <= max) return text;
    return `${text.slice(0, max)}…`;
  };

  const getActionDisabled = (status) => ({
    izinkan: status !== "mengerjakan" && status !== "pelanggaran",
    ulangi: status !== "selesai",
    selesaikan: status === "belum_masuk",
  });

  const confirmAllow = (student) => {
    Modal.confirm({
      title: "Izinkan Siswa?",
      content: "Siswa akan diizinkan masuk kembali tanpa mengubah waktu ujian.",
      okText: "Izinkan",
      cancelText: "Batal",
      onOk: async () => {
        try {
          await allowExamStudent({
            exam_id: examId,
            student_id: student.id,
          }).unwrap();
          message.success("Siswa diizinkan masuk ujian");
        } catch (error) {
          message.error(error?.data?.message || "Gagal mengizinkan siswa");
        }
      },
    });
  };

  const confirmRepeat = (student) => {
    Modal.confirm({
      title: "Ulangi Ujian Siswa?",
      content:
        "Log ujian, semua jawaban, dan jawaban susulan siswa akan dihapus untuk ujian ini. Jawaban sesi lama di perangkat siswa tidak akan terkirim ke sesi baru.",
      okText: "Ulangi",
      okButtonProps: { danger: true },
      cancelText: "Batal",
      onOk: async () => {
        try {
          await repeatExamStudent({
            exam_id: examId,
            student_id: student.id,
          }).unwrap();
          message.success("Ujian siswa diulang");
        } catch (error) {
          message.error(error?.data?.message || "Gagal mengulang ujian");
        }
      },
    });
  };

  const confirmFinish = (student) => {
    Modal.confirm({
      title: "Selesaikan Ujian Siswa?",
      content:
        student.pendingAnswers > 0
          ? `Perangkat ${student.name} masih menyimpan ${student.pendingAnswers} jawaban yang belum terkirim (biasanya karena koneksi). Bila diselesaikan sekarang, jawaban itu masuk sebagai jawaban susulan dan perlu Anda terima manual.`
          : "Status ujian siswa akan diubah menjadi selesai.",
      okText: "Selesaikan",
      okButtonProps: { danger: true },
      cancelText: "Batal",
      onOk: async () => {
        try {
          await finishExamStudent({
            exam_id: examId,
            student_id: student.id,
          }).unwrap();
          message.success("Ujian siswa diselesaikan");
        } catch (error) {
          message.error(error?.data?.message || "Gagal menyelesaikan ujian");
        }
      },
    });
  };

  const renderItem = (item) => {
    const normalizedStatus = normalizeStatus(item.status);
    const disabled = getActionDisabled(normalizedStatus);
    const statusLabel = getStatusLabel(normalizedStatus);
    const statusToneMap = {
      mengerjakan: {
        background: museColors.primary,
        soft: museColors.primarySoft,
        color: museColors.primary,
        text: "#fff",
      },
      pelanggaran: {
        background: museColors.danger,
        soft: museColors.accentSoft,
        color: museColors.danger,
        text: "#fff",
      },
      selesai: {
        background: museColors.success,
        soft: museColors.bgSoft,
        color: museColors.success,
        text: "#fff",
      },
      izinkan: {
        background: museColors.warning,
        soft: museColors.bgSoft,
        color: museOnColor.warning,
        text: museOnColor.warning,
      },
      belum_masuk: {
        background: museColors.muted,
        soft: museColors.divider,
        color: museColors.muted,
        text: "#fff",
      },
    };
    const tone = statusToneMap[normalizedStatus] || statusToneMap.belum_masuk;
    const ipText = item.ip || "-";
    const browserText = item.browser || "-";
    const isAway = item.awaySeconds !== null && item.awaySeconds !== undefined;
    const isWorking = normalizedStatus === "mengerjakan";
    // Laporan sinyal yang sudah lama = koneksi siswa terputus.
    const netStale =
      isWorking &&
      (item.netAgeSeconds === null || item.netAgeSeconds > NETWORK_STALE_SECONDS);
    const netQuality = isWorking
      ? netStale
        ? item.netAgeSeconds === null
          ? null
          : "offline"
        : item.netQuality
      : null;
    const netExtra =
      isWorking && item.netAgeSeconds !== null
        ? `diperbarui ${item.netAgeSeconds} dtk lalu`
        : null;
    const answeredPercent =
      item.totalQuestions > 0
        ? Math.min(100, Math.round((item.answeredCount / item.totalQuestions) * 100))
        : 0;
    const reasonEntries = Object.entries(item.violationReasons || {})
      .filter(([, total]) => Number(total) > 0)
      .sort((a, b) => Number(b[1]) - Number(a[1]));

    return (
      <MotionDiv
        whileHover={{ y: -4 }}
        transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
        style={{ height: "100%" }}
      >
        <Card
          hoverable
          variant='borderless'
          size='small'
          style={{
            borderRadius: museRadius.card,
            height: "100%",
            overflow: "hidden",
            border: `1px solid ${museColors.divider}`,
            boxShadow: museShadow.card,
            background: "#fff",
          }}
          styles={{
            body: {
              display: "flex",
              flexDirection: "column",
              gap: 14,
              padding: isMobile ? 14 : 16,
            },
          }}
        >
          <Flex justify='space-between' align='flex-start' gap={12}>
            <Space align='start' size={12} style={{ minWidth: 0 }}>
              <div
                style={{
                  width: 42,
                  height: 42,
                  borderRadius: museRadius.item,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  background: tone.soft,
                  color: tone.color,
                  flexShrink: 0,
                  fontWeight: 700,
                }}
              >
                {String(item.name || "?")
                  .trim()
                  .charAt(0)
                  .toUpperCase() || "?"}
              </div>
              <div style={{ minWidth: 0, flex: 1 }}>
                <Text strong style={{ fontSize: 15, display: "block" }}>
                  {item.name}
                </Text>
                <Text
                  type='secondary'
                  style={{ fontSize: 12, display: "block", marginTop: 4 }}
                >
                  {item.className || "-"} | NIS {item.nis}
                </Text>
              </div>
            </Space>
          </Flex>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: museRadius.item,
              background: museColors.bgSoft,
              border: `1px solid ${museColors.divider}`,
            }}
          >
            <Flex justify='space-between' align='center' gap={8} wrap>
              <Flex align='center' gap={6}>
                <DatabaseZap size={14} color={museColors.muted} />
                <Text style={{ fontSize: 12 }} type='secondary'>
                  Jawaban tersimpan di server
                </Text>
              </Flex>
              <Text strong style={{ fontSize: 13 }}>
                {item.answeredCount}
                {item.totalQuestions > 0 ? ` / ${item.totalQuestions} soal` : " soal"}
              </Text>
            </Flex>
            <div
              aria-hidden='true'
              style={{
                marginTop: 8,
                height: 3,
                borderRadius: 2,
                background: museColors.divider,
                overflow: "hidden",
              }}
            >
              <div
                style={{
                  width: `${answeredPercent}%`,
                  height: "100%",
                  background: museColors.primary,
                }}
              />
            </div>
            {isWorking && item.pendingAnswers > 0 ? (
              <Flex align='center' gap={6} style={{ marginTop: 10 }}>
                <CloudUpload size={14} color={museColors.accent} style={{ flexShrink: 0 }} />
                <Text style={{ fontSize: 12, color: museColors.navy }}>
                  {item.pendingAnswers} jawaban masih di perangkat, belum terkirim
                </Text>
              </Flex>
            ) : null}
            {item.lateAnswers > 0 ? (
              <Button
                type='link'
                size='small'
                icon={<Inbox size={14} />}
                onClick={() => setLateStudent(item)}
                style={{ paddingInline: 0, marginTop: 6 }}
              >
                {item.lateAnswers} jawaban susulan menunggu keputusan
              </Button>
            ) : null}
            {isWorking ? (
              <Flex justify='space-between' align='center' gap={8} wrap style={{ marginTop: 10 }}>
                <Text style={{ fontSize: 12 }} type='secondary'>
                  Sinyal internet
                </Text>
                <SignalIndicator
                  quality={netQuality}
                  rttMs={netStale ? null : item.netRtt}
                  extra={netExtra}
                  showLabel
                  size={14}
                />
              </Flex>
            ) : null}
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile
                ? "1fr"
                : "repeat(2, minmax(0, 1fr))",
              gap: 10,
            }}
          >
            <div
              style={{
                padding: "10px 12px",
                borderRadius: museRadius.item,
                background: museColors.bgSoft,
                border: `1px solid ${museColors.divider}`,
                minWidth: 0,
              }}
            >
              <Flex align='center' gap={6} style={{ minWidth: 0 }}>
                <Globe size={14} color={museColors.muted} style={{ flexShrink: 0 }} />
                <Tooltip title={ipText}>
                  <Text
                    style={{
                      fontSize: 12,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "block",
                      minWidth: 0,
                    }}
                  >
                    {truncateText(ipText)}
                  </Text>
                </Tooltip>
              </Flex>
            </div>
            <div
              style={{
                padding: "10px 12px",
                borderRadius: museRadius.item,
                background: museColors.bgSoft,
                border: `1px solid ${museColors.divider}`,
                minWidth: 0,
              }}
            >
              <Flex align='center' gap={6} style={{ minWidth: 0 }}>
                <Monitor size={14} color={museColors.muted} style={{ flexShrink: 0 }} />
                <Tooltip title={browserText}>
                  <Text
                    style={{
                      fontSize: 12,
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      display: "block",
                      minWidth: 0,
                    }}
                  >
                    {truncateText(browserText)}
                  </Text>
                </Tooltip>
              </Flex>
            </div>
          </div>

          <div
            style={{
              padding: "10px 12px",
              borderRadius: museRadius.item,
              background: tone.background,
              color: tone.text,
              border: "1px solid transparent",
            }}
          >
            <Text style={{ fontSize: 12, color: tone.text, opacity: 0.85 }}>
              Mulai Ujian | {statusLabel}
            </Text>
            <div style={{ marginTop: 4, fontWeight: 600, color: tone.text }}>
              {item.startAt}
            </div>
          </div>

          {isAway ? (
            <Flex
              align='center'
              gap={8}
              role='status'
              style={{
                padding: "10px 12px",
                borderRadius: museRadius.item,
                background: museColors.danger,
                color: "#fff",
              }}
            >
              <EyeOff size={14} style={{ flexShrink: 0 }} />
              <Text style={{ color: "#fff", fontWeight: 600 }}>
                Sedang di luar layar ujian · {getViolationLabel(item.awayReason, true)}{" "}
                · {item.awaySeconds} dtk
              </Text>
            </Flex>
          ) : null}

          <Flex
            vertical
            gap={8}
            style={{
              padding: "10px 12px",
              borderRadius: museRadius.item,
              background: museColors.accentSoft,
              border: `1px solid ${museColors.accentSoft}`,
            }}
          >
            <Flex align='center' justify='space-between' gap={8}>
              <Flex align='center' gap={8} style={{ minWidth: 0 }}>
                <TriangleAlert size={14} color={museColors.accent} style={{ flexShrink: 0 }} />
                <Text style={{ color: museColors.navy }}>
                  Jumlah pelanggaran: {item.violationCount ?? 0}
                </Text>
              </Flex>
              <Button
                type='link'
                size='small'
                icon={<History size={14} />}
                onClick={() => setHistoryStudent(item)}
                disabled={normalizedStatus === "belum_masuk"}
                aria-label={`Riwayat pelanggaran ${item.name}`}
                style={{ paddingInline: 0 }}
              >
                Riwayat
              </Button>
            </Flex>
            {reasonEntries.length > 0 ? (
              <Flex wrap='wrap' gap={6}>
                {reasonEntries.map(([reason, total]) => (
                  <Tag
                    key={reason}
                    color={getViolationTagColor(reason)}
                    style={{ margin: 0 }}
                  >
                    {getViolationLabel(reason, true)} ×{total}
                  </Tag>
                ))}
              </Flex>
            ) : null}
            {item.lastViolationReason ? (
              <Text type='secondary' style={{ fontSize: 12 }}>
                Terakhir: {getViolationLabel(item.lastViolationReason)}
                {item.lastViolationAt ? `, pukul ${item.lastViolationAt}` : ""}
              </Text>
            ) : null}
          </Flex>

          <Flex
            wrap='wrap'
            gap={8}
            style={{ flexDirection: isMobile ? "column" : "row" }}
          >
            <Button
              size='small'
              icon={<UserCheck size={14} />}
              disabled={disabled.izinkan || allowLoading}
              onClick={() => confirmAllow(item)}
              block={isMobile}
            >
              Izinkan
            </Button>
            <Button
              size='small'
              icon={<RefreshCcw size={14} />}
              disabled={disabled.ulangi || repeatLoading}
              onClick={() => confirmRepeat(item)}
              block={isMobile}
            >
              Ulangi
            </Button>
            <Button
              size='small'
              danger
              icon={<UserX size={14} />}
              disabled={disabled.selesaikan || finishLoading}
              onClick={() => confirmFinish(item)}
              block={isMobile}
            >
              Selesaikan
            </Button>
            <Button
              size='small'
              icon={<Inbox size={14} />}
              disabled={normalizedStatus === "belum_masuk"}
              onClick={() => setLateStudent(item)}
              block={isMobile}
              aria-label={`Jawaban susulan ${item.name}`}
            >
              Susulan
            </Button>
          </Flex>
        </Card>
      </MotionDiv>
    );
  };

  return (
    <MotionDiv initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}>
      <Card
        variant='borderless'
        style={{
          borderRadius: museRadius.card,
          boxShadow: museShadow.card,
        }}
        styles={{ body: { padding: isMobile ? 16 : 20 } }}
      >
        <Space direction='vertical' size={18} style={{ width: "100%" }}>
          <Flex
            justify='space-between'
            align={isMobile ? "stretch" : "center"}
            wrap='wrap'
            gap={12}
            style={{ flexDirection: isMobile ? "column" : "row" }}
          >
            <Space direction='vertical' size={4} style={{ minWidth: 0 }}>
              <Text type='secondary'>Monitoring Peserta</Text>
              <Title level={isMobile ? 5 : 4} style={{ margin: 0 }}>
                Kehadiran dan Aktivitas Ujian
              </Title>
              <Text type='secondary'>
                Pantau status peserta secara real-time dan lakukan tindakan
                cepat saat diperlukan.
              </Text>
            </Space>
            <Flex wrap='wrap' gap={8}>
              {totalLateAnswers > 0 ? (
                <Button
                  size='small'
                  icon={<Inbox size={14} />}
                  onClick={() => setLateStudent(null)}
                >
                  Jawaban susulan: {totalLateAnswers}
                </Button>
              ) : null}
              {awayStudents.length > 0 ? (
                <Tag
                  color='red'
                  icon={<EyeOff size={12} />}
                  style={{ margin: 0, borderRadius: 999 }}
                >
                  Di luar layar ujian: {awayStudents.length}
                </Tag>
              ) : null}
              <Tag
                color='blue'
                icon={<CheckCircle2 size={12} />}
                style={{ margin: 0, borderRadius: 999 }}
              >
                Total Peserta: {data.length}
              </Tag>
            </Flex>
          </Flex>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: isMobile
                ? "repeat(2, minmax(0, 1fr))"
                : "repeat(4, minmax(0, 1fr))",
              gap: isMobile ? 10 : 12,
            }}
          >
            {[
              {
                label: "Mengerjakan",
                value: statusCounts.mengerjakan,
                color: museColors.primary,
              },
              {
                label: "Pelanggaran",
                value: statusCounts.pelanggaran,
                color: museColors.danger,
              },
              {
                label: "Selesai",
                value: statusCounts.selesai,
                color: museColors.success,
              },
              {
                label: "Belum Masuk",
                value: statusCounts.belum_masuk,
                color: museColors.muted,
              },
            ].map((item) => (
              <Card
                key={item.label}
                variant='borderless'
                style={{ borderRadius: museRadius.card, background: museColors.bgSoft }}
                styles={{ body: { padding: isMobile ? 12 : 16 } }}
              >
                <Text type='secondary' style={{ fontSize: isMobile ? 12 : 14 }}>
                  {item.label}
                </Text>
                <Title
                  level={4}
                  style={{ margin: "4px 0 0", color: item.color }}
                >
                  {item.value}
                </Title>
              </Card>
            ))}
          </div>

          <Flex
            justify='space-between'
            align={isMobile ? "stretch" : "center"}
            wrap='wrap'
            gap={12}
            style={{ flexDirection: isMobile ? "column" : "row" }}
          >
            <Space
              wrap
              style={{
                width: isMobile ? "100%" : "auto",
                flexDirection: isMobile ? "column" : "row",
                alignItems: isMobile ? "stretch" : "center",
              }}
            >
              <Input
                allowClear
                prefix={<Search size={14} />}
                placeholder='Cari nama / NIS / kelas'
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                style={{ width: isMobile ? "100%" : 260, maxWidth: "100%" }}
              />
              <Button
                icon={<RefreshCcw size={14} />}
                loading={isRefreshing}
                onClick={handleRefresh}
                block={isMobile}
              >
                Refresh
              </Button>
              <Select
                value={statusFilter}
                onChange={setStatusFilter}
                style={{ width: isMobile ? "100%" : 180, maxWidth: "100%" }}
                options={[
                  { value: "all", label: "Semua Status" },
                  { value: "belum_masuk", label: "Belum Masuk" },
                  { value: "izinkan", label: "Diizinkan" },
                  { value: "mengerjakan", label: "Mengerjakan" },
                  { value: "pelanggaran", label: "Pelanggaran" },
                  { value: "selesai", label: "Selesai" },
                ]}
                virtual={false}
              />
              <Select
                value={classFilter}
                onChange={setClassFilter}
                style={{ width: isMobile ? "100%" : 180, maxWidth: "100%" }}
                options={[
                  { value: "all", label: "Semua Kelas" },
                  ...classOptions,
                ]}
                virtual={false}
              />
            </Space>
            <Tag
              color='purple'
              icon={<Settings2 size={12} />}
              style={{ margin: 0, borderRadius: 999 }}
            >
              Filter aktif: {filteredData.length} peserta
            </Tag>
          </Flex>

          <InfiniteScrollList
            data={filteredData}
            loading={tableLoading}
            hasMore={false}
            onLoadMore={() => {}}
            renderItem={renderItem}
            emptyText='Belum ada peserta ujian'
            grid={{
              gutter: [16, 16],
              xs: 24,
              sm: 24,
              md: 12,
              lg: 8,
              xl: 8,
              xxl: 6,
            }}
            height='auto'
          />
        </Space>
      </Card>

      <LateAnswersDrawer
        open={lateStudent !== undefined}
        onClose={() => setLateStudent(undefined)}
        examId={examId}
        student={lateStudent || null}
        isMobile={isMobile}
      />

      <ViolationHistoryDrawer
        open={Boolean(historyStudent)}
        onClose={() => setHistoryStudent(null)}
        examId={examId}
        student={historyStudent}
        isMobile={isMobile}
      />
    </MotionDiv>
  );
};

export { AttendanceTable };
export default AttendanceTable;
