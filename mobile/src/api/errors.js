// Mengubah error RTK Query menjadi kalimat untuk pengguna (Bahasa Indonesia).
// Pesan dari server (error.data.message) selalu didahulukan.

export const ERROR_MESSAGES = {
  noSchool: "Sekolah belum dipilih.",
  network: "Tidak bisa terhubung ke server sekolah. Periksa koneksi internet.",
  timeout: "Server sekolah terlalu lama merespons. Coba lagi.",
  parsing: "Jawaban server sekolah tidak dikenali.",
  server: "Terjadi gangguan di server sekolah. Coba lagi nanti.",
  notFound: "Fitur ini belum tersedia di server sekolah.",
  unknown: "Terjadi kesalahan. Coba lagi.",
};

/** Kode status buatan baseQuery saat sekolah belum dipilih. */
export const NO_SCHOOL = "NO_SCHOOL";

export function getErrorMessage(error) {
  if (!error) return null;

  const serverMessage = error.data?.message;
  if (typeof serverMessage === "string" && serverMessage.trim()) {
    return serverMessage;
  }

  switch (error.status) {
    case NO_SCHOOL:
      return ERROR_MESSAGES.noSchool;
    case "FETCH_ERROR":
      return ERROR_MESSAGES.network;
    case "TIMEOUT_ERROR":
      return ERROR_MESSAGES.timeout;
    case "PARSING_ERROR":
      return ERROR_MESSAGES.parsing;
    case 404:
      return ERROR_MESSAGES.notFound;
    default:
      if (typeof error.status === "number" && error.status >= 500) {
        return ERROR_MESSAGES.server;
      }
      return ERROR_MESSAGES.unknown;
  }
}

/** True bila error disebabkan koneksi, bukan jawaban server. */
export function isConnectionError(error) {
  return error?.status === "FETCH_ERROR" || error?.status === "TIMEOUT_ERROR";
}
