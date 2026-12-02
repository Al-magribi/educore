import { billsTile, classCashTile, pointsTile, savingsTile, tahfizTile } from "../homeSummary";

describe("ringkasan Beranda", () => {
  it("tagihan: sisa + jumlah tagihan belum lunas", () => {
    expect(
      billsTile({
        summary: { total_remaining: 450000, unpaid_count: 2, partial_count: 1, pending_count: 0 },
        items: [{}],
      }),
    ).toEqual({ value: "Rp450.000", note: "3 tagihan belum lunas", tone: "danger" });
  });

  it("tagihan: lunas atau menunggu verifikasi", () => {
    const paid = { summary: { total_remaining: 0, unpaid_count: 0, partial_count: 0 }, items: [{}] };
    expect(billsTile(paid)).toEqual({ value: "Rp0", note: "Semua tagihan lunas", tone: "success" });
    expect(billsTile({ ...paid, summary: { ...paid.summary, pending_count: 1 } }).note).toBe(
      "1 pembayaran menunggu verifikasi",
    );
  });

  it("tabungan: saldo dan jumlah transaksi", () => {
    expect(
      savingsTile({ summary: { balance: 125000, deposit_count: 3, withdrawal_count: 1 } }),
    ).toEqual({ value: "Rp125.000", note: "4 transaksi" });
    expect(savingsTile({ notice: "Belum ada periode aktif." }).note).toBe(
      "Belum ada periode aktif.",
    );
  });

  it("kas kelas: saldo kelas dan iuran siswa", () => {
    const paid = classCashTile({ summary: { balance: 25000 }, contribution: { paid_total: 10000 } });
    expect(paid.value).toMatch(/25\.000/);
    expect(paid.note).toMatch(/^Iuranmu Rp.*10\.000$/);
    expect(classCashTile({ summary: { balance: 0 }, contribution: {} }).note).toBe(
      "Belum ada iuran tercatat",
    );
    expect(classCashTile({ notice: "Belum ada kelas." })).toEqual({ value: "–", note: "Belum ada kelas." });
  });

  it("tahfiz: persen capaian, atau belum ada target", () => {
    expect(
      tahfizTile({ summary: { target_ayahs: 200, achieved_ayahs: 50, completion_percent: 25.4 } }),
    ).toEqual({ value: "25%", note: "50 dari 200 ayat", tone: undefined });
    expect(tahfizTile({ summary: { target_ayahs: 0 } })).toEqual({
      value: "–",
      note: "Belum ada target hafalan",
    });
  });

  it("poin: saldo bila ditampilkan sekolah, selain itu total prestasi/pelanggaran", () => {
    const summary = {
      reward_total: 20,
      punishment_total: 5,
      reward_count: 2,
      punishment_count: 1,
      balance: 15,
    };
    expect(pointsTile({ show_balance: true, summary })).toEqual({
      value: "+15",
      note: "2 prestasi · 1 pelanggaran",
      tone: "success",
    });
    expect(pointsTile({ show_balance: false, summary }).value).toBe("+20 / −5");
  });
});
