import { useEffect, useRef, useState } from "react";
import { Affix, Alert, App, Button, Col, Flex, Form, Grid, Row, Skeleton, Typography } from "antd";
import { ChartColumn, Save, Settings } from "lucide-react";

import { MuseCard, PageTabs } from "../../../components/ui/muse";
import { museColors, museRadius, museShadow } from "../../../config/theme";
import {
  useGetAiConfigQuery,
  useTestAiConnectionMutation,
  useUpdateAiConfigMutation,
} from "../../../service/ai/ApiAiConfig";
import { getErrorMessage, initialValues, toFormValues } from "./constants";
import AiFeatureCards from "./components/AiFeatureCards";
import AiKeyCard from "./components/AiKeyCard";
import AiStatusCard from "./components/AiStatusCard";
import AiUsageReport from "./components/AiUsageReport";

const { Text } = Typography;
const { useBreakpoint } = Grid;

const AiConfig = () => {
  const { message } = App.useApp();
  const isMobile = !useBreakpoint().md;
  const [form] = Form.useForm();
  const [isDirty, setIsDirty] = useState(false);
  const [isEditingKey, setIsEditingKey] = useState(false);
  const [testResult, setTestResult] = useState(null);
  const dirtyRef = useRef(false);

  const { data: config, error, isLoading, isFetching, refetch } = useGetAiConfigQuery();
  const [updateAiConfig, { isLoading: isSaving }] = useUpdateAiConfigMutation();
  const [testAiConnection, { isLoading: isTesting }] = useTestAiConnectionMutation();

  const markDirty = (value) => {
    dirtyRef.current = value;
    setIsDirty(value);
  };

  // Uji koneksi memuat ulang config; isian yang belum disimpan tidak boleh tertimpa.
  useEffect(() => {
    if (config && !dirtyRef.current) form.setFieldsValue(toFormValues(config));
  }, [config, form]);

  const handleValuesChange = (changed) => {
    markDirty(true);
    if ("api_key" in changed) setTestResult(null);
  };

  const handleReset = () => {
    form.setFieldsValue(toFormValues(config));
    form.setFields([
      { name: "max_audio_duration_seconds", errors: [] },
      { name: "max_audio_file_size_mb", errors: [] },
    ]);
    setIsEditingKey(false);
    setTestResult(null);
    markDirty(false);
  };

  const handleEditKey = () => {
    setTestResult(null);
    setIsEditingKey(true);
  };

  const handleCancelKey = () => {
    form.setFieldValue("api_key", undefined);
    setIsEditingKey(false);
    setTestResult(null);
  };

  const handleSave = async () => {
    try {
      // `true`: sertakan field yang sedang tidak tampil (tab Pemakaian terbuka).
      await updateAiConfig({ ...form.getFieldsValue(true), provider: "openai" }).unwrap();
      form.setFieldValue("api_key", undefined);
      setIsEditingKey(false);
      setTestResult(null);
      markDirty(false);
      message.success("Pengaturan AI berhasil disimpan");
    } catch (saveError) {
      message.error(getErrorMessage(saveError, "Gagal menyimpan pengaturan AI"));
    }
  };

  const handleTest = async () => {
    const apiKey = form.getFieldValue("api_key")?.trim();
    setTestResult(null);
    try {
      await testAiConnection({ api_key: apiKey || undefined }).unwrap();
      setTestResult({
        type: "success",
        message: apiKey
          ? "Key valid. Simpan perubahan agar key ini dipakai."
          : "Koneksi ke OpenAI berhasil.",
      });
    } catch (testError) {
      setTestResult({
        type: "error",
        message: getErrorMessage(testError, "Koneksi ke OpenAI gagal diuji"),
      });
    }
    refetch();
  };

  const renderSettings = () => {
    if (isLoading) {
      return (
        <MuseCard>
          <Skeleton active avatar paragraph={{ rows: 8 }} />
        </MuseCard>
      );
    }

    if (!config) {
      return (
        <MuseCard>
          <Alert
            type='error'
            showIcon
            title={getErrorMessage(error, "Pengaturan AI gagal dimuat")}
            action={
              <Button size='small' loading={isFetching} onClick={refetch}>
                Coba Lagi
              </Button>
            }
          />
        </MuseCard>
      );
    }

    const gap = isMobile ? 16 : 24;
    return (
      <Flex vertical gap={gap}>
        <AiStatusCard config={config} isTesting={isTesting} onTest={handleTest} />
        <Row gutter={[gap, gap]}>
          <Col xs={24} xl={10}>
            <AiKeyCard
              config={config}
              isEditing={isEditingKey}
              onEdit={handleEditKey}
              onCancelEdit={handleCancelKey}
              isTesting={isTesting}
              onTest={handleTest}
              testResult={testResult}
            />
          </Col>
          <Col xs={24} xl={14}>
            <AiFeatureCards />
          </Col>
        </Row>
      </Flex>
    );
  };

  return (
    <Form
      form={form}
      layout='vertical'
      initialValues={initialValues}
      onValuesChange={handleValuesChange}
      onFinish={handleSave}
    >
      <PageTabs
        title='AI Assistant'
        description='Hubungkan akun OpenAI Anda untuk membuat soal, mengoreksi esai, dan mengubah suara ke teks.'
        items={[
          {
            key: "settings",
            label: "Pengaturan",
            icon: <Settings size={14} />,
            render: renderSettings,
          },
          {
            key: "usage",
            label: "Pemakaian",
            icon: <ChartColumn size={14} />,
            render: () => <AiUsageReport />,
          },
        ]}
      />

      {/* Affix, bukan position: sticky, karena konten AppLayout memakai overflow-x: hidden. */}
      {isDirty ? (
        <Affix offsetBottom={16} style={{ marginTop: 24 }}>
          <Flex
            role='status'
            align='center'
            justify='space-between'
            gap={12}
            wrap
            style={{
              padding: "12px 16px",
              borderRadius: museRadius.card,
              background: "#fff",
              border: `1px solid ${museColors.divider}`,
              boxShadow: museShadow.icon,
            }}
          >
            <Text strong>Perubahan belum disimpan</Text>
            <Flex gap={8} style={isMobile ? { width: "100%" } : undefined}>
              <Button onClick={handleReset} disabled={isSaving} style={{ flex: 1 }}>
                Batalkan
              </Button>
              <Button
                type='primary'
                htmlType='submit'
                loading={isSaving}
                icon={<Save size={16} />}
                style={{ flex: 1 }}
              >
                Simpan
              </Button>
            </Flex>
          </Flex>
        </Affix>
      ) : null}
    </Form>
  );
};

export default AiConfig;
