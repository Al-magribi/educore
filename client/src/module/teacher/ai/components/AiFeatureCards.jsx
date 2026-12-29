import { Col, Divider, Flex, Form, InputNumber, Row, Segmented, Select, Switch, Typography } from "antd";
import { FileCheck2, FileText, Mic2 } from "lucide-react";

import { CardTitle, IconBox, MuseCard } from "../../../../components/ui/muse";
import { museColors } from "../../../../config/theme";
import {
  audioModelOptions,
  cardHeaderStyles,
  languageOptions,
  textModelOptions,
} from "../constants";

const { Text } = Typography;

const renderModelOption = ({ data }) => (
  <div>
    <div>{data.label}</div>
    <Text type='secondary' style={{ fontSize: 12, whiteSpace: "normal" }}>
      {data.hint}
    </Text>
  </div>
);

const FeatureSwitch = ({ name, icon, title, description }) => (
  <Flex align='center' gap={12}>
    <IconBox icon={icon} tone='primarySoft' size={40} />
    <div style={{ flex: 1, minWidth: 0 }}>
      <Text strong style={{ display: "block" }}>
        {title}
      </Text>
      <Text type='secondary' style={{ display: "block", fontSize: 12 }}>
        {description}
      </Text>
    </div>
    <Form.Item name={["features", name]} valuePropName='checked' noStyle>
      <Switch aria-label={`Aktifkan ${title}`} />
    </Form.Item>
  </Flex>
);

const AiFeatureCards = () => {
  const form = Form.useFormInstance();
  const features = Form.useWatch("features", { form, preserve: true });
  const textDisabled = !features?.question_generator && !features?.essay_grader;
  const audioDisabled = !features?.speech_to_text;

  return (
    <Flex vertical gap={24}>
      <MuseCard
        styles={cardHeaderStyles}
        title={<CardTitle title='Soal & Penilaian' description='Fitur AI untuk bank soal dan ujian' />}
      >
        <Flex vertical gap={16}>
          <FeatureSwitch
            name='question_generator'
            icon={<FileText size={18} />}
            title='Generator Soal'
            description='Menyusun draf soal dari topik dan tingkat kelas.'
          />
          <FeatureSwitch
            name='essay_grader'
            icon={<FileCheck2 size={18} />}
            title='Koreksi Esai'
            description='Memberi saran skor dan alasan untuk jawaban uraian.'
          />
        </Flex>
        <Divider style={{ margin: "16px 0" }} />
        <Form.Item name='default_model_text' label='Model AI' style={{ marginBottom: 0 }}>
          <Select
            disabled={textDisabled}
            options={textModelOptions}
            optionRender={renderModelOption}
          />
        </Form.Item>
      </MuseCard>

      <MuseCard
        styles={cardHeaderStyles}
        title={<CardTitle title='Suara' description='Mengubah rekaman suara menjadi teks' />}
      >
        <FeatureSwitch
          name='speech_to_text'
          icon={<Mic2 size={18} />}
          title='Suara ke Teks'
          description='Transkripsi langsung di browser atau dari file rekaman.'
        />
        <Divider style={{ margin: "16px 0" }} />
        <Row gutter={16}>
          <Col xs={24} md={12}>
            <Form.Item name='default_mode' label='Mode bawaan'>
              <Segmented
                block
                style={{ background: museColors.bgSoft }}
                disabled={audioDisabled}
                options={[
                  { label: "Langsung", value: "live" },
                  { label: "File (AI)", value: "ai" },
                ]}
              />
            </Form.Item>
          </Col>
          <Col xs={24} md={12}>
            <Form.Item name='default_language' label='Bahasa'>
              <Select disabled={audioDisabled} options={languageOptions} />
            </Form.Item>
          </Col>
          <Col xs={24}>
            <Form.Item name='default_model_audio' label='Model AI'>
              <Select
                disabled={audioDisabled}
                options={audioModelOptions}
                optionRender={renderModelOption}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item
              name='max_audio_duration_seconds'
              label='Durasi maksimum'
              extra='Minimal 30 detik'
              rules={[{ required: true, message: "Isi durasi maksimum" }]}
            >
              <InputNumber
                disabled={audioDisabled}
                min={30}
                step={30}
                precision={0}
                suffix='detik'
                style={{ width: "100%" }}
              />
            </Form.Item>
          </Col>
          <Col xs={24} sm={12}>
            <Form.Item
              name='max_audio_file_size_mb'
              label='Ukuran file maksimum'
              extra='Antara 1 sampai 25 MB'
              rules={[{ required: true, message: "Isi ukuran file maksimum" }]}
            >
              <InputNumber
                disabled={audioDisabled}
                min={1}
                max={25}
                precision={0}
                suffix='MB'
                style={{ width: "100%" }}
              />
            </Form.Item>
          </Col>
        </Row>
      </MuseCard>
    </Flex>
  );
};

export default AiFeatureCards;
