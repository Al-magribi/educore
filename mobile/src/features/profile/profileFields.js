// Daftar field Data Siswa (urutan & label sama dengan form website) dan
// konversi tanggal antara tampilan (DD-MM-YYYY) dan server (YYYY-MM-DD).

/**
 * @typedef {{ key: string, label: string, kind?: "text"|"number"|"date"|"gender"|"nik"|"phone"|"multiline" }} FieldDef
 * @type {{ key: string, title: string, fields: FieldDef[] }[]}
 */
export const PROFILE_SECTIONS = [
  {
    key: "personal",
    title: "Informasi pribadi",
    fields: [
      { key: "full_name", label: "Nama lengkap" },
      { key: "gender", label: "Jenis kelamin", kind: "gender" },
      { key: "nis", label: "NIS" },
      { key: "nisn", label: "NISN", kind: "number" },
      { key: "birth_place", label: "Tempat lahir" },
      { key: "birth_date", label: "Tanggal lahir", kind: "date" },
    ],
  },
  {
    key: "physical",
    title: "Fisik & alamat",
    fields: [
      { key: "height", label: "Tinggi badan (cm)", kind: "number" },
      { key: "weight", label: "Berat badan (kg)", kind: "number" },
      { key: "head_circumference", label: "Lingkar kepala (cm)", kind: "number" },
      { key: "order_number", label: "Anak ke-", kind: "number" },
      { key: "siblings_count", label: "Jumlah saudara", kind: "number" },
      { key: "postal_code", label: "Kode pos", kind: "number" },
      { key: "address", label: "Alamat lengkap", kind: "multiline" },
    ],
  },
  {
    key: "father",
    title: "Data ayah",
    fields: [
      { key: "father_name", label: "Nama ayah" },
      { key: "father_nik", label: "NIK ayah", kind: "nik" },
      { key: "father_birth_place", label: "Tempat lahir ayah" },
      { key: "father_birth_date", label: "Tanggal lahir ayah", kind: "date" },
      { key: "father_phone", label: "No. telepon ayah", kind: "phone" },
    ],
  },
  {
    key: "mother",
    title: "Data ibu",
    fields: [
      { key: "mother_name", label: "Nama ibu" },
      { key: "mother_nik", label: "NIK ibu", kind: "nik" },
      { key: "mother_birth_place", label: "Tempat lahir ibu" },
      { key: "mother_birth_date", label: "Tanggal lahir ibu", kind: "date" },
      { key: "mother_phone", label: "No. telepon ibu", kind: "phone" },
    ],
  },
];

export const ALL_FIELDS = PROFILE_SECTIONS.flatMap((section) => section.fields);

export const GENDER_LABEL = { L: "Laki-laki", P: "Perempuan" };

/** "2012-05-03" → "03-05-2012"; kosong → "". */
export function toDisplayDate(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? ""));
  return match ? `${match[3]}-${match[2]}-${match[1]}` : "";
}

/**
 * "3-5-2012" / "03/05/2012" → "2012-05-03". Kosong → null.
 * @returns {string|null|undefined} undefined bila formatnya salah atau tanggalnya tidak ada.
 */
export function parseDisplayDate(text) {
  const raw = String(text ?? "").trim();
  if (!raw) return null;
  const match = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/.exec(raw);
  if (!match) return undefined;
  const [day, month, year] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day ||
    year < 1900
  ) {
    return undefined;
  }
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/** Nilai untuk ditampilkan di layar lihat. */
export function displayValue(field, value) {
  if (value === null || value === undefined || value === "") return "–";
  if (field.kind === "gender") return GENDER_LABEL[value] ?? value;
  if (field.kind === "date") return toDisplayDate(value) || value;
  return String(value);
}

/**
 * Nilai form (teks) → nilai server + pesan error per field.
 * @returns {{ values: object, errors: Record<string, string> }}
 */
export function formToProfile(form) {
  const values = {};
  const errors = {};
  for (const field of ALL_FIELDS) {
    const raw = String(form[field.key] ?? "").trim();
    if (field.kind === "date") {
      const parsed = parseDisplayDate(raw);
      if (parsed === undefined) errors[field.key] = "Tulis tanggal seperti 03-05-2012.";
      else values[field.key] = parsed;
      continue;
    }
    if (field.kind === "nik" && raw && !/^\d{16}$/.test(raw)) {
      errors[field.key] = "NIK harus 16 digit angka.";
    }
    if (field.kind === "phone" && raw && !/^\+?\d{8,15}$/.test(raw.replace(/[\s-]/g, ""))) {
      errors[field.key] = "Nomor telepon tidak valid.";
    }
    if (field.kind === "number" && raw && !/^\d+([.,]\d+)?$/.test(raw)) {
      errors[field.key] = "Isi dengan angka.";
    }
    values[field.key] = raw === "" ? null : field.kind === "gender" ? raw : raw.replace(",", ".");
  }
  if (!values.full_name) errors.full_name = "Nama lengkap wajib diisi.";
  return { values, errors };
}

/** Profil server → nilai awal form (teks). */
export function profileToForm(profile) {
  return Object.fromEntries(
    ALL_FIELDS.map((field) => {
      const value = profile?.[field.key];
      if (value === null || value === undefined) return [field.key, ""];
      return [field.key, field.kind === "date" ? toDisplayDate(value) : String(value)];
    }),
  );
}

/** Hanya field yang berubah dibanding profil awal. */
export function changedFields(original, values) {
  return Object.fromEntries(
    Object.entries(values).filter(([key, value]) => (original?.[key] ?? null) !== value),
  );
}
