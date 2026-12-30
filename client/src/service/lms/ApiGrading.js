import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

export const ApiGrading = createApi({
  reducerPath: "ApiGrading",
  baseQuery: fetchBaseQuery({ baseUrl: "/api/lms/grading" }),
  tagTypes: [
    "GradingMeta",
    "GradingClass",
    "GradingStudent",
    "GradingFormative",
    "GradingSummative",
    "GradingFinal",
  ],
  endpoints: (builder) => ({
    getGradingMeta: builder.query({
      query: () => "/meta",
      providesTags: ["GradingMeta"],
    }),
    getGradingClasses: builder.query({
      query: ({ subjectId }) => `/classes?subject_id=${subjectId || ""}`,
      providesTags: ["GradingClass"],
    }),
    getGradingStudents: builder.query({
      query: ({ subjectId, classId }) =>
        `/students?subject_id=${subjectId || ""}&class_id=${classId || ""}`,
      providesTags: ["GradingStudent"],
    }),
    getGradingAttitude: builder.query({
      query: ({ subjectId, classId, month, semester }) =>
        `/attitude?subject_id=${subjectId || ""}&class_id=${
          classId || ""
        }&month=${encodeURIComponent(month || "")}&semester=${
          semester || ""
        }`,
      providesTags: ["GradingStudent"],
    }),
    getGradingFormative: builder.query({
      query: ({
        subjectId,
        classId,
        month,
        semester,
        chapterId,
        subchapterId,
      }) => {
        const params = new URLSearchParams();
        if (subjectId) params.set("subject_id", subjectId);
        if (classId) params.set("class_id", classId);
        if (month) params.set("month", month);
        if (semester) params.set("semester", semester);
        if (chapterId) params.set("chapter_id", chapterId);
        if (subchapterId) params.set("subchapter_id", subchapterId);
        return `/formative?${params.toString()}`;
      },
      providesTags: ["GradingFormative"],
    }),
    getGradingSummative: builder.query({
      query: ({
        subjectId,
        classId,
        month,
        semester,
        chapterId,
        subchapterId,
      }) => {
        const params = new URLSearchParams();
        if (subjectId) params.set("subject_id", subjectId);
        if (classId) params.set("class_id", classId);
        if (month) params.set("month", month);
        if (semester) params.set("semester", semester);
        if (chapterId) params.set("chapter_id", chapterId);
        if (subchapterId) params.set("subchapter_id", subchapterId);
        return `/summative?${params.toString()}`;
      },
      providesTags: ["GradingSummative"],
    }),
    getGradingFinal: builder.query({
      query: ({ subjectId, classId, semester }) =>
        `/final?subject_id=${subjectId || ""}&class_id=${classId || ""}&semester=${
          semester || ""
        }`,
      providesTags: ["GradingFinal"],
    }),
    submitGradingAttitude: builder.mutation({
      query: (body) => ({
        url: "/attitude/submit",
        method: "POST",
        body,
      }),
      invalidatesTags: ["GradingStudent"],
    }),
    submitGradingFormative: builder.mutation({
      query: (body) => ({
        url: "/formative/submit",
        method: "POST",
        body,
      }),
      invalidatesTags: ["GradingFormative"],
    }),
    submitGradingSummative: builder.mutation({
      query: (body) => ({
        url: "/summative/submit",
        method: "POST",
        body,
      }),
      invalidatesTags: ["GradingSummative"],
    }),
    saveGradingScores: builder.mutation({
      query: (body) => ({
        url: "/scores/save",
        method: "POST",
        body,
      }),
      invalidatesTags: (result, error, arg) =>
        arg?.kind === "summative" ? ["GradingSummative"] : ["GradingFormative"],
    }),
    submitGradingFinal: builder.mutation({
      query: (body) => ({
        url: "/final/submit",
        method: "POST",
        body,
      }),
      invalidatesTags: ["GradingFinal"],
    }),
    deleteGradingFinal: builder.mutation({
      query: (body) => ({
        url: "/final",
        method: "DELETE",
        body,
      }),
      invalidatesTags: ["GradingFinal"],
    }),
    deleteGradingFormativeColumn: builder.mutation({
      query: (body) => ({
        url: "/formative/column",
        method: "DELETE",
        body,
      }),
      invalidatesTags: ["GradingFormative"],
    }),
    deleteGradingSummativeColumn: builder.mutation({
      query: (body) => ({
        url: "/summative/column",
        method: "DELETE",
        body,
      }),
      invalidatesTags: ["GradingSummative"],
    }),
    getGradingSyncExams: builder.query({
      query: ({ subjectId, classId }) =>
        `/sync/exams?subject_id=${subjectId || ""}&class_id=${classId || ""}`,
    }),
    getGradingSyncFormativePreview: builder.query({
      query: ({
        examId,
        subjectId,
        classId,
        month,
        semester,
        chapterId,
      }) =>
        `/sync/formative/preview?exam_id=${examId || ""}&subject_id=${
          subjectId || ""
        }&class_id=${classId || ""}&month=${encodeURIComponent(
          month || "",
        )}&semester=${semester || ""}&chapter_id=${chapterId || ""}`,
    }),
    syncGradingFormativeFromExam: builder.mutation({
      query: (body) => ({
        url: "/sync/formative",
        method: "POST",
        body,
      }),
      invalidatesTags: ["GradingFormative"],
    }),
    getGradingSyncSummativePreview: builder.query({
      query: ({
        examId,
        subjectId,
        classId,
        month,
        semester,
      }) =>
        `/sync/summative/preview?exam_id=${examId || ""}&subject_id=${
          subjectId || ""
        }&class_id=${classId || ""}&month=${encodeURIComponent(
          month || "",
        )}&semester=${semester || ""}`,
    }),
    syncGradingSummativeFromExam: builder.mutation({
      query: (body) => ({
        url: "/sync/summative",
        method: "POST",
        body,
      }),
      invalidatesTags: ["GradingSummative"],
    }),
    getGradingSyncFinalPreview: builder.query({
      query: ({ examId, subjectId, classId, semester }) =>
        `/sync/final/preview?exam_id=${examId || ""}&subject_id=${
          subjectId || ""
        }&class_id=${classId || ""}&semester=${semester || ""}`,
    }),
    syncGradingFinalFromExam: builder.mutation({
      query: (body) => ({
        url: "/sync/final",
        method: "POST",
        body,
      }),
      invalidatesTags: ["GradingFinal"],
    }),
  }),
});

export const {
  useGetGradingMetaQuery,
  useGetGradingClassesQuery,
  useGetGradingStudentsQuery,
  useGetGradingAttitudeQuery,
  useSubmitGradingAttitudeMutation,
  useGetGradingFormativeQuery,
  useSubmitGradingFormativeMutation,
  useGetGradingSummativeQuery,
  useSubmitGradingSummativeMutation,
  useSaveGradingScoresMutation,
  useGetGradingFinalQuery,
  useSubmitGradingFinalMutation,
  useDeleteGradingFinalMutation,
  useDeleteGradingFormativeColumnMutation,
  useDeleteGradingSummativeColumnMutation,
  useGetGradingSyncExamsQuery,
  useGetGradingSyncFormativePreviewQuery,
  useLazyGetGradingSyncFormativePreviewQuery,
  useSyncGradingFormativeFromExamMutation,
  useGetGradingSyncSummativePreviewQuery,
  useLazyGetGradingSyncSummativePreviewQuery,
  useSyncGradingSummativeFromExamMutation,
  useGetGradingSyncFinalPreviewQuery,
  useLazyGetGradingSyncFinalPreviewQuery,
  useSyncGradingFinalFromExamMutation,
} = ApiGrading;
