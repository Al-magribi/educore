// Klien Expo Push Service (gratis, tanpa SDK). Kredensial FCM ada di EAS, jadi
// server sekolah cukup mengirim token perangkat ke exp.host.
// Dokumentasi: https://docs.expo.dev/push-notifications/sending-notifications/

const PUSH_URL = "https://exp.host/--/api/v2/push/send";
const RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";
const REQUEST_TIMEOUT_MS = 15 * 1000;

export const PUSH_BATCH_SIZE = 100; // batas Expo per request send
export const RECEIPT_BATCH_SIZE = 1000; // batas Expo per request getReceipts

const EXPO_TOKEN_PATTERN = /^Expo(nent)?PushToken\[[^\]\s]+\]$/;

export const isExpoPushToken = (value) =>
  typeof value === "string" && value.length <= 200 && EXPO_TOKEN_PATTERN.test(value);

export const chunk = (items, size) => {
  const out = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

// Error sementara (rate limit, 5xx, jaringan): job boleh di-retry.
export class TransientPushError extends Error {}

const buildHeaders = () => {
  const headers = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  // "Enhanced push security" (RANCANGAN.md §10): opsional per server sekolah.
  if (process.env.EXPO_ACCESS_TOKEN) {
    headers.Authorization = `Bearer ${process.env.EXPO_ACCESS_TOKEN}`;
  }
  return headers;
};

const postJson = async (url, body) => {
  let response;
  try {
    response = await fetch(url, {
      method: "POST",
      headers: buildHeaders(),
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
  } catch (error) {
    throw new TransientPushError(`Expo tidak bisa dihubungi: ${error.message}`);
  }

  if (response.status === 429 || response.status >= 500) {
    throw new TransientPushError(`Expo membalas HTTP ${response.status}`);
  }

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    // 4xx selain 429: request kita salah; retry tidak akan menolong.
    const detail = payload?.errors?.[0]?.message || `HTTP ${response.status}`;
    throw new Error(`Expo menolak request: ${detail}`);
  }
  return payload;
};

/**
 * Kirim maksimal PUSH_BATCH_SIZE pesan. Hasilnya sejajar dengan `messages`:
 * { status: "ok", id } atau { status: "error", message, details: { error } }.
 */
export const sendExpoMessages = async (messages) => {
  const payload = await postJson(PUSH_URL, messages);
  const tickets = Array.isArray(payload?.data) ? payload.data : [];
  if (tickets.length !== messages.length) {
    throw new TransientPushError("Jumlah tiket dari Expo tidak sesuai jumlah pesan.");
  }
  return tickets;
};

/** Ambil receipt untuk maksimal RECEIPT_BATCH_SIZE id tiket: { [id]: receipt }. */
export const getExpoReceipts = async (ids) => {
  const payload = await postJson(RECEIPTS_URL, { ids });
  return payload?.data && typeof payload.data === "object" ? payload.data : {};
};
