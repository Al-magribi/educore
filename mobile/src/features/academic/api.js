import { api } from "../../api/api";

export const academicApi = api.injectEndpoints({
  endpoints: (build) => ({
    /**
     * Rapor bulanan per mapel (orang tua). Arg: { studentId, month?: 1..12 }.
     * Tanpa month, server memilih bulan rapor terakhir yang sudah dirilis.
     */
    getAcademicReport: build.query({
      query: ({ studentId, month }) => ({
        url: "/api/lms/mobile/academic-report",
        params: { student_id: studentId, ...(month ? { month } : {}) },
      }),
      providesTags: (_result, _error, { studentId, month }) => [
        { type: "Academic", id: `${studentId}:${month ?? "default"}` },
      ],
    }),
  }),
});

export const { useGetAcademicReportQuery } = academicApi;
