import { compareVersions, isUpdateRequired } from "../version";

describe("compareVersions", () => {
  it.each([
    ["1.0.0", "1.0.0", 0],
    ["1.0.0", "1.0.1", -1],
    ["1.2.0", "1.10.0", -1],
    ["2.0.0", "1.99.99", 1],
    ["1.0", "1.0.0", 0],
    ["v1.2.3", "1.2.3", 0],
    ["1.2.3-beta.1", "1.2.3", 0],
    ["abc", "0.0.0", 0],
  ])("%s vs %s = %i", (a, b, expected) => {
    expect(compareVersions(a, b)).toBe(expected);
  });
});

describe("isUpdateRequired", () => {
  it("true bila versi aplikasi di bawah minimum", () => {
    expect(isUpdateRequired("1.0.0", "1.1.0")).toBe(true);
  });

  it("false bila sama atau lebih baru", () => {
    expect(isUpdateRequired("1.1.0", "1.1.0")).toBe(false);
    expect(isUpdateRequired("1.2.0", "1.1.0")).toBe(false);
  });

  it.each([undefined, null, "", "x.y"])(
    "false bila server tidak memberi minimum yang valid (%p)",
    (min) => {
      expect(isUpdateRequired("1.0.0", min)).toBe(false);
    },
  );
});
