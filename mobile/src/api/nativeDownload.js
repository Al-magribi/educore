// Pengunduh asli untuk createDownloader (src/api/download.js): simpan ke cache
// aplikasi dengan expo-file-system. Berkas lama bernama sama ditimpa.
import { Directory, File, Paths } from "expo-file-system";

const DOWNLOAD_DIR = "unduhan";

/** @returns {Promise<string>} uri lokal berkas */
export async function downloadToCache(url, fileName, headers) {
  const dir = new Directory(Paths.cache, DOWNLOAD_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const target = new File(dir, fileName);
  const file = await File.downloadFileAsync(url, target, {
    headers,
    idempotent: true,
  });
  return file.uri;
}

/** Buka berkas lokal di penampil bawaan (PDF/gambar). False bila tidak ada aplikasi. */
export async function openLocalFile(uri) {
  const file = new File(uri);
  if (!(await file.canPreview())) return false;
  await file.preview();
  return true;
}
