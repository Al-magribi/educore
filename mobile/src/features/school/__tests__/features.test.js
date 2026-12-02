import { featureKey, hasFeature } from "../features";

describe("fitur per role", () => {
  it("siswa memakai awalan student:, orang tua tanpa awalan", () => {
    expect(featureKey("student", "tahfiz_report")).toBe("student:tahfiz_report");
    expect(featureKey("parent", "tahfiz_report")).toBe("tahfiz_report");
  });

  it("hasFeature", () => {
    const features = ["tahfiz_report", "student:cbt_exams"];
    expect(hasFeature(features, "parent", "tahfiz_report")).toBe(true);
    expect(hasFeature(features, "student", "tahfiz_report")).toBe(false);
    expect(hasFeature(features, "student", "cbt_exams")).toBe(true);
    expect(hasFeature(features, "parent", "cbt_exams")).toBe(false);
    expect(hasFeature(features, "student", null)).toBe(true);
    expect(hasFeature(features, null, "tahfiz_report")).toBe(false);
    expect(hasFeature(undefined, "parent", "x")).toBe(false);
  });
});
