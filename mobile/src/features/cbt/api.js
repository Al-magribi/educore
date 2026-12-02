import { api } from "../../api/api";

// Menu CBT siswa (docs/RANCANGAN.md §4.6, §4.7). Server dengan fitur
// student:cbt_take: ujian dikerjakan di aplikasi (WebView halaman ujian web +
// penjaga native). Tanpa fitur itu, aplikasi membuka website sekolah.
export const cbtApi = api.injectEndpoints({
  endpoints: (build) => ({
    getExams: build.query({
      query: () => "/api/cbt/mobile/exams",
      providesTags: ["Exams"],
    }),
    // Token pengawas; aturan sama dengan POST /api/cbt/student-exams/enter.
    enterExam: build.mutation({
      query: ({ examId, token }) => ({
        url: `/api/cbt/mobile/exams/${examId}/enter`,
        method: "POST",
        body: { token },
      }),
      invalidatesTags: ["Exams"],
    }),
    // leave / return. Masa tenggang dihitung server.
    reportExamAway: build.mutation({
      query: ({ examId, action }) => ({
        url: `/api/cbt/mobile/exams/${examId}/violation`,
        method: "POST",
        body: { action },
      }),
    }),
    // Tiket sekali pakai agar WebView mendapat cookie login (60 detik).
    createWebSession: build.mutation({
      query: () => ({ url: "/api/mobile/web-session", method: "POST" }),
    }),
  }),
});

export const {
  useGetExamsQuery,
  useEnterExamMutation,
  useReportExamAwayMutation,
  useCreateWebSessionMutation,
} = cbtApi;
