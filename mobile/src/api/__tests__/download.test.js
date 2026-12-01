import { SESSION_EXPIRED_MESSAGE } from "../../features/auth/sessionSlice";
import { createDownloader, safeFileName, statusFromDownloadError } from "../download";
import { ERROR_MESSAGES } from "../errors";

const setup = ({ token = "tok", baseUrl = "https://sekolah.sch.id", downloadFn } = {}) => {
  let current = token;
  const onUnauthorized = jest.fn(() => {
    current = null;
  });
  const download = createDownloader({
    getBaseUrl: () => baseUrl,
    getToken: () => current,
    onUnauthorized,
    appVersion: "1.2.0",
    downloadFn,
  });
  return { download, onUnauthorized };
};

describe("createDownloader", () => {
  it("mengunduh dengan header aplikasi dan query", async () => {
    const downloadFn = jest.fn(async () => "file:///cache/unduhan/7-kk.png");
    const { download } = setup({ downloadFn });
    const result = await download(
      {
        url: "/api/database/mobile/documents/7/file",
        params: { student_id: 102 },
        fileName: "7-KK Siti.png",
      },
      {},
    );
    expect(result).toEqual({ data: { uri: "file:///cache/unduhan/7-kk.png" } });
    expect(downloadFn).toHaveBeenCalledWith(
      "https://sekolah.sch.id/api/database/mobile/documents/7/file?student_id=102",
      "7-KK_Siti.png",
      {
        Accept: "*/*",
        "X-Client": "educore-mobile",
        "X-App-Version": "1.2.0",
        Authorization: "Bearer tok",
      },
    );
  });

  it("401 → sesi berakhir, onUnauthorized dipanggil sekali", async () => {
    const downloadFn = jest.fn(async () => {
      throw new Error("response has status: 401");
    });
    const { download, onUnauthorized } = setup({ downloadFn });
    const result = await download({ url: "/x", fileName: "a.pdf" }, {});
    expect(result.error).toEqual({
      status: 401,
      data: { message: SESSION_EXPIRED_MESSAGE },
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("403, 404, 5xx, dan gagal jaringan diberi pesan Indonesia", async () => {
    const failWith = (message) =>
      setup({
        downloadFn: async () => {
          throw new Error(message);
        },
      }).download({ url: "/x", fileName: "a.pdf" }, {});

    expect((await failWith("HTTP 403")).error.data.message).toMatch(/tidak memiliki akses/);
    expect((await failWith("response has status: 404")).error.data.message).toMatch(
      /tidak ditemukan/,
    );
    expect((await failWith("HTTP 502")).error.data.message).toBe(ERROR_MESSAGES.server);
    expect((await failWith("Unable to resolve host")).error.data.message).toBe(
      ERROR_MESSAGES.network,
    );
  });

  it("tanpa sekolah tidak mengunduh", async () => {
    const downloadFn = jest.fn();
    const { download } = setup({ baseUrl: null, downloadFn });
    const result = await download({ url: "/x", fileName: "a.pdf" }, {});
    expect(result.error.data.message).toBe(ERROR_MESSAGES.noSchool);
    expect(downloadFn).not.toHaveBeenCalled();
  });
});

describe("helper unduhan", () => {
  it("membaca status dari pesan error expo-file-system", () => {
    expect(statusFromDownloadError(new Error("response has status: 404"))).toBe(404);
    expect(statusFromDownloadError(new Error("HTTP 401"))).toBe(401);
    expect(statusFromDownloadError(new Error("timeout"))).toBeNull();
  });

  it("nama file cache aman", () => {
    expect(safeFileName("12-Akta Kelahiran (scan).pdf")).toBe("12-Akta_Kelahiran_scan_.pdf");
    expect(safeFileName("../../etc")).toBe("etc");
    expect(safeFileName("")).toBe("berkas");
  });
});
