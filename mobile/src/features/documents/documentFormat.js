// Util berkas siswa: ukuran, validasi berkas yang dipilih, dan jenis MIME.

const MIME_BY_EXTENSION = {
  pdf: "application/pdf",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
};

/** Default bila server lama tidak mengirim batas (sama dengan server). */
export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
export const DEFAULT_EXTENSIONS = ["pdf", "jpg", "jpeg", "png"];

export const PICKER_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png"];

/** "340 KB", "1,2 MB". */
export function formatFileSize(bytes) {
  const size = Number(bytes);
  if (!Number.isFinite(size) || size <= 0) return "";
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  const mb = size / (1024 * 1024);
  return `${mb.toFixed(1).replace(".", ",").replace(/,0$/, "")} MB`;
}

export function extensionOf(name) {
  const match = /\.([a-z0-9]+)$/i.exec(String(name ?? ""));
  return match ? match[1].toLowerCase() : "";
}

/**
 * Asset dari expo-document-picker → { file } untuk FormData atau { error }.
 * @param {{ uri: string, name?: string, mimeType?: string, size?: number }} asset
 * @param {{ maxBytes?: number, extensions?: string[] }} [limits]
 */
export function toUploadFile(asset, limits = {}) {
  const maxBytes = limits.maxBytes || DEFAULT_MAX_BYTES;
  const extensions = limits.extensions?.length ? limits.extensions : DEFAULT_EXTENSIONS;

  const ext = extensionOf(asset?.name);
  if (!asset?.uri || !extensions.includes(ext)) {
    return { error: "Format berkas tidak didukung. Pilih PDF, JPG, atau PNG." };
  }
  if (Number(asset.size) > maxBytes) {
    return {
      error: `Ukuran berkas ${formatFileSize(asset.size)}, melebihi batas ${formatFileSize(maxBytes)}.`,
    };
  }
  return {
    file: {
      uri: asset.uri,
      name: asset.name,
      type: asset.mimeType || MIME_BY_EXTENSION[ext] || "application/octet-stream",
    },
  };
}
