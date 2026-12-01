import {
  SCHOOL_MESSAGES,
  appInfoErrorMessage,
  evaluateAppInfo,
  resolveLogoUrl,
} from "../appInfo";

const APP_INFO = {
  app: "educore",
  api_version: 1,
  school: { name: "SMA Al Bayan", logo_url: "/assets/web/logo.png" },
  domains: ["lms", "finance"],
  mobile: { enabled: true, min_app_version: "1.0.0", features: ["attendance_push"] },
};

describe("evaluateAppInfo", () => {
  it("server EduCore yang mendukung aplikasi", () => {
    expect(evaluateAppInfo(APP_INFO, "1.0.0")).toEqual({
      ok: true,
      school: { name: "SMA Al Bayan", logo_url: "/assets/web/logo.png" },
      features: ["attendance_push"],
      apiVersion: 1,
    });
  });

  it.each([null, "<html>", { app: "wordpress" }])("bukan EduCore: %p", (info) => {
    expect(evaluateAppInfo(info, "1.0.0")).toMatchObject({
      ok: false,
      reason: "not_educore",
      message: SCHOOL_MESSAGES.notEducore,
    });
  });

  it("mobile dimatikan atau tidak ada", () => {
    expect(evaluateAppInfo({ ...APP_INFO, mobile: { enabled: false } }, "1.0.0").reason).toBe(
      "disabled",
    );
    expect(evaluateAppInfo({ app: "educore" }, "1.0.0").reason).toBe("disabled");
  });

  it("aplikasi lebih lama dari min_app_version", () => {
    const info = { ...APP_INFO, mobile: { ...APP_INFO.mobile, min_app_version: "1.2.0" } };
    expect(evaluateAppInfo(info, "1.1.9")).toMatchObject({
      ok: false,
      reason: "update_required",
    });
    expect(evaluateAppInfo(info, "1.2.0").ok).toBe(true);
  });

  it("features kosong bila server tidak mengirimkannya", () => {
    const info = { ...APP_INFO, mobile: { enabled: true } };
    expect(evaluateAppInfo(info, "1.0.0").features).toEqual([]);
  });
});

describe("appInfoErrorMessage", () => {
  it("gangguan koneksi", () => {
    expect(appInfoErrorMessage({ status: "FETCH_ERROR" })).toBe(SCHOOL_MESSAGES.unreachable);
    expect(appInfoErrorMessage({ status: "TIMEOUT_ERROR" })).toBe(SCHOOL_MESSAGES.unreachable);
  });

  it("404/HTML/error lain berarti bukan server EduCore", () => {
    expect(appInfoErrorMessage({ status: 404 })).toBe(SCHOOL_MESSAGES.notEducore);
    expect(appInfoErrorMessage({ status: "PARSING_ERROR" })).toBe(SCHOOL_MESSAGES.notEducore);
  });
});

describe("resolveLogoUrl", () => {
  it.each([
    ["https://s.sch.id", "/assets/logo.png", "https://s.sch.id/assets/logo.png"],
    ["https://s.sch.id/", "assets/logo.png", "https://s.sch.id/assets/logo.png"],
    ["https://s.sch.id", "https://cdn.x/logo.png", "https://cdn.x/logo.png"],
    ["https://s.sch.id", null, null],
  ])("%s + %s", (base, logo, expected) => {
    expect(resolveLogoUrl(base, logo)).toBe(expected);
  });
});
