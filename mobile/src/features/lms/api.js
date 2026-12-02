import { api } from "../../api/api";

// Menu LMS siswa (docs/RANCANGAN.md §4.6). Siswa hanya melihat kelasnya sendiri,
// jadi endpoint ini tidak memakai student_id.
export const lmsApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Jadwal pelajaran kelas seminggu + hari ini. */
    getSchedule: build.query({
      query: () => "/api/lms/mobile/schedule",
      providesTags: ["Schedule"],
    }),

    /** Mata pelajaran kelas di periode aktif. */
    getSubjects: build.query({
      query: () => "/api/lms/mobile/subjects",
      providesTags: ["Subjects"],
    }),

    /** Bab dan materi satu mata pelajaran. Arg: { subjectId }. */
    getSubjectDetail: build.query({
      query: ({ subjectId }) => `/api/lms/mobile/subjects/${encodeURIComponent(subjectId)}`,
      providesTags: (_result, _error, { subjectId }) => [{ type: "Subjects", id: subjectId }],
    }),
  }),
});

export const { useGetScheduleQuery, useGetSubjectsQuery, useGetSubjectDetailQuery } = lmsApi;
