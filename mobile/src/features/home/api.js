import { api } from "../../api/api";

export const homeApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Siswa: absensi hari ini + ringkasan bulan. Orang tua: anak + absensi hari ini. */
    getHome: build.query({
      query: () => "/api/lms/mobile/home",
      providesTags: ["Home"],
    }),
  }),
});

export const { useGetHomeQuery } = homeApi;
