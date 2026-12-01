// Format uang & status tagihan untuk menu Keuangan.

const rupiah = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 });

/** 150000 → "Rp150.000". */
export function formatRupiah(value) {
  const amount = Math.round(Number(value) || 0);
  return `${amount < 0 ? "-" : ""}Rp${rupiah.format(Math.abs(amount))}`;
}

/** Ambil angka dari input bebas: "Rp 150.000" → 150000. Kosong → null. */
export function parseRupiahInput(text) {
  const digits = String(text ?? "").replace(/\D/g, "");
  return digits ? Number(digits) : null;
}

// Status tagihan → label + tone StatusBadge. Warna selalu disertai label.
export const BILL_STATUS = {
  paid: { label: "Lunas", tone: "success" },
  partial: { label: "Dibayar sebagian", tone: "warning" },
  pending: { label: "Menunggu verifikasi", tone: "info" },
  unpaid: { label: "Belum dibayar", tone: "danger" },
};

export const billStatusMeta = (status) => BILL_STATUS[status] ?? BILL_STATUS.unpaid;

/** Tagihan yang masih perlu perhatian orang tua (belum lunas). */
export const isOpenBill = (item) => item.status !== "paid";

/**
 * Validasi nominal untuk tagihan yang boleh dicicil.
 * @returns {string|null} pesan error, atau null bila valid
 */
export function validatePayAmount(amount, remaining) {
  if (!amount || amount <= 0) return "Isi nominal pembayaran.";
  if (amount > remaining) return `Nominal melebihi sisa tagihan (${formatRupiah(remaining)}).`;
  return null;
}
