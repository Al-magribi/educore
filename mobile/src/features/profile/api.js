import { api } from "../../api/api";

export const profileApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Profil, keluarga, saudara, dan kelengkapan data anak. Arg: { studentId }. */
    getStudentProfile: build.query({
      query: ({ studentId }) => ({
        url: "/api/database/mobile/student",
        params: { student_id: studentId },
      }),
      providesTags: (_result, _error, { studentId }) => [
        { type: "StudentProfile", id: studentId },
      ],
    }),

    /**
     * Simpan perubahan. Arg: { studentId, profile?: { field: nilai }, siblings?: [] }.
     * Hanya field yang dikirim yang berubah di server.
     */
    updateStudentProfile: build.mutation({
      query: ({ studentId, profile, siblings }) => ({
        url: "/api/database/mobile/student",
        method: "PUT",
        params: { student_id: studentId },
        body: { ...(profile ? { profile } : {}), ...(siblings ? { siblings } : {}) },
      }),
      invalidatesTags: (_result, _error, { studentId }) => [
        { type: "StudentProfile", id: studentId },
      ],
    }),
  }),
});

export const { useGetStudentProfileQuery, useUpdateStudentProfileMutation } = profileApi;
