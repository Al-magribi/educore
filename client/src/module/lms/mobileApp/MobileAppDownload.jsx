import { Alert, Button, Flex, Steps, Typography } from "antd";
import { Download, Smartphone } from "lucide-react";

import { CardTitle, MuseCard } from "../../../components/ui/muse";
import PageHeader from "../../../components/ui/PageHeader";

const { Paragraph, Text } = Typography;

// Selalu mengarah ke rilis terbaru di GitHub: rilis baru cukup mengunggah aset
// bernama sama, tanpa mengubah website (mobile/README.md "Rilis APK").
const APK_URL =
  "https://github.com/Al-magribi/educore/releases/latest/download/EduCore.apk";

const MobileAppDownload = () => {
  const steps = [
    {
      title: "Unduh aplikasi",
      content: "Buka halaman ini dari HP Android, lalu ketuk Unduh Aplikasi.",
    },
    {
      title: "Pasang",
      content:
        "Buka file EduCore.apk yang sudah terunduh. Bila Android meminta izin memasang aplikasi dari browser, izinkan, lalu ketuk Instal.",
    },
    {
      title: "Masukkan alamat sekolah",
      content: (
        <Paragraph
          copyable={{
            text: window.location.host,
            tooltips: ["Salin alamat", "Tersalin"],
          }}
          style={{ marginBottom: 0 }}
        >
          Isi alamat sekolah dengan <Text strong>{window.location.host}</Text>
        </Paragraph>
      ),
    },
    {
      title: "Masuk",
      content: "Gunakan username dan password yang sama dengan website ini.",
    },
  ];

  return (
    <Flex vertical gap={24}>
      <PageHeader
        title='Aplikasi Android'
        description='Aplikasi EduCore untuk siswa dan orang tua.'
        extra={
          <Button type='primary' href={APK_URL} icon={<Download size={16} />}>
            Unduh Aplikasi
          </Button>
        }
      />
      <MuseCard
        title={<CardTitle icon={<Smartphone size={16} />} title='Cara memasang' />}
      >
        <Flex vertical gap={24}>
          <Steps
            orientation='vertical'
            items={steps.map((step) => ({ ...step, status: "process" }))}
          />
          <Alert
            type='info'
            showIcon
            title='Hanya untuk HP Android 7.0 ke atas'
            description='Pengguna iPhone tetap bisa memakai website ini. Bila pemasangan ditolak oleh HP, hubungi admin sekolah.'
          />
        </Flex>
      </MuseCard>
    </Flex>
  );
};

export default MobileAppDownload;
