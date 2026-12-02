import { api } from "../../api/api";

export const financeApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Tagihan SPP & pembayaran lain anak di periode aktif. Arg: { studentId }. */
    getBills: build.query({
      query: ({ studentId }) => ({
        url: "/api/finance/mobile/bills",
        params: { student_id: studentId },
      }),
      providesTags: (_result, _error, { studentId }) => [{ type: "Bills", id: studentId }],
    }),

    /**
     * Buat pembayaran. Midtrans: { studentId, pay, amount? } → redirect_url.
     * Transfer bank: tambah bankAccountId + proof { uri, name, type } (multipart).
     */
    createPayment: build.mutation({
      query: ({ studentId, pay, amount, bankAccountId, notes, proof }) => {
        const fields = {
          student_id: studentId,
          item_type: pay.item_type,
          ...(pay.bill_month ? { bill_month: pay.bill_month } : {}),
          ...(pay.charge_id ? { charge_id: pay.charge_id } : {}),
          ...(pay.component_id ? { component_id: pay.component_id } : {}),
          ...(amount ? { payment_amount: amount } : {}),
          ...(bankAccountId ? { bank_account_id: bankAccountId } : {}),
          ...(notes ? { notes } : {}),
        };
        if (!proof) {
          return { url: "/api/finance/mobile/payments", method: "POST", body: fields };
        }
        const form = new FormData();
        Object.entries(fields).forEach(([key, value]) => form.append(key, String(value)));
        form.append("proof_file", proof);
        return { url: "/api/finance/mobile/payments", method: "POST", body: form };
      },
      invalidatesTags: (_result, _error, { studentId }) => [{ type: "Bills", id: studentId }],
    }),

    /** Saldo & mutasi tabungan anak. Arg: { studentId }. */
    getSavings: build.query({
      query: ({ studentId }) => ({
        url: "/api/finance/mobile/savings",
        params: { student_id: studentId },
      }),
      providesTags: (_result, _error, { studentId }) => [{ type: "Savings", id: studentId }],
    }),

    /** Uang kas kelas siswa: saldo kelas, iuran siswa, dan mutasi. Khusus siswa. */
    getClassCash: build.query({
      query: () => "/api/finance/mobile/class-cash",
      providesTags: ["ClassCash"],
    }),
  }),
});

export const {
  useGetBillsQuery,
  useCreatePaymentMutation,
  useGetSavingsQuery,
  useGetClassCashQuery,
} = financeApi;
