import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";

export const ApiExam = createApi({
  reducerPath: "ApiExam",
  baseQuery: fetchBaseQuery({ baseUrl: "/api/cbt" }),
  tagTypes: [
    "Exam",
    "ExamAttendance",
    "ExamScores",
    "ExamBloom",
    "ExamItemAnalysis",
    "ExamStudentAnswerReport",
    "ExamStudentAnswers",
    "ExamManualReview",
    "ExamAiGrading",
    "ExamViolations",
    "ExamLateAnswers",
  ],
  endpoints: (builder) => ({
    getExams: builder.query({
      query: ({ page = 1, search = "" }) => ({
        url: "/get-exams",
        method: "GET",
        params: { page, limit: 10, search },
      }),
      providesTags: (result) =>
        result
          ? [
              ...result.data.map(({ id }) => ({ type: "Exam", id })),
              { type: "Exam", id: "LIST" },
            ]
          : [{ type: "Exam", id: "LIST" }],
    }),
    getBanksForExam: builder.query({
      query: ({ teacher_id }) => ({
        url: "/get-banks-for-exam",
        method: "GET",
        params: { teacher_id },
      }),
    }),
    getStudentExams: builder.query({
      query: () => "/student-exams",
      providesTags: ["Exam"],
      transformResponse: (response) => response.data,
    }),
    getStudentExamQuestions: builder.query({
      query: ({ exam_id }) => `/student-exams/${exam_id}/questions`,
      providesTags: ["Exam"],
    }),
    getExamAttendance: builder.query({
      query: ({ exam_id }) => `/exam-attendance/${exam_id}`,
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamAttendance", id: exam_id },
      ],
    }),
    getExamStudentViolations: builder.query({
      query: ({ exam_id, student_id }) =>
        `/exam-attendance/${exam_id}/student/${student_id}/violations`,
      transformResponse: (response) => response?.data || [],
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamViolations", id: exam_id },
      ],
    }),
    allowExamStudent: builder.mutation({
      query: ({ exam_id, student_id, question_id }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/allow`,
        method: "PUT",
        body: { question_id },
      }),
      invalidatesTags: (result, error, { exam_id }) => [
        { type: "ExamAttendance", id: exam_id },
        { type: "ExamViolations", id: exam_id },
      ],
    }),
    repeatExamStudent: builder.mutation({
      query: ({ exam_id, student_id }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/repeat`,
        method: "DELETE",
      }),
      invalidatesTags: (result, error, { exam_id, student_id }) => [
        { type: "ExamAttendance", id: exam_id },
        { type: "ExamViolations", id: exam_id },
        { type: "ExamScores", id: exam_id },
        { type: "ExamStudentAnswerReport", id: exam_id },
        { type: "ExamManualReview", id: exam_id },
        { type: "ExamStudentAnswers", id: `${exam_id}:${student_id}` },
        { type: "ExamItemAnalysis", id: `${exam_id}:0` },
        { type: "ExamItemAnalysis", id: `${exam_id}:1` },
        { type: "ExamBloom", id: exam_id },
      ],
    }),
    finishExamStudent: builder.mutation({
      query: ({ exam_id, student_id }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/finish`,
        method: "PUT",
      }),
      invalidatesTags: (result, error, { exam_id }) => [
        { type: "ExamAttendance", id: exam_id },
      ],
    }),
    getExamLateAnswers: builder.query({
      query: ({ exam_id, student_id, all }) => ({
        url: `/exam-attendance/${exam_id}/late-answers`,
        params: {
          ...(student_id ? { student_id } : {}),
          ...(all ? { all: "1" } : {}),
        },
      }),
      transformResponse: (response) => response.data || [],
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamLateAnswers", id: exam_id },
      ],
    }),
    decideExamLateAnswers: builder.mutation({
      query: ({ exam_id, ids, decision }) => ({
        url: `/exam-attendance/${exam_id}/late-answers/decide`,
        method: "PUT",
        body: { ids, decision },
      }),
      invalidatesTags: (result, error, { exam_id }) => [
        { type: "ExamLateAnswers", id: exam_id },
        { type: "ExamAttendance", id: exam_id },
        { type: "ExamScores", id: exam_id },
        "ExamStudentAnswers",
        { type: "ExamStudentAnswerReport", id: exam_id },
      ],
    }),
    importExamLateAnswers: builder.mutation({
      query: ({ exam_id, student_id, backup }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/late-answers/import`,
        method: "POST",
        body: { backup },
      }),
      invalidatesTags: (result, error, { exam_id }) => [
        { type: "ExamLateAnswers", id: exam_id },
        { type: "ExamAttendance", id: exam_id },
      ],
    }),
    getExamScores: builder.query({
      query: ({ exam_id }) => `/exam-attendance/${exam_id}/scores`,
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamScores", id: exam_id },
      ],
    }),
    getExamBloomAnalysis: builder.query({
      query: ({ exam_id }) => `/exam-analysis/${exam_id}/bloom-level`,
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamBloom", id: exam_id },
      ],
    }),
    getExamItemAnalysis: builder.query({
      query: ({ exam_id, include_essay = false }) => ({
        url: `/exam-analysis/${exam_id}/item-analysis`,
        params: { include_essay: include_essay ? 1 : 0 },
      }),
      providesTags: (result, error, { exam_id, include_essay = false }) => [
        {
          type: "ExamItemAnalysis",
          id: `${exam_id}:${include_essay ? 1 : 0}`,
        },
      ],
    }),
    getExamStudentAnswerReport: builder.query({
      query: ({ exam_id }) =>
        `/exam-attendance/${exam_id}/student-answer-report`,
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamStudentAnswerReport", id: exam_id },
      ],
      transformResponse: (response) => response.data,
    }),
    getExamManualReviewSummary: builder.query({
      query: ({ exam_id }) =>
        `/exam-attendance/${exam_id}/manual-review-summary`,
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamManualReview", id: exam_id },
      ],
      transformResponse: (response) => response.data,
    }),
    getExamStudentAnswers: builder.query({
      query: ({ exam_id, student_id }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/answers`,
      }),
      providesTags: (result, error, { exam_id, student_id }) => [
        { type: "ExamStudentAnswers", id: `${exam_id}:${student_id}` },
      ],
      transformResponse: (response) => ({
        data: response.data || [],
        meta: response.meta || {},
      }),
    }),
    saveExamStudentScore: builder.mutation({
      query: ({ exam_id, student_id, question_id, score }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/answers/${question_id}/score`,
        method: "PUT",
        body: { score },
      }),
      invalidatesTags: (result, error, { exam_id, student_id }) => [
        { type: "ExamScores", id: exam_id },
        { type: "ExamStudentAnswerReport", id: exam_id },
        { type: "ExamManualReview", id: exam_id },
        { type: "ExamStudentAnswers", id: `${exam_id}:${student_id}` },
        { type: "ExamItemAnalysis", id: `${exam_id}:0` },
        { type: "ExamItemAnalysis", id: `${exam_id}:1` },
        { type: "ExamBloom", id: exam_id },
      ],
    }),
    saveExamStudentRubricScore: builder.mutation({
      query: ({
        exam_id,
        student_id,
        question_id,
        rubric_id,
        score,
        feedback,
        source = "manual",
      }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/answers/${question_id}/rubric/${rubric_id}`,
        method: "PUT",
        body: { score, feedback, source },
      }),
      invalidatesTags: (result, error, { exam_id, student_id }) => [
        { type: "ExamScores", id: exam_id },
        { type: "ExamStudentAnswerReport", id: exam_id },
        { type: "ExamManualReview", id: exam_id },
        { type: "ExamStudentAnswers", id: `${exam_id}:${student_id}` },
        { type: "ExamItemAnalysis", id: `${exam_id}:0` },
        { type: "ExamItemAnalysis", id: `${exam_id}:1` },
        { type: "ExamBloom", id: exam_id },
      ],
    }),
    finalizeExamStudentAnswerReview: builder.mutation({
      query: ({ exam_id, student_id, question_id }) => ({
        url: `/exam-attendance/${exam_id}/student/${student_id}/answers/${question_id}/finalize`,
        method: "PUT",
      }),
      invalidatesTags: (result, error, { exam_id, student_id, skipInvalidate }) =>
        skipInvalidate
          ? []
          : [
              { type: "ExamScores", id: exam_id },
              { type: "ExamStudentAnswerReport", id: exam_id },
              { type: "ExamManualReview", id: exam_id },
              { type: "ExamStudentAnswers", id: `${exam_id}:${student_id}` },
              { type: "ExamItemAnalysis", id: `${exam_id}:0` },
              { type: "ExamItemAnalysis", id: `${exam_id}:1` },
              { type: "ExamBloom", id: exam_id },
            ],
    }),
    startExamAiGradingJob: builder.mutation({
      query: ({ exam_id }) => ({
        url: `/exam-attendance/${exam_id}/ai-grading/start`,
        method: "POST",
      }),
      invalidatesTags: (result, error, { exam_id }) => [
        { type: "ExamAiGrading", id: exam_id },
        { type: "ExamManualReview", id: exam_id },
      ],
    }),
    getExamAiGradingLatestJob: builder.query({
      query: ({ exam_id }) => ({
        url: `/exam-attendance/${exam_id}/ai-grading/latest`,
        method: "GET",
      }),
      providesTags: (result, error, { exam_id }) => [
        { type: "ExamAiGrading", id: exam_id },
      ],
    }),
    getStudentExamAnswers: builder.query({
      query: ({ exam_id }) => `/student-exams/${exam_id}/answers`,
      providesTags: ["Exam"],
      transformResponse: (response) => response.data,
    }),
    saveStudentExamAnswer: builder.mutation({
      query: ({ exam_id, ...body }) => ({
        url: `/student-exams/${exam_id}/answers`,
        method: "POST",
        body,
      }),
    }),
    // { attempt_id, answers: [{ question_id, answer?, is_doubt?, seq, answered_at }] }
    saveStudentExamAnswersBatch: builder.mutation({
      query: ({ exam_id, ...body }) => ({
        url: `/student-exams/${exam_id}/answers/batch`,
        method: "POST",
        body,
      }),
    }),
    // Jawaban tertunda ikut dikirim; server menyimpan lalu menutup ujian.
    finishStudentExam: builder.mutation({
      query: ({ exam_id, ...body }) => ({
        url: `/student-exams/${exam_id}/finish`,
        method: "POST",
        body,
      }),
      invalidatesTags: ["Exam"],
    }),
    markStudentExamViolation: builder.mutation({
      query: ({ exam_id, ...body }) => ({
        url: `/student-exams/${exam_id}/violation`,
        method: "POST",
        body,
      }),
      invalidatesTags: (result) => (result?.kicked ? ["Exam"] : []),
    }),
    enterStudentExam: builder.mutation({
      query: ({ exam_id, token, student_ip }) => ({
        url: "/student-exams/enter",
        method: "POST",
        body: { exam_id, token, student_ip },
      }),
      invalidatesTags: ["Exam"],
    }),
    createExam: builder.mutation({
      query: (body) => ({
        url: "/create-exam",
        method: "POST",
        body,
      }),
      invalidatesTags: [{ type: "Exam", id: "LIST" }],
    }),
    updateExam: builder.mutation({
      query: ({ id, ...body }) => ({
        url: `/update-exam/${id}`,
        method: "PUT",
        body,
      }),
      invalidatesTags: (result, error, { id }) => [
        { type: "Exam", id },
        { type: "Exam", id: "LIST" },
      ],
    }),
    deleteExam: builder.mutation({
      query: (id) => ({
        url: `/delete-exam/${id}`,
        method: "DELETE",
      }),
      invalidatesTags: [{ type: "Exam", id: "LIST" }],
    }),
  }),
});

export const {
  useGetExamsQuery,
  useGetBanksForExamQuery,
  useGetStudentExamsQuery,
  useGetStudentExamQuestionsQuery,
  useGetExamAttendanceQuery,
  useGetExamStudentViolationsQuery,
  useAllowExamStudentMutation,
  useRepeatExamStudentMutation,
  useFinishExamStudentMutation,
  useGetExamLateAnswersQuery,
  useDecideExamLateAnswersMutation,
  useImportExamLateAnswersMutation,
  useGetExamScoresQuery,
  useGetExamBloomAnalysisQuery,
  useGetExamItemAnalysisQuery,
  useGetExamStudentAnswerReportQuery,
  useGetExamManualReviewSummaryQuery,
  useGetExamStudentAnswersQuery,
  useSaveExamStudentScoreMutation,
  useSaveExamStudentRubricScoreMutation,
  useFinalizeExamStudentAnswerReviewMutation,
  useStartExamAiGradingJobMutation,
  useGetExamAiGradingLatestJobQuery,
  useGetStudentExamAnswersQuery,
  useSaveStudentExamAnswerMutation,
  useSaveStudentExamAnswersBatchMutation,
  useEnterStudentExamMutation,
  useFinishStudentExamMutation,
  useMarkStudentExamViolationMutation,
  useCreateExamMutation,
  useUpdateExamMutation,
  useDeleteExamMutation,
} = ApiExam;
