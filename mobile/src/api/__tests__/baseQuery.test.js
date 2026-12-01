import { createBaseQuery } from "../baseQuery";
import { ERROR_MESSAGES, getErrorMessage, isConnectionError } from "../errors";

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const setup = ({ baseUrl = "https://sekolah.sch.id", token = "jwt-1", response } = {}) => {
  let currentToken = token;
  // response: fungsi pembuat Response (body hanya bisa dibaca sekali).
  const fetchFn = jest.fn(async () => (response ? response() : json(200, { ok: true })));
  const onUnauthorized = jest.fn(async () => {
    currentToken = null;
  });
  const baseQuery = createBaseQuery({
    getBaseUrl: () => baseUrl,
    getToken: () => currentToken,
    onUnauthorized,
    appVersion: "1.2.3",
    fetchFn,
  });
  const api = {
    signal: new AbortController().signal,
    dispatch: jest.fn(),
    getState: jest.fn(),
    abort: jest.fn(),
    extra: undefined,
    endpoint: "test",
    type: "query",
  };
  const call = (args) => baseQuery(args, api, {});
  const lastRequest = () => fetchFn.mock.calls.at(-1)[0];
  return { call, fetchFn, onUnauthorized, lastRequest };
};

describe("createBaseQuery", () => {
  it("menyambung base URL sekolah dengan path", async () => {
    const { call, lastRequest } = setup({ baseUrl: "https://sekolah.sch.id/" });
    const result = await call("/api/mobile/app-info");
    expect(result.data).toEqual({ ok: true });
    expect(lastRequest().url).toBe("https://sekolah.sch.id/api/mobile/app-info");
  });

  it("mengirim header klien, versi aplikasi, dan Bearer", async () => {
    const { call, lastRequest } = setup();
    await call({ url: "/api/lms/mobile/home" });
    const headers = lastRequest().headers;
    expect(headers.get("Authorization")).toBe("Bearer jwt-1");
    expect(headers.get("X-Client")).toBe("educore-mobile");
    expect(headers.get("X-App-Version")).toBe("1.2.3");
  });

  it("tanpa token tidak mengirim Authorization", async () => {
    const { call, lastRequest } = setup({ token: null });
    await call("/api/auth/signin");
    expect(lastRequest().headers.has("Authorization")).toBe(false);
  });

  it("URL absolut dipakai apa adanya (cek domain baru)", async () => {
    const { call, lastRequest } = setup({ baseUrl: null });
    await call("https://baru.sch.id/api/mobile/app-info");
    expect(lastRequest().url).toBe("https://baru.sch.id/api/mobile/app-info");
  });

  it("error NO_SCHOOL bila sekolah belum dipilih, tanpa request", async () => {
    const { call, fetchFn } = setup({ baseUrl: null });
    const result = await call("/api/lms/mobile/home");
    expect(result.error.status).toBe("NO_SCHOOL");
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it("401 dengan token: hapus sesi dan pesan sesi berakhir", async () => {
    const { call, onUnauthorized } = setup({
      response: () => json(401, { message: "Token kadaluarsa." }),
    });
    const result = await call("/api/lms/mobile/home");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(result.error).toMatchObject({
      status: 401,
      data: { message: "Sesi berakhir, silakan masuk lagi." },
    });
  });

  it("401 beruntun hanya menghapus sesi sekali", async () => {
    const { call, onUnauthorized } = setup({ response: () => json(401, {}) });
    await call("/a");
    await call("/b");
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it("401 tanpa token (salah kata sandi) mempertahankan pesan server", async () => {
    const { call, onUnauthorized } = setup({
      token: null,
      response: () => json(401, { message: "Password salah." }),
    });
    const result = await call({ url: "/api/auth/signin", method: "POST", body: {} });
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(getErrorMessage(result.error)).toBe("Password salah.");
  });

  it("403 meneruskan pesan server", async () => {
    const { call, onUnauthorized } = setup({
      response: () => json(403, { message: "Akun Anda telah dinonaktifkan" }),
    });
    const result = await call("/api/lms/mobile/home");
    expect(onUnauthorized).not.toHaveBeenCalled();
    expect(getErrorMessage(result.error)).toBe("Akun Anda telah dinonaktifkan");
  });

  it("gagal jaringan menjadi FETCH_ERROR", async () => {
    const { call, fetchFn } = setup();
    fetchFn.mockRejectedValueOnce(new TypeError("Network request failed"));
    const result = await call("/api/lms/mobile/home");
    expect(result.error.status).toBe("FETCH_ERROR");
    expect(isConnectionError(result.error)).toBe(true);
  });
});

describe("getErrorMessage", () => {
  it.each([
    [{ status: "FETCH_ERROR" }, ERROR_MESSAGES.network],
    [{ status: "TIMEOUT_ERROR" }, ERROR_MESSAGES.timeout],
    [{ status: "PARSING_ERROR" }, ERROR_MESSAGES.parsing],
    [{ status: "NO_SCHOOL" }, ERROR_MESSAGES.noSchool],
    [{ status: 404 }, ERROR_MESSAGES.notFound],
    [{ status: 502 }, ERROR_MESSAGES.server],
    [{ status: 400, data: { message: "  " } }, ERROR_MESSAGES.unknown],
  ])("%j", (error, expected) => {
    expect(getErrorMessage(error)).toBe(expected);
  });

  it("null bila tidak ada error", () => {
    expect(getErrorMessage(undefined)).toBeNull();
  });
});
