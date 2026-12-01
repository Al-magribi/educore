// Label & format poin. Prestasi selalu "+", pelanggaran selalu "−", dan selalu
// disertai label teks (warna bukan satu-satunya penanda).

export const POINT_TYPES = {
  reward: { label: "Prestasi", tone: "success", sign: "+" },
  punishment: { label: "Pelanggaran", tone: "danger", sign: "−" },
};

export const pointTypeMeta = (type) => POINT_TYPES[type] ?? POINT_TYPES.punishment;

/** ("reward", 10) → "+10"; ("punishment", 5) → "−5". */
export function formatPointValue(type, value) {
  const amount = Math.abs(Number(value) || 0);
  return `${pointTypeMeta(type).sign}${amount}`;
}

/** Poin bersih bertanda: 15 → "+15", -3 → "−3", 0 → "0". */
export function formatBalance(value) {
  const amount = Number(value) || 0;
  if (amount > 0) return `+${amount}`;
  if (amount < 0) return `−${Math.abs(amount)}`;
  return "0";
}
