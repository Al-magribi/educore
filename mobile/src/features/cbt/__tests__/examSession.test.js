import {
  buildExamPagePath,
  buildWebSessionUrl,
  examStatusOutcome,
  isAwayState,
  isRetryableError,
  isSchoolUrl,
  pageMessageScript,
  parsePageMessage,
  retry,
} from "../examSession";

describe("isAwayState", () => {
  it("dianggap di layar ujian hanya bila aktif, fokus, dan bukan split screen", () => {
    expect(isAwayState({ appState: "active", focused: true, multiWindow: false })).toBe(false);
  });

  it.each([
    ["pindah aplikasi / Home", { appState: "background" }],
    ["panel notifikasi / telepon", { appState: "inactive" }],
    ["bubble / jendela mengambang", { appState: "active", focused: false }],
    ["split screen", { appState: "active", focused: true, multiWindow: true }],
  ])("%s dihitung keluar ujian", (_label, state) => {
    expect(isAwayState(state)).toBe(true);
  });
});

describe("URL halaman ujian", () => {
  it("menyusun path halaman ujian dengan penanda aplikasi", () => {
    expect(buildExamPagePath("/computer-based-test/start", { id: 55, name: "PH Bab 2" })).toBe(
      "/computer-based-test/start?exam_id=55&exam_name=PH-Bab-2&app=1",
    );
  });

  it("memakai path bawaan bila server lama tidak mengirim exam_web_path", () => {
    expect(buildExamPagePath(undefined, { id: 7 })).toBe("/computer-based-test/start?exam_id=7&app=1");
  });

  it("menyusun URL tiket sesi web di server sekolah", () => {
    expect(buildWebSessionUrl("https://sekolah.sch.id", "abc.def", "/computer-based-test/start?exam_id=7")).toBe(
      "https://sekolah.sch.id/api/mobile/web-session/abc.def?next=%2Fcomputer-based-test%2Fstart%3Fexam_id%3D7",
    );
  });

  it("WebView hanya boleh membuka server sekolah", () => {
    const base = "https://sekolah.sch.id";
    expect(isSchoolUrl("https://sekolah.sch.id/computer-based-test/start", base)).toBe(true);
    expect(isSchoolUrl("https://google.com/", base)).toBe(false);
    expect(isSchoolUrl("http://sekolah.sch.id/", base)).toBe(false);
    expect(isSchoolUrl("about:blank", base)).toBe(true);
    expect(isSchoolUrl("bukan url", base)).toBe(false);
  });
});

describe("pesan halaman ujian", () => {
  it("hanya menerima jenis pesan yang dikenal", () => {
    expect(parsePageMessage('{"type":"exam:finished"}')).toEqual({ type: "exam:finished" });
    expect(parsePageMessage('{"type":"exam:closed","status":"selesai"}')).toEqual({
      type: "exam:closed",
      status: "selesai",
    });
    expect(parsePageMessage('{"type":"lain"}')).toBeNull();
    expect(parsePageMessage("bukan json")).toBeNull();
  });

  it("skrip kirim pesan aman bila halaman belum siap", () => {
    expect(pageMessageScript({ type: "leave" })).toBe(
      'window.__educoreExam && window.__educoreExam.receive({"type":"leave"}); true;',
    );
  });
});

describe("examStatusOutcome", () => {
  it("memetakan status sesi dari server", () => {
    expect(examStatusOutcome("mengerjakan")).toEqual({ resume: true });
    expect(examStatusOutcome("pelanggaran")).toMatchObject({ resume: false, tone: "danger" });
    expect(examStatusOutcome("selesai")).toMatchObject({ resume: false });
    expect(examStatusOutcome("belum_masuk")).toMatchObject({ resume: false });
    expect(examStatusOutcome(undefined)).toBeNull();
  });
});

describe("retry", () => {
  const sleep = jest.fn(() => Promise.resolve());

  beforeEach(() => sleep.mockClear());

  it("mencoba ulang error jaringan lalu berhasil", async () => {
    const task = jest
      .fn()
      .mockRejectedValueOnce({ status: "FETCH_ERROR" })
      .mockResolvedValueOnce("ok");
    await expect(retry(task, { shouldRetry: isRetryableError, sleep })).resolves.toBe("ok");
    expect(task).toHaveBeenCalledTimes(2);
    expect(sleep).toHaveBeenCalledWith(1000);
  });

  it("tidak mengulang jawaban 4xx dari server", async () => {
    const task = jest.fn().mockRejectedValue({ status: 403, data: { status: "selesai" } });
    await expect(retry(task, { shouldRetry: isRetryableError, sleep })).rejects.toMatchObject({
      status: 403,
    });
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("berhenti setelah batas percobaan", async () => {
    const task = jest.fn().mockRejectedValue({ status: 502 });
    await expect(retry(task, { attempts: 3, shouldRetry: isRetryableError, sleep })).rejects.toMatchObject({
      status: 502,
    });
    expect(task).toHaveBeenCalledTimes(3);
  });
});
