// Jembatan halaman ujian ↔ aplikasi Android EduCore (mobile/docs/RANCANGAN.md §4.7).
//
// Di dalam WebView aplikasi, deteksi keluar ujian dilakukan native (AppState,
// fokus jendela, split screen) karena JavaScript halaman dijeda saat aplikasi
// di background. Halaman mematikan listener miliknya dan menerima kabar dari
// aplikasi lewat window.__educoreExam.receive(message):
//   { type: "leave" }                       siswa meninggalkan layar ujian
//   { type: "return", payload: {...}|null }  siswa kembali; payload = respons
//                                            POST /api/cbt/mobile/exams/:id/violation
// Halaman mengabari aplikasi lewat ReactNativeWebView.postMessage:
//   { type: "exam:finished" | "exam:kicked" | "exam:closed", status? }

export const isInExamApp = () =>
  typeof window !== "undefined" && Boolean(window.ReactNativeWebView?.postMessage);

export const postToExamApp = (message) => {
  if (!isInExamApp()) return;
  try {
    window.ReactNativeWebView.postMessage(JSON.stringify(message));
  } catch {
    // aplikasi sudah menutup WebView
  }
};

/** Pasang penerima pesan dari aplikasi. Mengembalikan fungsi pelepas. */
export const subscribeExamApp = (receive) => {
  const bridge = { receive };
  window.__educoreExam = bridge;
  return () => {
    if (window.__educoreExam === bridge) delete window.__educoreExam;
  };
};
