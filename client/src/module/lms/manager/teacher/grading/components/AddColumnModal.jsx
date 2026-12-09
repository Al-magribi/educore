import { useEffect } from "react";
import { Alert, DatePicker, Form, Select } from "antd";
import dayjs from "dayjs";
import { CalendarPlus, RefreshCw } from "lucide-react";

import { FormModal } from "../../../../../../components/ui/muse/DataSection";
import { MONTH_NAMES, semesterOfMonth } from "../gradingUtils";

/**
 * Tanggal + bab untuk penilaian baru (input manual atau ambil dari ujian).
 * Formatif wajib bab, sumatif boleh tanpa bab (mis. PTS).
 */
const AddColumnModal = ({ open, kind, mode = "input", chapters = [], onCancel, onConfirm }) => {
  const [form] = Form.useForm();
  const requireChapter = kind === "formative";
  const isSync = mode === "sync";

  useEffect(() => {
    if (open) form.setFieldsValue({ date: dayjs(), chapterId: undefined });
  }, [form, open]);

  const handleFinish = ({ date, chapterId }) => {
    const chapter = chapters.find((item) => String(item.id) === String(chapterId));
    onConfirm({
      date: date.format("YYYY-MM-DD"),
      monthName: MONTH_NAMES[date.month()],
      semester: semesterOfMonth(date.month() + 1),
      chapterId: chapterId || null,
      chapterTitle: chapter?.title || null,
    });
  };

  return (
    <FormModal
      open={open}
      onCancel={onCancel}
      onOk={form.submit}
      icon={isSync ? <RefreshCw size={16} /> : <CalendarPlus size={16} />}
      title={isSync ? "Ambil Nilai dari Ujian" : "Tambah Penilaian"}
      description={
        isSync
          ? "Pilih tanggal dan bab, lalu pilih jadwal ujian CBT."
          : "Kolom baru muncul di tabel. Isi nilai siswa lalu klik Simpan."
      }
      okText={isSync ? "Pilih Ujian" : "Tambah Kolom"}
    >
      <Form form={form} layout='vertical' onFinish={handleFinish} requiredMark={false}>
        <Form.Item
          name='date'
          label='Tanggal penilaian'
          rules={[{ required: true, message: "Tanggal wajib dipilih." }]}
          extra='Bulan dan semester mengikuti tanggal ini.'
        >
          <DatePicker format='DD/MM/YYYY' style={{ width: "100%" }} allowClear={false} />
        </Form.Item>
        <Form.Item
          name='chapterId'
          label={requireChapter ? "Bab" : "Bab (opsional)"}
          rules={requireChapter ? [{ required: true, message: "Bab wajib dipilih." }] : []}
        >
          <Select
            allowClear={!requireChapter}
            showSearch
            optionFilterProp='label'
            placeholder={requireChapter ? "Pilih bab" : "Tanpa bab, mis. PTS"}
            options={chapters.map((chapter) => ({ value: chapter.id, label: chapter.title }))}
            notFoundContent='Belum ada bab pada mapel ini'
          />
        </Form.Item>
        {requireChapter && !chapters.length ? (
          <Alert
            type='info'
            showIcon
            title='Mapel ini belum punya bab. Tambahkan bab di menu Pembelajaran terlebih dahulu.'
          />
        ) : null}
      </Form>
    </FormModal>
  );
};

export default AddColumnModal;
