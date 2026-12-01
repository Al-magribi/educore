import {
  billStatusMeta,
  formatRupiah,
  isOpenBill,
  parseRupiahInput,
  validatePayAmount,
} from "../financeFormat";

describe("financeFormat", () => {
  it("memformat rupiah tanpa desimal", () => {
    expect(formatRupiah(150000)).toBe("Rp150.000");
    expect(formatRupiah(0)).toBe("Rp0");
    expect(formatRupiah(null)).toBe("Rp0");
    expect(formatRupiah(-5000)).toBe("-Rp5.000");
  });

  it("membaca angka dari input bebas", () => {
    expect(parseRupiahInput("Rp 150.000")).toBe(150000);
    expect(parseRupiahInput("")).toBeNull();
    expect(parseRupiahInput("abc")).toBeNull();
  });

  it("memvalidasi nominal cicilan", () => {
    expect(validatePayAmount(null, 500000)).toBe("Isi nominal pembayaran.");
    expect(validatePayAmount(600000, 500000)).toBe(
      "Nominal melebihi sisa tagihan (Rp500.000).",
    );
    expect(validatePayAmount(100000, 500000)).toBeNull();
  });

  it("memberi label status dan menandai tagihan belum lunas", () => {
    expect(billStatusMeta("pending").label).toBe("Menunggu verifikasi");
    expect(billStatusMeta("aneh").label).toBe("Belum dibayar");
    expect(isOpenBill({ status: "paid" })).toBe(false);
    expect(isOpenBill({ status: "partial" })).toBe(true);
  });
});
