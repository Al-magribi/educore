import { api } from "../../api/api";

export const tahfizApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Target, capaian, dan setoran terakhir anak. Arg: { studentId }. */
    getTahfizReport: build.query({
      query: ({ studentId }) => ({
        url: "/api/tahfiz/mobile/report",
        params: { student_id: studentId },
      }),
      providesTags: (_result, _error, { studentId }) => [{ type: "Tahfiz", id: studentId }],
    }),
  }),
});

export const { useGetTahfizReportQuery } = tahfizApi;
