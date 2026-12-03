import React from "react";
import {
  Alert,
  Drawer,
  Empty,
  Flex,
  Skeleton,
  Tag,
  Timeline,
  Tooltip,
  Typography,
} from "antd";
import { History } from "lucide-react";
import { useGetExamStudentViolationsQuery } from "../../../../../service/cbt/ApiExam";
import { CardTitle } from "../../../../../components/ui/muse";
import { museColors } from "../../../../../config/theme";
import {
  VIOLATION_PLATFORM_LABELS,
  getViolationLabel,
  getViolationTagColor,
} from "../../../violationReasons";

const { Text } = Typography;

const formatDuration = (seconds) => {
  const total = Math.max(0, Number(seconds) || 0);
  if (total < 60) return `${total} dtk`;
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return rest ? `${minutes} mnt ${rest} dtk` : `${minutes} mnt`;
};

// Ringkas user agent jadi "Chrome · Android" dsb. untuk tooltip perangkat.
const describeDevice = (userAgent) => {
  const ua = String(userAgent || "");
  if (!ua) return "-";
  const os = /Android/i.test(ua)
    ? "Android"
    : /iPhone/i.test(ua)
      ? "iPhone"
      : /iPad|Macintosh.*Mobile/i.test(ua)
        ? "iPad"
        : /Windows/i.test(ua)
          ? "Windows"
          : /Mac OS X/i.test(ua)
            ? "macOS"
            : /Linux/i.test(ua)
              ? "Linux"
              : "Perangkat lain";
  const browser = /Edg\//.test(ua)
    ? "Edge"
    : /SamsungBrowser/i.test(ua)
      ? "Samsung Internet"
      : /OPR\//.test(ua)
        ? "Opera"
        : /CriOS|Chrome\//.test(ua)
          ? "Chrome"
          : /FxiOS|Firefox\//.test(ua)
            ? "Firefox"
            : /Safari\//.test(ua)
              ? "Safari"
              : "Browser lain";
  return `${browser} · ${os}`;
};

const ViolationHistoryDrawer = ({ open, onClose, examId, student, isMobile }) => {
  const studentId = student?.id;
  const { data, isLoading, isFetching, isError, error } =
    useGetExamStudentViolationsQuery(
      { exam_id: examId, student_id: studentId },
      {
        skip: !open || !examId || !studentId,
        refetchOnMountOrArgChange: true,
        pollingInterval: open ? 15000 : 0,
      },
    );
  const rows = data || [];
  const countedTotal = rows.filter((row) => row.counted).length;

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size={isMobile ? "100%" : 440}
      destroyOnHidden
      title={
        <CardTitle
          icon={<History size={16} />}
          title='Riwayat keluar layar ujian'
          description={
            student
              ? `${student.name} · ${student.className || "-"} · NIS ${student.nis}`
              : undefined
          }
        />
      }
    >
      {isLoading ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : isError ? (
        <Alert
          type='error'
          showIcon
          title='Gagal memuat riwayat pelanggaran'
          description={error?.data?.message || "Coba muat ulang beberapa saat lagi."}
        />
      ) : rows.length === 0 ? (
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description='Belum ada riwayat keluar layar ujian untuk siswa ini.'
        />
      ) : (
        <Flex vertical gap={16}>
          <Alert
            type='info'
            showIcon
            title={`${countedTotal} dari ${rows.length} kejadian tercatat sebagai pelanggaran.`}
            description='Kejadian yang kembali sebelum masa tenggang habis tidak menambah jumlah pelanggaran.'
          />
          {isFetching ? (
            <Text type='secondary' style={{ fontSize: 12 }}>
              Memperbarui…
            </Text>
          ) : null}
          <Timeline
            items={rows.map((row) => ({
              key: row.id,
              color: row.is_open
                ? museColors.warning
                : row.counted
                  ? museColors.danger
                  : museColors.muted,
              content: (
                <Flex vertical gap={4}>
                  <Flex wrap='wrap' gap={6} align='center'>
                    <Text strong>
                      {row.started_time}
                      {row.ended_time ? ` – ${row.ended_time}` : ""}
                    </Text>
                    <Tag color={getViolationTagColor(row.reason)} style={{ margin: 0 }}>
                      {getViolationLabel(row.reason, true)}
                    </Tag>
                  </Flex>
                  <Text type='secondary' style={{ fontSize: 12 }}>
                    {getViolationLabel(row.reason)} · {formatDuration(row.duration_seconds)}
                  </Text>
                  <Flex wrap='wrap' gap={6}>
                    {row.is_open ? (
                      <Tag color='gold' style={{ margin: 0 }}>
                        Masih di luar layar
                      </Tag>
                    ) : null}
                    {row.counted ? (
                      <Tag color='red' style={{ margin: 0 }}>
                        Tercatat pelanggaran
                      </Tag>
                    ) : row.is_open ? null : (
                      <Tag style={{ margin: 0 }}>Kembali dalam masa tenggang</Tag>
                    )}
                    <Tooltip title={row.user_agent || "-"}>
                      <Tag style={{ margin: 0 }}>
                        {VIOLATION_PLATFORM_LABELS[row.platform] || "Browser"} ·{" "}
                        {describeDevice(row.user_agent)}
                      </Tag>
                    </Tooltip>
                  </Flex>
                  <Text type='secondary' style={{ fontSize: 12 }}>
                    {row.started_date}
                  </Text>
                </Flex>
              ),
            }))}
          />
        </Flex>
      )}
    </Drawer>
  );
};

export default ViolationHistoryDrawer;
