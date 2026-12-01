import { api, downloadFile } from "../../api/api";

export const documentsApi = api.injectEndpoints({
  endpoints: (build) => ({
    /** Satu entri per jenis berkas (Ijazah, Akta, KK). Arg: { studentId }. */
    getStudentDocuments: build.query({
      query: ({ studentId }) => ({
        url: "/api/database/mobile/documents",
        params: { student_id: studentId },
      }),
      providesTags: (_result, _error, { studentId }) => [
        { type: "StudentDocuments", id: studentId },
      ],
    }),

    /** Unggah/ganti berkas. Arg: { studentId, documentType, file: { uri, name, type } }. */
    uploadStudentDocument: build.mutation({
      query: ({ studentId, documentType, file }) => {
        const form = new FormData();
        form.append("document_type", documentType);
        form.append("file", file);
        return {
          url: "/api/database/mobile/documents",
          method: "POST",
          params: { student_id: studentId },
          body: form,
          // Unggah 5 MB lewat jaringan seluler bisa lebih dari 15 detik.
          timeout: 120000,
        };
      },
      invalidatesTags: (_result, _error, { studentId }) => [
        { type: "StudentDocuments", id: studentId },
      ],
    }),

    /** Arg: { studentId, documentId }. */
    deleteStudentDocument: build.mutation({
      query: ({ studentId, documentId }) => ({
        url: `/api/database/mobile/documents/${documentId}`,
        method: "DELETE",
        params: { student_id: studentId },
      }),
      invalidatesTags: (_result, _error, { studentId }) => [
        { type: "StudentDocuments", id: studentId },
      ],
    }),

    /** Unduh ke cache. Arg: { studentId, document }. Hasil: { uri } lokal. */
    downloadStudentDocument: build.mutation({
      queryFn: ({ studentId, document }, apiArg) =>
        downloadFile(
          {
            url: `/api/database/mobile/documents/${document.id}/file`,
            params: { student_id: studentId },
            fileName: `${document.id}-${document.file_name || document.original_file_name}`,
          },
          apiArg,
        ),
    }),
  }),
});

export const {
  useGetStudentDocumentsQuery,
  useUploadStudentDocumentMutation,
  useDeleteStudentDocumentMutation,
  useDownloadStudentDocumentMutation,
} = documentsApi;
