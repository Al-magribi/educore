import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

const toQuery = (params) =>
  new URLSearchParams(
    Object.entries(params).filter(
      ([, value]) => value !== undefined && value !== null && value !== "",
    ),
  ).toString();

export const ApiLeger = createApi({
  reducerPath: "ApiLeger",
  baseQuery: fetchBaseQuery({ baseUrl: "/api/lms/leger" }),
  tagTypes: ["Leger"],
  endpoints: (builder) => ({
    getLegerOptions: builder.query({
      query: ({ periodeId } = {}) =>
        `/options?${toQuery({ periode_id: periodeId })}`,
    }),
    getLeger: builder.query({
      query: ({ classId, semester, periodeId }) =>
        `?${toQuery({ class_id: classId, semester, periode_id: periodeId })}`,
      providesTags: ["Leger"],
    }),
  }),
});

export const {
  useGetLegerOptionsQuery,
  useGetLegerQuery,
  useLazyGetLegerQuery,
} = ApiLeger;
