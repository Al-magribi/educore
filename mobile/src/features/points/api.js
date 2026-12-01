import { api } from "../../api/api";

export const pointsApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Poin prestasi & pelanggaran anak di periode aktif. Arg: { studentId }. */
    getStudentPoints: build.query({
      query: ({ studentId }) => ({
        url: "/api/lms/mobile/points",
        params: { student_id: studentId },
      }),
      providesTags: (_result, _error, { studentId }) => [{ type: "Points", id: studentId }],
    }),
  }),
});

export const { useGetStudentPointsQuery } = pointsApi;
