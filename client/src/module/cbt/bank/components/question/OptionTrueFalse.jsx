import React from "react";
import {
  Form,
  Card,
  InputNumber,
  Segmented,
  Button,
  Flex,
  Typography,
  Tag,
  Tooltip,
  Grid,
  Alert,
} from "antd";
import { Check, X, Plus, Trash2, ListChecks } from "lucide-react";
import TextEditor from "./TextEditor";
import { museColors, museRadius } from "../../../../../config/theme";

const { Text } = Typography;
const { useBreakpoint } = Grid;

const createEmptyStatement = () => ({
  content: "",
  is_correct: true,
  score_point: 1,
});

const isBlankHtml = (value) =>
  !String(value || "")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim() && !/<(img|audio|video)/i.test(String(value || ""));

const KEY_OPTIONS = [
  {
    value: true,
    label: (
      <Flex align='center' gap={6} style={{ padding: "0 4px" }}>
        <Check size={14} color={museColors.success} />
        Benar
      </Flex>
    ),
  },
  {
    value: false,
    label: (
      <Flex align='center' gap={6} style={{ padding: "0 4px" }}>
        <X size={14} color={museColors.danger} />
        Salah
      </Flex>
    ),
  },
];

// Soal format lama: pertanyaan itu sendiri adalah pernyataannya, opsi
// tersimpan sebagai "Benar" dan "Salah". Kunci diubah lewat opsi "Benar".
const LegacyTrueFalse = ({ form, onConvert }) => {
  const options = Form.useWatch("options", form) || [];
  const keyIsTrue = Boolean(options[0]?.is_correct);

  return (
    <Flex vertical gap={12}>
      {/* Daftarkan field options agar ikut terkirim saat form disimpan. */}
      <Form.List name='options'>{() => null}</Form.List>
      <Alert
        type='info'
        showIcon
        title='Soal Benar/Salah format lama'
        description='Pertanyaan di atas adalah pernyataannya, siswa memilih Benar atau Salah, dan bobot skor berlaku untuk seluruh soal. Ubah ke format pernyataan bila ingin beberapa pernyataan dengan poin masing-masing.'
      />
      <Form.Item label='Kunci' style={{ marginBottom: 0 }}>
        <Segmented
          options={KEY_OPTIONS}
          value={keyIsTrue}
          onChange={(value) =>
            form.setFieldValue("options", [
              { content: "Benar", is_correct: value },
              { content: "Salah", is_correct: !value },
            ])
          }
        />
      </Form.Item>
      <div>
        <Button icon={<ListChecks size={16} />} onClick={onConvert}>
          Ubah ke Format Pernyataan
        </Button>
      </div>
    </Flex>
  );
};

// Soal Benar / Salah: beberapa pernyataan, tiap pernyataan punya kunci
// (Benar/Salah) dan poinnya sendiri. Bobot soal = jumlah poin pernyataan.
const OptionTrueFalse = ({ form, legacy = false, onConvert }) => {
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const statements = Form.useWatch("options", form) || [];
  const totalPoints = statements.reduce(
    (sum, item) => sum + (Number(item?.score_point) || 0),
    0,
  );

  if (legacy) return <LegacyTrueFalse form={form} onConvert={onConvert} />;

  return (
    <Form.List name='options'>
      {(fields, { add, remove }) => (
        <Flex vertical gap={12}>
          {fields.map(({ key, name, ...restField }, index) => (
            <Card
              key={key}
              size='small'
              style={{
                borderRadius: museRadius.item,
                border: `1px solid ${museColors.divider}`,
                background: museColors.bgSoft,
              }}
              styles={{ body: { padding: 14 } }}
            >
              <Flex justify='space-between' align='center' gap={8} wrap style={{ marginBottom: 10 }}>
                <Text strong>Pernyataan {index + 1}</Text>
                <Tooltip title='Hapus pernyataan'>
                  <Button
                    danger
                    type='text'
                    aria-label={`Hapus pernyataan ${index + 1}`}
                    icon={<Trash2 size={16} />}
                    disabled={fields.length <= 1}
                    onClick={() => remove(name)}
                  />
                </Tooltip>
              </Flex>

              <Form.Item
                {...restField}
                name={[name, "content"]}
                rules={[
                  {
                    validator: (_, value) =>
                      isBlankHtml(value)
                        ? Promise.reject(new Error("Tulis isi pernyataan"))
                        : Promise.resolve(),
                  },
                ]}
                style={{ marginBottom: 12 }}
              >
                <TextEditor
                  placeholder='Tulis pernyataan. Toolbar sama dengan editor pertanyaan.'
                  height='200px'
                />
              </Form.Item>

              <Flex gap={12} wrap align='flex-end' vertical={isMobile}>
                <Form.Item
                  {...restField}
                  name={[name, "is_correct"]}
                  label='Kunci'
                  style={{ marginBottom: 0 }}
                >
                  <Segmented options={KEY_OPTIONS} />
                </Form.Item>
                <Form.Item
                  {...restField}
                  name={[name, "score_point"]}
                  label='Poin'
                  rules={[{ required: true, message: "Isi poin pernyataan" }]}
                  style={{ marginBottom: 0, width: isMobile ? "100%" : 140 }}
                >
                  <InputNumber min={0.5} step={0.5} style={{ width: "100%" }} />
                </Form.Item>
              </Flex>
            </Card>
          ))}

          <Button
            type='dashed'
            icon={<Plus size={16} />}
            onClick={() => add(createEmptyStatement())}
            style={{ borderRadius: museRadius.item, height: 42 }}
          >
            Tambah Pernyataan
          </Button>

          <Flex justify='space-between' align='center' gap={8} wrap>
            <Text type='secondary'>
              Siswa memilih Benar atau Salah untuk tiap pernyataan. Poin diberikan per
              pernyataan yang dijawab benar.
            </Text>
            <Tag color='blue' style={{ margin: 0, borderRadius: 999 }}>
              Bobot Soal: {Number(totalPoints.toFixed(2))}
            </Tag>
          </Flex>
        </Flex>
      )}
    </Form.List>
  );
};

export default OptionTrueFalse;
