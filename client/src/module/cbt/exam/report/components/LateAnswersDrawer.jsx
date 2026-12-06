import React, { useMemo, useState } from "react";
import {
  Alert,
  App,
  Button,
  Card,
  Drawer,
  Empty,
  Flex,
  Popconfirm,
  Skeleton,
  Tag,
  Typography,
  Upload,
} from "antd";
import { Check, FileUp, Inbox, X } from "lucide-react";
import {
  useDecideExamLateAnswersMutation,
  useGetExamLateAnswersQuery,
  useImportExamLateAnswersMutation,
} from "../../../../../service/cbt/ApiExam";
import { CardTitle } from "../../../../../components/ui/muse";
import { museColors, museRadius } from "../../../../../config/theme";
import { describeAnswer, stripHtml } from "../../../student/localAnswers";

const { Text } = Typography;

const SOURCE_LABELS = {
  late: { label: "Terkirim setelah waktu habis", color: "orange" },
  import: { label: "Dari file cadangan", color: "geekblue" },
};

const formatDateTime = (value) => {
  if (!value) return "-";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "-"
    : date.toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "medium" });
};

const AnswerBlock = ({ label, text, highlight = false }) => (
  <div
    style={{
      padding: "8px 10px",
      borderRadius: museRadius.item,
      background: highlight ? museColors.primarySoft : museColors.bgSoft,
      border: `1px solid ${museColors.divider}`,
      minWidth: 0,
    }}
  >
    <Text type='secondary' style={{ fontSize: 12, display: "block" }}>
      {label}
    </Text>
    <Text style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{text}</Text>
  </div>
);

/**
 * Jawaban susulan: jawaban dari perangkat siswa yang tiba setelah waktu
 * ujian habis / ujian ditutup, atau diimpor dari file cadangan siswa.
 * student: satu siswa (bisa impor file) atau null untuk semua siswa.
 */
const LateAnswersDrawer = ({ open, onClose, examId, student, isMobile = false }) => {
  const { message } = App.useApp();
  const [importError, setImportError] = useState(null);
  const { data, isLoading, isFetching, isError, error } = useGetExamLateAnswersQuery(
    { exam_id: examId, student_id: student?.id },
    { skip: !open || !examId },
  );
  const [decide, { isLoading: deciding }] = useDecideExamLateAnswersMutation();
  const [importBackup, { isLoading: importing }] = useImportExamLateAnswersMutation();

  const rows = useMemo(() => data || [], [data]);

  const handleDecide = async (ids, decision) => {
    try {
      const result = await decide({ exam_id: examId, ids, decision }).unwrap();
      message.success(result?.message || "Keputusan disimpan");
    } catch (err) {
      message.error(err?.data?.message || "Gagal menyimpan keputusan");
    }
  };

  const handleImport = async (file) => {
    setImportError(null);
    try {
      const text = await file.text();
      const result = await importBackup({
        exam_id: examId,
        student_id: student.id,
        backup: text,
      }).unwrap();
      message.success(result?.message || "File cadangan diimpor");
      if (result?.attempt_mismatch) {
        message.warning(
          "File ini berasal dari sesi ujian sebelumnya (ujian siswa pernah diulang). Periksa sebelum menerima.",
        );
      }
    } catch (err) {
      setImportError(err?.data?.message || "Gagal mengimpor file cadangan");
    }
    return Upload.LIST_IGNORE;
  };

  const allIds = rows.map((row) => row.id);

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width={isMobile ? "100%" : 640}
      destroyOnHidden
      title={
        <CardTitle
          icon={<Inbox size={16} />}
          title='Jawaban Susulan'
          description={
            student
              ? `${student.name}: jawaban yang tiba setelah waktu habis atau dari file cadangan`
              : "Jawaban yang tiba setelah waktu habis atau dari file cadangan"
          }
        />
      }
      footer={
        rows.length > 0 ? (
          <Flex justify='flex-end' gap={8} wrap>
            <Popconfirm
              title={`Tolak ${rows.length} jawaban susulan?`}
              description='Jawaban tersimpan siswa tidak berubah.'
              okText='Tolak'
              cancelText='Batal'
              okButtonProps={{ danger: true }}
              onConfirm={() => handleDecide(allIds, "reject")}
            >
              <Button danger disabled={deciding}>
                Tolak semua
              </Button>
            </Popconfirm>
            <Popconfirm
              title={`Terima ${rows.length} jawaban susulan?`}
              description='Jawaban tersimpan siswa untuk soal-soal itu akan diganti.'
              okText='Terima'
              cancelText='Batal'
              onConfirm={() => handleDecide(allIds, "accept")}
            >
              <Button type='primary' loading={deciding}>
                Terima semua
              </Button>
            </Popconfirm>
          </Flex>
        ) : null
      }
    >
      <Flex vertical gap={16}>
        <Alert
          type='info'
          showIcon
          title='Jawaban susulan belum dinilai sampai diterima. Waktu menjawab berasal dari perangkat siswa, jadi periksa bersama catatan pengawas.'
        />

        {student ? (
          <Flex vertical gap={8}>
            <Upload
              accept='.txt,.json'
              showUploadList={false}
              beforeUpload={handleImport}
              disabled={importing}
            >
              <Button icon={<FileUp size={16} />} loading={importing}>
                Impor file cadangan siswa
              </Button>
            </Upload>
            <Text type='secondary' style={{ fontSize: 12 }}>
              File dari tombol "Download Jawaban" di perangkat siswa. Jawaban yang
              berbeda dari jawaban tersimpan muncul di daftar ini.
            </Text>
            {importError ? <Alert type='error' showIcon title={importError} /> : null}
          </Flex>
        ) : null}

        {isLoading ? (
          <Skeleton active paragraph={{ rows: 6 }} />
        ) : isError ? (
          <Alert
            type='error'
            showIcon
            title={error?.data?.message || "Gagal memuat jawaban susulan"}
          />
        ) : rows.length === 0 ? (
          <Empty
            description={
              student
                ? "Tidak ada jawaban susulan. Bila siswa punya jawaban yang belum terkirim, impor file cadangannya."
                : "Tidak ada jawaban susulan yang menunggu keputusan."
            }
          />
        ) : (
          <Flex vertical gap={12} style={{ opacity: isFetching ? 0.6 : 1 }}>
            {rows.map((row) => {
              const question = {
                q_type: row.q_type,
                options: row.options || [],
                right_options: row.options || [],
              };
              const source = SOURCE_LABELS[row.source] || SOURCE_LABELS.late;
              return (
                <Card
                  key={row.id}
                  size='small'
                  variant='borderless'
                  style={{
                    borderRadius: museRadius.card,
                    border: `1px solid ${museColors.divider}`,
                  }}
                >
                  <Flex vertical gap={10}>
                    <Flex justify='space-between' align='flex-start' gap={8} wrap>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        {!student ? (
                          <Text strong style={{ display: "block" }}>
                            {row.student_name || "-"}
                            {row.nis ? ` · NIS ${row.nis}` : ""}
                          </Text>
                        ) : null}
                        <Text type='secondary' style={{ fontSize: 13 }}>
                          {stripHtml(row.question_content).slice(0, 160) || "-"}
                        </Text>
                      </div>
                      <Tag color={source.color} style={{ margin: 0 }}>
                        {source.label}
                      </Tag>
                    </Flex>
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: isMobile ? "1fr" : "repeat(2, minmax(0, 1fr))",
                        gap: 8,
                      }}
                    >
                      <AnswerBlock
                        label='Jawaban tersimpan'
                        text={describeAnswer(question, row.current_answer)}
                      />
                      <AnswerBlock
                        label='Jawaban susulan'
                        text={describeAnswer(question, row.answer_json)}
                        highlight
                      />
                    </div>
                    <Flex justify='space-between' align='center' gap={8} wrap>
                      <Text type='secondary' style={{ fontSize: 12 }}>
                        Dijawab (perangkat): {formatDateTime(row.answered_at)} · Diterima
                        server: {formatDateTime(row.received_at)}
                      </Text>
                      <Flex gap={8}>
                        <Button
                          size='small'
                          icon={<X size={14} />}
                          disabled={deciding}
                          onClick={() => handleDecide([row.id], "reject")}
                        >
                          Tolak
                        </Button>
                        <Button
                          size='small'
                          type='primary'
                          icon={<Check size={14} />}
                          disabled={deciding}
                          onClick={() => handleDecide([row.id], "accept")}
                        >
                          Terima
                        </Button>
                      </Flex>
                    </Flex>
                  </Flex>
                </Card>
              );
            })}
          </Flex>
        )}
      </Flex>
    </Drawer>
  );
};

export default LateAnswersDrawer;
