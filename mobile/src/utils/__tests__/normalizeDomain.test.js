import { normalizeDomain } from "../normalizeDomain";

const ok = (input, options) => {
  const result = normalizeDomain(input, options);
  expect(result.ok).toBe(true);
  return result;
};

describe("normalizeDomain", () => {
  it.each([
    ["smaalbayan.sch.id", "https://smaalbayan.sch.id"],
    ["  SMAAlBayan.SCH.ID  ", "https://smaalbayan.sch.id"],
    ["https://smaalbayan.sch.id/", "https://smaalbayan.sch.id"],
    ["http://smaalbayan.sch.id", "https://smaalbayan.sch.id"],
    ["smaalbayan.sch.id/login?next=/home#x", "https://smaalbayan.sch.id"],
    ["https://user:pass@smaalbayan.sch.id/path", "https://smaalbayan.sch.id"],
    ["lms.sekolah-ku.id:8443", "https://lms.sekolah-ku.id:8443"],
    ["sekolah.sch.id.", "https://sekolah.sch.id"],
  ])("%s → %s", (input, baseUrl) => {
    expect(ok(input).baseUrl).toBe(baseUrl);
  });

  it("mengembalikan host tanpa skema", () => {
    expect(ok("https://Sekolah.sch.id:8443/a").host).toBe("sekolah.sch.id:8443");
  });

  it.each(["", "   ", null, undefined])("menolak input kosong (%p)", (input) => {
    expect(normalizeDomain(input)).toEqual({
      ok: false,
      error: "Masukkan domain sekolah.",
    });
  });

  it.each([
    "sekolah",
    "sekolah .sch.id",
    "-sekolah.sch.id",
    "sekolah_ku.sch.id",
    "ftp://sekolah.sch.id",
    "sekolah.sch.id:99999",
    "999.1.1",
  ])("menolak domain tidak valid: %s", (input) => {
    expect(normalizeDomain(input).ok).toBe(false);
  });

  describe("production (allowInsecure = false)", () => {
    it.each(["192.168.1.5", "http://192.168.1.5:4000", "localhost:4000"])(
      "menolak IP/localhost: %s",
      (input) => {
        const result = normalizeDomain(input);
        expect(result.ok).toBe(false);
        expect(result.error).toMatch(/bukan alamat IP/);
      },
    );
  });

  describe("development (allowInsecure = true)", () => {
    const dev = { allowInsecure: true };

    it("IP tanpa skema dianggap server lokal http", () => {
      expect(ok("192.168.1.5:4000", dev).baseUrl).toBe("http://192.168.1.5:4000");
    });

    it("localhost tanpa skema dianggap http", () => {
      expect(ok("localhost:4000", dev).baseUrl).toBe("http://localhost:4000");
    });

    it("skema http yang diketik dipertahankan", () => {
      expect(ok("http://staging.sekolah.id", dev).baseUrl).toBe(
        "http://staging.sekolah.id",
      );
    });

    it("domain tanpa skema tetap https", () => {
      expect(ok("sekolah.sch.id", dev).baseUrl).toBe("https://sekolah.sch.id");
    });

    it("IP di luar rentang tetap ditolak", () => {
      expect(normalizeDomain("300.1.1.1", dev).ok).toBe(false);
    });
  });
});
