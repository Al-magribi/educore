import { api } from "../../api/api";

// Menu CBT siswa (docs/RANCANGAN.md §4.6). Ujian tetap dikerjakan di website
// sekolah (butuh token pengawas dan layar ujian khusus); aplikasi menampilkan
// jadwal, status, dan nilai.
export const cbtApi = api.injectEndpoints({
  endpoints: (build) => ({
    getExams: build.query({
      query: () => "/api/cbt/mobile/exams",
      providesTags: ["Exams"],
    }),
  }),
});

export const { useGetExamsQuery } = cbtApi;
