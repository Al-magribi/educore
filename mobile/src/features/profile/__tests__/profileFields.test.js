import {
  changedFields,
  displayValue,
  formToProfile,
  parseDisplayDate,
  profileToForm,
  toDisplayDate,
} from "../profileFields";

const PROFILE = {
  full_name: "Abdul Azis",
  gender: "L",
  birth_date: "2012-05-03",
  father_nik: null,
  height: "140",
};

describe("profileFields", () => {
  it("mengubah tanggal antara tampilan dan server", () => {
    expect(toDisplayDate("2012-05-03")).toBe("03-05-2012");
    expect(toDisplayDate(null)).toBe("");
    expect(parseDisplayDate("3-5-2012")).toBe("2012-05-03");
    expect(parseDisplayDate("03/05/2012")).toBe("2012-05-03");
    expect(parseDisplayDate("")).toBeNull();
    expect(parseDisplayDate("31-02-2012")).toBeUndefined();
    expect(parseDisplayDate("2012-05-03")).toBeUndefined();
  });

  it("menampilkan nilai kosong sebagai tanda pisah", () => {
    expect(displayValue({ kind: "gender" }, "P")).toBe("Perempuan");
    expect(displayValue({ kind: "date" }, "2012-05-03")).toBe("03-05-2012");
    expect(displayValue({}, null)).toBe("–");
  });

  it("form → profil: validasi NIK, telepon, tanggal, dan nama wajib", () => {
    const form = {
      ...profileToForm(PROFILE),
      father_nik: "123",
      mother_phone: "abc",
      birth_date: "32-01-2012",
    };
    const { errors } = formToProfile(form);
    expect(errors.father_nik).toBe("NIK harus 16 digit angka.");
    expect(errors.mother_phone).toBe("Nomor telepon tidak valid.");
    expect(errors.birth_date).toMatch(/03-05-2012/);
    expect(formToProfile({ ...profileToForm(PROFILE), full_name: " " }).errors.full_name).toBe(
      "Nama lengkap wajib diisi.",
    );
  });

  it("hanya mengirim field yang berubah", () => {
    const form = { ...profileToForm(PROFILE), height: "145", birth_place: "" };
    const { values, errors } = formToProfile(form);
    expect(errors).toEqual({});
    expect(changedFields(PROFILE, values)).toEqual({ height: "145" });
  });
});
