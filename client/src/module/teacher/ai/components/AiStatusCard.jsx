import { Button, Flex, Form, Grid, Switch, Tag, Typography } from "antd";
import { CircleAlert, CircleCheck, KeyRound, PlugZap, PowerOff } from "lucide-react";

import { IconBox, MuseCard } from "../../../../components/ui/muse";
import { museColors, museRadius } from "../../../../config/theme";
import { formatDateTime } from "../constants";

const { Text } = Typography;
const { useBreakpoint } = Grid;

const getStatus = (config) => {
  if (!config?.has_api_key) {
    return {
      tone: "warning",
      icon: <KeyRound size={24} />,
      title: "Belum terhubung",
      description: "Masukkan API key OpenAI untuk mulai memakai fitur AI.",
    };
  }
  if (!config.is_active) {
    return {
      tone: "bgSoft",
      icon: <PowerOff size={24} />,
      title: "AI sedang dinonaktifkan",
      description: "API key tetap tersimpan. Aktifkan kembali kapan saja.",
    };
  }
  if (config.last_test_status === "failed") {
    return {
      tone: "danger",
      icon: <CircleAlert size={24} />,
      title: "Koneksi bermasalah",
      description: config.last_test_message || "Tes terakhir gagal. Periksa API key Anda.",
    };
  }
  if (config.last_test_status === "success") {
    return {
      tone: "success",
      icon: <CircleCheck size={24} />,
      title: "Siap digunakan",
      description: "Koneksi ke OpenAI berhasil.",
    };
  }
  return {
    tone: "primary",
    icon: <PlugZap size={24} />,
    title: "Koneksi belum diuji",
    description: "Uji koneksi untuk memastikan API key bisa dipakai.",
  };
};

/** Status koneksi + saklar utama. Status mengikuti data tersimpan, bukan isian form. */
const AiStatusCard = ({ config, isTesting, onTest }) => {
  const isMobile = !useBreakpoint().md;
  const status = getStatus(config);

  return (
    <MuseCard styles={{ body: { padding: isMobile ? 16 : 24 } }}>
      <Flex vertical={isMobile} align={isMobile ? "stretch" : "center"} gap={isMobile ? 16 : 24}>
        <Flex align='center' gap={16} style={{ flex: 1, minWidth: 0 }}>
          <IconBox icon={status.icon} tone={status.tone} />
          <div style={{ minWidth: 0 }}>
            <Flex align='center' gap={8} wrap>
              <Text strong style={{ fontSize: 16 }}>
                {status.title}
              </Text>
              <Tag style={{ margin: 0 }}>OpenAI</Tag>
            </Flex>
            <Text style={{ display: "block", color: museColors.textBody, overflowWrap: "anywhere" }}>
              {status.description}
            </Text>
            {config?.last_test_at ? (
              <Text type='secondary' style={{ fontSize: 12 }}>
                Tes terakhir {formatDateTime(config.last_test_at)}
              </Text>
            ) : null}
          </div>
        </Flex>

        <Flex align='center' justify='space-between' gap={16}>
          <Flex
            align='center'
            gap={12}
            style={{
              height: 40,
              padding: "0 12px",
              borderRadius: museRadius.base,
              background: museColors.bgSoft,
            }}
          >
            <Text strong>Aktifkan AI</Text>
            <Form.Item name='is_active' valuePropName='checked' noStyle>
              <Switch aria-label='Aktifkan AI' />
            </Form.Item>
          </Flex>
          {config?.has_api_key ? (
            <Button icon={<PlugZap size={16} />} loading={isTesting} onClick={onTest}>
              Uji Koneksi
            </Button>
          ) : null}
        </Flex>
      </Flex>
    </MuseCard>
  );
};

export default AiStatusCard;
