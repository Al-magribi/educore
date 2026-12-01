import { formatBalance, formatPointValue, pointTypeMeta } from "../pointFormat";

describe("pointFormat", () => {
  it("memberi tanda dan label per jenis poin", () => {
    expect(formatPointValue("reward", 10)).toBe("+10");
    expect(formatPointValue("punishment", 5)).toBe("−5");
    expect(pointTypeMeta("reward").label).toBe("Prestasi");
    expect(pointTypeMeta("punishment").label).toBe("Pelanggaran");
  });

  it("memformat poin bersih bertanda", () => {
    expect(formatBalance(15)).toBe("+15");
    expect(formatBalance(-3)).toBe("−3");
    expect(formatBalance(0)).toBe("0");
  });
});
