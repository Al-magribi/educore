export const audioModelOptions = [
  {
    label: "gpt-4o-mini-transcribe",
    value: "gpt-4o-mini-transcribe",
    hint: "Lebih hemat, cocok untuk pemakaian harian",
  },
  {
    label: "gpt-4o-transcribe",
    value: "gpt-4o-transcribe",
    hint: "Lebih teliti, biaya lebih tinggi",
  },
];

export const textModelOptions = [
  {
    label: "gpt-4.1-mini",
    value: "gpt-4.1-mini",
    hint: "Seimbang antara kualitas dan biaya",
  },
  { label: "gpt-4.1", value: "gpt-4.1", hint: "Paling teliti, biaya lebih tinggi" },
  { label: "gpt-4o-mini", value: "gpt-4o-mini", hint: "Paling hemat" },
];

/** Header card sejajar dengan isi card (padding 16). */
export const cardHeaderStyles = { header: { padding: "12px 16px 4px" } };

export const languageOptions = [
  { label: "Bahasa Indonesia", value: "id" },
  { label: "Bahasa Inggris", value: "en" },
];

export const FEATURE_LABELS = {
  question_generator: "Generator Soal",
  essay_grader: "Koreksi Esai",
  speech_to_text: "Suara ke Teks",
};

export const initialValues = {
  provider: "openai",
  default_mode: "live",
  default_language: "id",
  default_model_text: "gpt-4.1-mini",
  default_model_audio: "gpt-4o-mini-transcribe",
  max_audio_duration_seconds: 300,
  max_audio_file_size_mb: 20,
  is_active: true,
  features: {
    question_generator: true,
    essay_grader: true,
    speech_to_text: true,
  },
};

/** Nilai form dari respons server. API key tidak pernah dikirim balik, jadi selalu kosong. */
export const toFormValues = (config) => ({
  ...Object.fromEntries(
    Object.entries(initialValues).map(([key, fallback]) => [key, config?.[key] ?? fallback]),
  ),
  api_key: undefined,
});

export const getErrorMessage = (error, fallback) =>
  error?.data?.message || error?.error || fallback;

export const formatNumber = (value) => Number(value || 0).toLocaleString("id-ID");

/** Biaya per proses sering di bawah 1 sen, jadi tampilkan sampai 4 desimal. Mulai US$1 cukup 2. */
export const formatUsd = (value) => {
  const amount = Number(value || 0);
  if (amount > 0 && amount < 0.0001) return "< US$0,0001";
  return `US$${amount.toLocaleString("id-ID", {
    minimumFractionDigits: 2,
    maximumFractionDigits: amount >= 1 ? 2 : 4,
  })}`;
};

export const formatIdr = (value) => {
  const amount = Number(value || 0);
  if (amount > 0 && amount < 1) return "< Rp1";
  return `Rp${Math.round(amount).toLocaleString("id-ID")}`;
};

/** Rupiah bila kurs tersedia, selain itu USD. */
export const formatCost = (idr, usd) => (idr == null ? formatUsd(usd) : formatIdr(idr));

/** Nilai USD asli + kurs yang dipakai, sebagai keterangan di bawah nilai rupiah. */
export const formatCostNote = (idr, usd) => {
  if (idr == null) return null;
  const rate = Number(usd) > 0 ? ` · kurs ${formatNumber(Math.round(idr / usd))}` : "";
  return `${formatUsd(usd)}${rate}`;
};

export const formatDate = (value) =>
  new Date(value).toLocaleDateString("id-ID", { dateStyle: "medium" });

export const formatDateTime = (value) =>
  value
    ? new Date(value).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })
    : "-";
