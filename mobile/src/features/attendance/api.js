import { api } from "../../api/api";

export const attendanceApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Arg: { studentId?: number, month: "YYYY-MM" }. studentId diabaikan untuk siswa. */
    getAttendance: build.query({
      query: ({ studentId, month }) => ({
        url: "/api/lms/mobile/attendance",
        params: { month, ...(studentId ? { student_id: studentId } : {}) },
      }),
      providesTags: (_result, _error, { studentId, month }) => [
        { type: "Attendance", id: `${studentId ?? "me"}:${month}` },
      ],
    }),
  }),
});

export const { useGetAttendanceQuery } = attendanceApi;
