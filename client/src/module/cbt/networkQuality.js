// Kualitas koneksi siswa saat ujian, dari waktu bolak-balik (RTT) permintaan
// ke server. Dipakai halaman ujian siswa dan tab Kehadiran pengawas.
export const NETWORK_LEVELS = {
  kuat: { label: "Sinyal kuat", bars: 4, tone: "success" },
  sedang: { label: "Sinyal sedang", bars: 3, tone: "primary" },
  lemah: { label: "Sinyal lemah", bars: 2, tone: "warning" },
  buruk: { label: "Sinyal buruk", bars: 1, tone: "danger" },
  offline: { label: "Tidak ada koneksi", bars: 0, tone: "danger" },
};

export const qualityFromRtt = (rttMs, online = true) => {
  if (!online) return "offline";
  if (!Number.isFinite(rttMs)) return "offline";
  if (rttMs < 300) return "kuat";
  if (rttMs < 800) return "sedang";
  if (rttMs < 2000) return "lemah";
  return "buruk";
};

// Laporan lebih tua dari ini dianggap terputus (siswa melapor tiap 15 detik).
export const NETWORK_STALE_SECONDS = 45;
export const NETWORK_PING_INTERVAL_MS = 15000;
