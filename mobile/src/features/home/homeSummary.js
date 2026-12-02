// Isi kartu ringkasan Beranda (siswa & orang tua). Fungsi murni agar mudah diuji:
// menerima respons endpoint menu (bentuknya di RANCANGAN.md §4.5) dan
// mengembalikan { value, note, tone } untuk SummaryTile.
import { formatRupiah } from "../finance/financeFormat";
import { formatBalance } from "../points/pointFormat";

/** @typedef {{ value: string, note: string, tone?: "success"|"warning"|"danger" }} TileText */

/** @returns {TileText} */
export function billsTile(data) {
  const summary = data?.summary ?? {};
  const open = (summary.unpaid_count ?? 0) + (summary.partial_count ?? 0);
  const remaining = Number(summary.total_remaining) || 0;
  if (data?.notice && !data?.items?.length) return { value: "–", note: data.notice };
  if (remaining <= 0 && open === 0) {
    const pending = summary.pending_count ?? 0;
    return pending > 0
      ? { value: formatRupiah(0), note: `${pending} pembayaran menunggu verifikasi`, tone: "warning" }
      : { value: formatRupiah(0), note: "Semua tagihan lunas", tone: "success" };
  }
  return {
    value: formatRupiah(remaining),
    note: `${open} tagihan belum lunas`,
    tone: "danger",
  };
}

/** @returns {TileText} */
export function savingsTile(data) {
  if (data?.notice) return { value: formatRupiah(0), note: data.notice };
  const summary = data?.summary ?? {};
  const count = (summary.deposit_count ?? 0) + (summary.withdrawal_count ?? 0);
  return {
    value: formatRupiah(summary.balance ?? 0),
    note: count > 0 ? `${count} transaksi` : "Belum ada transaksi",
  };
}

/** Uang kas kelas (siswa): saldo kelas + iuran siswa sendiri. @returns {TileText} */
export function classCashTile(data) {
  if (data?.notice) return { value: "–", note: data.notice };
  const paid = Number(data?.contribution?.paid_total) || 0;
  return {
    value: formatRupiah(data?.summary?.balance ?? 0),
    note: paid > 0 ? `Iuranmu ${formatRupiah(paid)}` : "Belum ada iuran tercatat",
  };
}

/** @returns {TileText} */
export function tahfizTile(data) {
  const summary = data?.summary ?? {};
  const target = Number(summary.target_ayahs) || 0;
  if (target <= 0) {
    return { value: "–", note: data?.notice ?? "Belum ada target hafalan" };
  }
  const percent = Math.round(Number(summary.completion_percent) || 0);
  return {
    value: `${percent}%`,
    note: `${summary.achieved_ayahs ?? 0} dari ${target} ayat`,
    tone: percent >= 100 ? "success" : undefined,
  };
}

/** @returns {TileText} */
export function pointsTile(data) {
  const summary = data?.summary ?? {};
  const rewards = summary.reward_count ?? 0;
  const punishments = summary.punishment_count ?? 0;
  const note =
    rewards + punishments > 0
      ? `${rewards} prestasi · ${punishments} pelanggaran`
      : "Belum ada catatan";
  if (data?.show_balance && summary.balance !== null && summary.balance !== undefined) {
    const balance = Number(summary.balance) || 0;
    return {
      value: formatBalance(balance),
      note,
      tone: balance > 0 ? "success" : balance < 0 ? "danger" : undefined,
    };
  }
  const reward = summary.reward_total ?? 0;
  const punishment = summary.punishment_total ?? 0;
  if (!reward && !punishment) return { value: "0", note };
  return { value: `+${reward} / −${punishment}`, note };
}
