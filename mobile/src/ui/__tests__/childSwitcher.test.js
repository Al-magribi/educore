import { displayName, initialsOf } from "../ChildSwitcher";

describe("ChildSwitcher helpers", () => {
  it("merapikan nama huruf kapital semua", () => {
    expect(displayName("ABDUL AZIZ PULUNGAN")).toBe("Abdul Aziz Pulungan");
    expect(displayName("SITI NUR'AINI")).toBe("Siti Nur'Aini");
    expect(displayName("  AHMAD  ")).toBe("Ahmad");
  });

  it("tidak mengubah nama yang sudah berhuruf campuran", () => {
    expect(displayName("Ahmad bin Fauzi")).toBe("Ahmad bin Fauzi");
    expect(displayName(null)).toBe("");
  });

  it("mengambil maksimal dua inisial", () => {
    expect(initialsOf("Abdul Aziz Pulungan")).toBe("AA");
    expect(initialsOf("Rina")).toBe("R");
    expect(initialsOf("")).toBe("");
  });
});
