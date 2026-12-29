import { useState } from "react";
import {
  Alert,
  Button,
  Col,
  Empty,
  Flex,
  Grid,
  Pagination,
  Row,
  Segmented,
  Skeleton,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { CircleCheck, Coins, FileCheck2, FileText, Hash, RefreshCw, TriangleAlert } from "lucide-react";

import { CardTitle, IconBox, MuseCard, StatCard } from "../../../../components/ui/muse";
import { museColors } from "../../../../config/theme";
import { useGetAiUsageReportQuery } from "../../../../service/ai/ApiAiConfig";
import {
  FEATURE_LABELS,
  cardHeaderStyles,
  formatCost,
  formatCostNote,
  formatDate,
  formatDateTime,
  formatIdr,
  formatNumber,
  formatUsd,
  getErrorMessage,
} from "../constants";

const { Text } = Typography;
const { useBreakpoint } = Grid;

const ROW_LIMIT = 50;
const PAGE_SIZE = 10;

const STATUS = {
  completed: { label: "Selesai", color: "green" },
  failed: { label: "Gagal", color: "red" },
  queued: { label: "Antre", color: "gold" },
  running: { label: "Diproses", color: "blue" },
};

const FEATURE_ICONS = {
  question_generator: <FileText size={18} />,
  essay_grader: <FileCheck2 size={18} />,
};

const FILTER_OPTIONS = [
  { label: "Semua", value: "all" },
  { label: "Soal", value: "question_generator" },
  { label: "Esai", value: "essay_grader" },
];

const StatusTag = ({ status }) => (
  <Tag color={STATUS[status]?.color} style={{ margin: 0 }}>
    {STATUS[status]?.label || status || "-"}
  </Tag>
);

const formatProgress = (row) =>
  `${formatNumber(row.processed_units)} / ${formatNumber(row.total_units)}`;

const CostText = ({ row }) => {
  const note = formatCostNote(row.total_cost_idr, row.total_cost_usd);
  return (
    <div style={{ textAlign: "right" }}>
      <Text strong style={{ display: "block" }}>
        {formatCost(row.total_cost_idr, row.total_cost_usd)}
      </Text>
      {note ? (
        <Text type='secondary' style={{ display: "block", fontSize: 12 }}>
          {note}
        </Text>
      ) : null}
    </div>
  );
};

const columns = [
  {
    title: "TUGAS",
    key: "task",
    render: (_, row) => (
      <Flex align='center' gap={12}>
        <IconBox icon={FEATURE_ICONS[row.feature_code]} tone='primarySoft' size={36} />
        <div>
          <Text strong ellipsis={{ tooltip: row.reference_name }} style={{ display: "block", maxWidth: 240 }}>
            {row.reference_name || FEATURE_LABELS[row.feature_code] || "-"}
          </Text>
          <Text type='secondary' style={{ fontSize: 12 }}>
            {FEATURE_LABELS[row.feature_code] || row.feature_code} · #{row.job_id}
          </Text>
        </div>
      </Flex>
    ),
  },
  { title: "WAKTU", dataIndex: "requested_at", render: formatDateTime },
  { title: "STATUS", dataIndex: "status", render: (value) => <StatusTag status={value} /> },
  {
    title: "BIAYA",
    key: "cost",
    align: "right",
    render: (_, row) => <CostText row={row} />,
  },
  { title: "PROGRES", key: "progress", align: "right", render: (_, row) => formatProgress(row) },
  { title: "MODEL", dataIndex: "models", render: (value) => value || "-" },
  { title: "PERMINTAAN", dataIndex: "total_requests", align: "right", render: formatNumber },
  { title: "TOKEN", dataIndex: "total_tokens", align: "right", render: formatNumber },
];

const getRowKey = (row) => `${row.feature_code}-${row.job_id}`;

const MobileRow = ({ row, last }) => (
  <Flex
    vertical
    gap={8}
    style={{ padding: 16, borderBottom: last ? 0 : `1px solid ${museColors.divider}` }}
  >
    <Flex align='flex-start' gap={12}>
      <IconBox icon={FEATURE_ICONS[row.feature_code]} tone='primarySoft' size={36} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <Text strong ellipsis style={{ display: "block" }}>
          {row.reference_name || FEATURE_LABELS[row.feature_code] || "-"}
        </Text>
        <Text type='secondary' style={{ display: "block", fontSize: 12 }}>
          {FEATURE_LABELS[row.feature_code] || row.feature_code} · #{row.job_id}
        </Text>
      </div>
      <StatusTag status={row.status} />
    </Flex>
    <Flex justify='space-between' gap={12}>
      <Text type='secondary' style={{ fontSize: 12 }}>
        {formatDateTime(row.requested_at)}
      </Text>
      <CostText row={row} />
    </Flex>
    <Text type='secondary' style={{ fontSize: 12, overflowWrap: "anywhere" }}>
      {formatProgress(row)} item · {formatNumber(row.total_requests)} permintaan ·{" "}
      {formatNumber(row.total_tokens)} token
      {row.models ? ` · ${row.models}` : ""}
    </Text>
  </Flex>
);

const AverageCost = ({ icon, title, value, note }) => (
  <Flex align='center' gap={12}>
    {icon ? <IconBox icon={icon} tone='primarySoft' size={40} /> : null}
    <div style={{ minWidth: 0 }}>
      <Text type='secondary' style={{ display: "block", fontSize: 12 }}>
        {title}
      </Text>
      <Text strong style={{ display: "block", fontSize: 16 }}>
        {value}
      </Text>
      <Text type='secondary' style={{ display: "block", fontSize: 12 }}>
        {note}
      </Text>
    </div>
  </Flex>
);

const AiUsageReport = () => {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const [feature, setFeature] = useState("all");
  const [page, setPage] = useState(1);
  const { data, error, isLoading, isFetching, refetch } = useGetAiUsageReportQuery(
    { limit: ROW_LIMIT },
    { refetchOnMountOrArgChange: true },
  );

  if (isLoading) {
    return (
      <MuseCard>
        <Skeleton active paragraph={{ rows: 8 }} />
      </MuseCard>
    );
  }

  if (error) {
    return (
      <MuseCard>
        <Alert
          type='error'
          showIcon
          title={getErrorMessage(error, "Laporan pemakaian gagal dimuat")}
          action={
            <Button size='small' loading={isFetching} onClick={refetch}>
              Coba Lagi
            </Button>
          }
        />
      </MuseCard>
    );
  }

  const summary = data?.summary || {};
  const questions = summary.by_feature?.question_generator || {};
  const essays = summary.by_feature?.essay_grader || {};
  const exchangeRate = data?.exchange_rate;
  const hasIdr = Boolean(exchangeRate);
  const allRows = data?.rows || [];
  const rows = feature === "all" ? allRows : allRows.filter((row) => row.feature_code === feature);
  // Data bisa menyusut setelah dimuat ulang, jadi halaman dibatasi ke yang masih ada.
  const currentPage = Math.min(page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE)));
  const pageRows = rows.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const filters = (
    <Flex align='center' justify='space-between' gap={8}>
      <Segmented
        aria-label='Saring fitur'
        style={{ background: museColors.bgSoft }}
        options={FILTER_OPTIONS}
        value={feature}
        onChange={(value) => {
          setFeature(value);
          setPage(1);
        }}
      />
      <Tooltip title='Muat ulang'>
        <Button
          type='text'
          aria-label='Muat ulang'
          icon={<RefreshCw size={16} />}
          loading={isFetching}
          onClick={refetch}
        />
      </Tooltip>
    </Flex>
  );

  const empty = (
    <Empty
      image={Empty.PRESENTED_IMAGE_SIMPLE}
      description={
        allRows.length
          ? "Belum ada pemakaian untuk fitur ini."
          : "Belum ada pemakaian AI. Riwayat muncul setelah Anda membuat soal atau mengoreksi esai dengan AI."
      }
      style={{ padding: 16 }}
    />
  );

  return (
    <Flex vertical gap={isMobile ? 16 : 24}>
      <div
        style={{
          display: "grid",
          gap: isMobile ? 12 : 24,
          gridTemplateColumns: `repeat(${screens.xl ? 4 : 2}, minmax(0, 1fr))`,
        }}
      >
        <StatCard
          compact={!screens.xxl}
          title='Total Biaya'
          value={formatCost(summary.total_cost_idr, summary.total_cost_usd)}
          note={hasIdr ? formatUsd(summary.total_cost_usd) : null}
          icon={isMobile ? null : <Coins size={24} />}
        />
        <StatCard
          compact={!screens.xxl}
          title='Total Token'
          value={Number(summary.total_tokens || 0)}
          icon={isMobile ? null : <Hash size={24} />}
        />
        <StatCard
          compact={!screens.xxl}
          title='Tugas Selesai'
          value={Number(summary.completed_jobs || 0)}
          note={`dari ${formatNumber(summary.total_jobs)} tugas, ${formatNumber(summary.active_jobs)} berjalan`}
          tone='success'
          icon={isMobile ? null : <CircleCheck size={24} />}
        />
        <StatCard
          compact={!screens.xxl}
          title='Tugas Gagal'
          value={Number(summary.failed_jobs || 0)}
          tone='danger'
          icon={isMobile ? null : <TriangleAlert size={24} />}
        />
      </div>

      <MuseCard
        styles={cardHeaderStyles}
        title={<CardTitle title='Rata-rata biaya sekali proses' />}
      >
        <Row gutter={[16, 16]}>
          <Col xs={24} md={8}>
            <AverageCost
              icon={FEATURE_ICONS.question_generator}
              title='Generator Soal'
              value={formatCost(questions.avg_cost_per_run_idr, questions.avg_cost_per_run_usd)}
              note={`${formatNumber(questions.total_jobs)} kali dipakai`}
            />
          </Col>
          <Col xs={24} md={8}>
            <AverageCost
              icon={FEATURE_ICONS.essay_grader}
              title='Koreksi Esai'
              value={formatCost(essays.avg_cost_per_run_idr, essays.avg_cost_per_run_usd)}
              note={`${formatNumber(essays.total_jobs)} kali dipakai`}
            />
          </Col>
          <Col xs={24} md={8}>
            <AverageCost
              icon={<Coins size={18} />}
              title='Keduanya'
              value={formatCost(
                hasIdr
                  ? Number(questions.avg_cost_per_run_idr || 0) +
                      Number(essays.avg_cost_per_run_idr || 0)
                  : null,
                Number(questions.avg_cost_per_run_usd || 0) +
                  Number(essays.avg_cost_per_run_usd || 0),
              )}
              note='Perkiraan 1x soal + 1x koreksi'
            />
          </Col>
        </Row>
        <Text type='secondary' style={{ display: "block", marginTop: 16, fontSize: 12 }}>
          {hasIdr
            ? `Rupiah dihitung dengan kurs pada tanggal pemakaian. Kurs terbaru ${formatIdr(exchangeRate.rate)} per US$1 (${formatDate(exchangeRate.date)}, Bank Sentral Eropa). Tagihan dari bank Anda bisa sedikit berbeda.`
            : "Kurs rupiah sedang tidak tersedia, jadi biaya ditampilkan dalam dolar."}
        </Text>
      </MuseCard>

      <MuseCard
        flush
        title={
          <CardTitle title='Riwayat pemakaian' description={`Maksimal ${ROW_LIMIT} tugas terakhir`} />
        }
        extra={isMobile ? null : filters}
        styles={isMobile ? cardHeaderStyles : undefined}
      >
        {isMobile ? (
          <>
            <div style={{ padding: "8px 16px" }}>{filters}</div>
            {pageRows.length
              ? pageRows.map((row, index) => (
                  <MobileRow
                    key={getRowKey(row)}
                    row={row}
                    last={index === pageRows.length - 1}
                  />
                ))
              : empty}
            {rows.length > PAGE_SIZE ? (
              <Flex justify='center' style={{ padding: 16 }}>
                <Pagination
                  simple
                  current={currentPage}
                  pageSize={PAGE_SIZE}
                  total={rows.length}
                  onChange={setPage}
                />
              </Flex>
            ) : null}
          </>
        ) : (
          <Table
            rowKey={getRowKey}
            columns={columns}
            dataSource={rows}
            loading={isFetching}
            locale={{ emptyText: empty }}
            onRow={() => ({ style: { whiteSpace: "nowrap" } })}
            pagination={{
              current: currentPage,
              pageSize: PAGE_SIZE,
              onChange: setPage,
              showSizeChanger: false,
              hideOnSinglePage: true,
              style: { paddingInline: 24 },
            }}
            scroll={{ x: "max-content" }}
          />
        )}
      </MuseCard>
    </Flex>
  );
};

export default AiUsageReport;
