import React, { useDeferredValue, useEffect, useRef, useState } from "react";
import { useSelector } from "react-redux";
import {
  useGetStudentExamsQuery,
  useSaveStudentExamAnswersBatchMutation,
} from "../../../../service/cbt/ApiExam";
import JoinExamModal from "./JoinExamModal";
import {
  Alert,
  Button,
  Col,
  Empty,
  Flex,
  Grid,
  Input,
  Row,
  Skeleton,
  Tag,
  Tooltip,
  Typography,
  App,
} from "antd";
import { motion } from "framer-motion";
import {
  ArrowRight,
  BookOpen,
  ClipboardList,
  Download,
  GraduationCap,
  Timer,
  UserRound,
} from "lucide-react";
import PageHeader from "../../../../components/ui/PageHeader";
import {
  CardTitle,
  IconBox,
  MuseCard,
  StatCard,
} from "../../../../components/ui/muse";
import { museColors, museRadius } from "../../../../config/theme";
import {
  applySyncResults,
  downloadLocalAnswers,
  hasAnswerValue,
  listPendingAnswers,
  pruneLocalAnswers,
  readLocalAnswers,
} from "../localAnswers";

// Status ujian yang masih menerima kiriman jawaban dari perangkat
// (setelah selesai, server menyimpannya sebagai jawaban susulan).
const SENDABLE_STATUSES = new Set(["mengerjakan", "selesai"]);

const ATTENDANCE_TAGS = {
  mengerjakan: { color: "processing", label: "Sedang dikerjakan" },
  selesai: { color: "success", label: "Sudah dikerjakan" },
  pelanggaran: { color: "error", label: "Pelanggaran" },
  izinkan: { color: "warning", label: "Diizinkan lanjut" },
};

const { Text } = Typography;
const { useBreakpoint } = Grid;
const MotionDiv = motion.div;

const MetaLine = ({ icon, children }) => (
  <Flex align='center' gap={8} style={{ minWidth: 0, color: museColors.muted }}>
    <span style={{ display: "inline-flex", flexShrink: 0 }}>{icon}</span>
    <Text type='secondary' ellipsis style={{ fontSize: 13, minWidth: 0 }}>
      {children}
    </Text>
  </Flex>
);

const StudentExamList = () => {
  const { data, isLoading, isError, error, refetch } = useGetStudentExamsQuery();
  const [activeExam, setActiveExam] = useState(null);
  const [isJoinOpen, setIsJoinOpen] = useState(false);
  const [search, setSearch] = useState("");
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const deferredSearch = useDeferredValue(search);
  const userId = useSelector((state) => state.auth?.user?.id);
  const { message } = App.useApp();
  const [saveBatch] = useSaveStudentExamAnswersBatchMutation();
  const [, setLocalVersion] = useState(0);
  const sentRef = useRef(new Set());

  useEffect(() => {
    pruneLocalAnswers();
  }, []);

  // Jawaban yang masih tertunda di perangkat ini (mis. ujian ditutup saat
  // koneksi putus) dikirim sekali saat daftar ujian dibuka.
  useEffect(() => {
    if (!userId || !Array.isArray(data)) return;
    data.forEach((exam) => {
      if (!SENDABLE_STATUSES.has(exam.attendance_status)) return;
      if (sentRef.current.has(exam.id)) return;
      const local = readLocalAnswers(userId, exam.id);
      const pending = listPendingAnswers(userId, exam.id).slice(0, 200);
      if (!local?.attempt_id || !pending.length) return;
      sentRef.current.add(exam.id);
      saveBatch({ exam_id: exam.id, attempt_id: local.attempt_id, answers: pending })
        .unwrap()
        .then((response) => {
          applySyncResults(userId, exam.id, response?.results || []);
          setLocalVersion((value) => value + 1);
          const late = Number(response?.counts?.late) || 0;
          if (late > 0) {
            message.info(
              `${late} jawaban "${exam.name}" dari perangkat ini terkirim dan menunggu keputusan guru.`,
            );
          }
        })
        .catch(() => null);
    });
  }, [data, message, saveBatch, userId]);

  const handleDownload = (exam) => {
    const ok = downloadLocalAnswers(userId, exam.id);
    if (ok) {
      message.success("File jawaban berhasil diunduh");
    } else {
      message.error("Jawaban ujian ini tidak tersimpan di perangkat ini");
    }
  };

  const exams = data || [];
  const normalizedSearch = deferredSearch.trim().toLowerCase();
  const filteredExams = exams.filter((item) => {
    if (!normalizedSearch) return true;

    return [item.name, item.subject_name, item.teacher_name].some((value) =>
      String(value || "")
        .toLowerCase()
        .includes(normalizedSearch),
    );
  });
  const examCount = exams.length;
  const className = exams[0]?.class_name || "Kelas belum tersedia";

  const openJoinModal = (exam) => {
    setActiveExam(exam);
    setIsJoinOpen(true);
  };

  const closeJoinModal = () => {
    setIsJoinOpen(false);
    setActiveExam(null);
  };

  if (isLoading) {
    return (
      <Flex vertical gap={isMobile ? 16 : 24}>
        <Skeleton active title paragraph={{ rows: 1 }} />
        <MuseCard>
          <Skeleton active paragraph={{ rows: 6 }} />
        </MuseCard>
      </Flex>
    );
  }

  if (isError) {
    return (
      <MuseCard>
        <Alert
          type='error'
          showIcon
          title='Gagal memuat jadwal ujian'
          description={
            error?.data?.message || "Periksa koneksi lalu muat ulang halaman."
          }
          action={
            <Button size='small' onClick={refetch}>
              Coba lagi
            </Button>
          }
        />
      </MuseCard>
    );
  }

  return (
    <>
      <MotionDiv
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.22, ease: "easeOut" }}
      >
        <Flex vertical gap={isMobile ? 16 : 24} style={{ minWidth: 0 }}>
          <PageHeader
            title='Jadwal Ujian'
            description='Pilih ujian lalu masukkan token dari pengawas untuk mulai mengerjakan.'
          />

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
              gap: isMobile ? 16 : 24,
            }}
          >
            <StatCard
              title='Ujian Tersedia'
              value={examCount}
              suffix='ujian'
              icon={<ClipboardList size={24} />}
            />
            <StatCard
              title='Kelas'
              value={className}
              icon={<GraduationCap size={24} />}
              tone='navy'
            />
          </div>

          <MuseCard
            title={
              <CardTitle
                icon={<ClipboardList size={16} />}
                title='Ujian yang Bisa Diikuti'
                description={`${filteredExams.length} dari ${examCount} ujian`}
              />
            }
            extra={
              <Input.Search
                allowClear
                aria-label='Cari ujian'
                placeholder='Cari ujian, mapel, atau guru'
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                style={{ width: isMobile ? "100%" : 280, padding: "8px 0" }}
              />
            }
            styles={
              isMobile
                ? { header: { flexWrap: "wrap", paddingBlock: 8 } }
                : undefined
            }
          >
            {filteredExams.length ? (
              <Row gutter={[16, 16]}>
                {filteredExams.map((item) => {
                  const attendanceTag = ATTENDANCE_TAGS[item.attendance_status];
                  const localAnswers = readLocalAnswers(userId, item.id);
                  const localCount = Object.values(localAnswers?.answers || {}).filter(
                    (row) => hasAnswerValue(row?.answer),
                  ).length;
                  const pendingCount = listPendingAnswers(userId, item.id).length;
                  const hasTaken = Boolean(attendanceTag) || Boolean(localAnswers);
                  return (
                  <Col key={item.id} xs={24} md={12} xl={8}>
                    <div
                      style={{
                        height: "100%",
                        display: "flex",
                        flexDirection: "column",
                        gap: 14,
                        padding: 16,
                        border: `1px solid ${museColors.divider}`,
                        borderRadius: museRadius.card,
                        background: "#fff",
                      }}
                    >
                      <Flex align='flex-start' gap={12}>
                        <IconBox icon={<BookOpen size={18} />} tone='primarySoft' size={40} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            strong
                            style={{ display: "block", fontSize: 15, lineHeight: 1.4 }}
                          >
                            {item.name}
                          </Text>
                          <Flex gap={6} wrap style={{ marginTop: 6 }}>
                            <Tag color='blue' style={{ margin: 0 }}>
                              {item.bank_type || "Ujian"}
                            </Tag>
                            <Tag color='green' style={{ margin: 0 }}>
                              Aktif
                            </Tag>
                            {attendanceTag ? (
                              <Tag color={attendanceTag.color} style={{ margin: 0 }}>
                                {attendanceTag.label}
                              </Tag>
                            ) : null}
                          </Flex>
                        </div>
                      </Flex>

                      <Flex vertical gap={6}>
                        <MetaLine icon={<BookOpen size={14} />}>
                          {item.subject_name || "Mata pelajaran belum tersedia"}
                        </MetaLine>
                        <MetaLine icon={<UserRound size={14} />}>
                          {item.teacher_name || "Guru belum tersedia"}
                        </MetaLine>
                        <MetaLine icon={<Timer size={14} />}>
                          Durasi {item.duration_minutes || 0} menit
                        </MetaLine>
                      </Flex>

                      <Flex vertical gap={8} style={{ marginTop: "auto" }}>
                        {hasTaken ? (
                          <Tooltip
                            title={
                              localAnswers
                                ? pendingCount > 0
                                  ? `${localCount} jawaban di perangkat ini, ${pendingCount} belum terkirim. Serahkan file ke pengawas bila tidak bisa terkirim.`
                                  : `${localCount} jawaban tersimpan di perangkat ini`
                                : "Jawaban ujian ini tidak tersimpan di perangkat ini"
                            }
                          >
                            <Button
                              block
                              icon={<Download size={16} />}
                              disabled={!localAnswers}
                              onClick={() => handleDownload(item)}
                              aria-label={`Download jawaban ujian ${item.name}`}
                            >
                              Download Jawaban
                            </Button>
                          </Tooltip>
                        ) : null}
                        <Button
                          type='primary'
                          block
                          onClick={() => openJoinModal(item)}
                          aria-label={`Ikuti ujian ${item.name}`}
                        >
                          Ikuti Ujian
                          <ArrowRight size={16} />
                        </Button>
                      </Flex>
                    </div>
                  </Col>
                  );
                })}
              </Row>
            ) : (
              <Empty
                style={{ padding: "24px 0" }}
                description={
                  normalizedSearch
                    ? "Tidak ada ujian yang cocok. Coba kata kunci lain."
                    : "Belum ada jadwal ujian untuk kelas Anda. Tanyakan jadwal ke guru atau wali kelas."
                }
              >
                {normalizedSearch ? (
                  <Button onClick={() => setSearch("")}>Hapus pencarian</Button>
                ) : null}
              </Empty>
            )}
          </MuseCard>
        </Flex>
      </MotionDiv>

      <JoinExamModal
        open={isJoinOpen}
        onClose={closeJoinModal}
        exam={activeExam}
      />
    </>
  );
};

export default StudentExamList;
