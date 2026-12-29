import { Alert, Button, Flex, Form, Input, Typography } from "antd";
import { KeyRound, PlugZap, ShieldCheck } from "lucide-react";

import { CardTitle, IconBox, MuseCard } from "../../../../components/ui/muse";
import { museColors, museRadius } from "../../../../config/theme";
import { cardHeaderStyles } from "../constants";

const { Link, Text } = Typography;

const AiKeyCard = ({
  config,
  isEditing,
  onEdit,
  onCancelEdit,
  isTesting,
  onTest,
  testResult,
}) => {
  const hasKey = Boolean(config?.has_api_key);
  const showInput = !hasKey || isEditing;
  const typedKey = Form.useWatch("api_key");

  return (
    <MuseCard
      styles={cardHeaderStyles}
      title={
        <CardTitle
          icon={<KeyRound size={16} />}
          title='API Key OpenAI'
          description='Dipakai bersama oleh semua fitur AI Anda'
        />
      }
    >
      <Flex vertical gap={16}>
        {hasKey ? (
          <Flex
            align='center'
            gap={12}
            style={{
              padding: 12,
              borderRadius: museRadius.item,
              border: `1px solid ${museColors.divider}`,
            }}
          >
            <IconBox icon={<ShieldCheck size={18} />} tone='primarySoft' size={36} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <Text type='secondary' style={{ display: "block", fontSize: 12 }}>
                Key tersimpan
              </Text>
              <Text strong ellipsis style={{ display: "block" }}>
                {config.api_key_hint || "Tersedia"}
              </Text>
            </div>
            <Button onClick={isEditing ? onCancelEdit : onEdit}>
              {isEditing ? "Batal" : "Ganti"}
            </Button>
          </Flex>
        ) : (
          <ol style={{ margin: 0, paddingLeft: 20, color: museColors.textBody }}>
            <li>
              Buat API key di{" "}
              <Link href='https://platform.openai.com/api-keys' target='_blank' rel='noreferrer'>
                platform.openai.com
              </Link>
            </li>
            <li>Tempel key di bawah ini, lalu uji koneksinya</li>
            <li>Simpan perubahan</li>
          </ol>
        )}

        {showInput ? (
          <div>
            <Form.Item
              name='api_key'
              label={hasKey ? "API key baru" : "API key"}
              style={{ marginBottom: 12 }}
            >
              <Input.Password
                autoFocus={isEditing}
                autoComplete='new-password'
                placeholder='sk-...'
              />
            </Form.Item>
            <Button
              block
              icon={<PlugZap size={16} />}
              disabled={!typedKey?.trim()}
              loading={isTesting}
              onClick={onTest}
            >
              Uji Key Ini
            </Button>
          </div>
        ) : null}

        {testResult ? (
          <Alert showIcon type={testResult.type} title={testResult.message} />
        ) : null}

        <Text type='secondary' style={{ fontSize: 12 }}>
          Key disimpan terenkripsi di server dan tidak ditampilkan lagi. Biaya pemakaian ditagih
          OpenAI ke akun pemilik key.
        </Text>
      </Flex>
    </MuseCard>
  );
};

export default AiKeyCard;
