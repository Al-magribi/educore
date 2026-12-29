// Kurs harian USD -> IDR (referensi Bank Sentral Eropa via Frankfurter, tanpa API key).
// Permintaan hanya berisi rentang tanggal, tidak ada data pengguna.
const API_URL = "https://api.frankfurter.dev/v1";
const TIMEOUT_MS = 5000;
const REFRESH_MS = 6 * 60 * 60 * 1000;
const RETRY_MS = 10 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

// { from, expiresAt, promise }: satu rentang untuk semua guru, tanggal awal terlama yang pernah diminta.
let cache = null;

const shiftDate = (date, days) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const fetchRates = async (from) => {
  const response = await fetch(`${API_URL}/${from}..?base=USD&symbols=IDR`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`status ${response.status}`);
  const { rates } = await response.json();
  const list = Object.entries(rates || {})
    .map(([date, value]) => ({ date, rate: Number(value?.IDR) }))
    .filter((item) => item.rate > 0)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!list.length) throw new Error("data kurs kosong");
  return list;
};

/**
 * Kurs sejak `date` (YYYY-MM-DD), urut tanggal: [{ date, rate }].
 * Mengembalikan null bila layanan kurs tidak bisa dihubungi, supaya laporan tetap tampil dalam USD.
 */
export const getUsdIdrRates = (date) => {
  // Mundur 10 hari agar akhir pekan/libur panjang di awal rentang tetap punya kurs sebelumnya.
  const wanted = shiftDate(date, -10);
  if (cache && Date.now() < cache.expiresAt && cache.from <= wanted) return cache.promise;

  const from = cache && cache.from < wanted ? cache.from : wanted;
  const entry = { from, expiresAt: Date.now() + REFRESH_MS };
  entry.promise = fetchRates(from).catch((error) => {
    console.error(`[ERROR] Kurs USD-IDR: ${error.message}`);
    entry.expiresAt = Date.now() + RETRY_MS;
    return null;
  });
  cache = entry;
  return entry.promise;
};

/** Kurs pada `date`, atau hari kerja terakhir sebelumnya bila libur. */
export const findRate = (rates, date) =>
  (rates.findLast((item) => item.date <= date) || rates[0]).rate;
