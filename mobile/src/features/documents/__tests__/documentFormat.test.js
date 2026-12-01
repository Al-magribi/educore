import { extensionOf, formatFileSize, toUploadFile } from "../documentFormat";

describe("documentFormat", () => {
  it("menampilkan ukuran berkas", () => {
    expect(formatFileSize(340 * 1024)).toBe("340 KB");
    expect(formatFileSize(200)).toBe("1 KB");
    expect(formatFileSize(1.25 * 1024 * 1024)).toBe("1,3 MB");
    expect(formatFileSize(5 * 1024 * 1024)).toBe("5 MB");
    expect(formatFileSize(0)).toBe("");
  });

  it("membaca ekstensi", () => {
    expect(extensionOf("KK.JPEG")).toBe("jpeg");
    expect(extensionOf("tanpa-ekstensi")).toBe("");
  });

  it("menerima PDF/JPG/PNG sampai batas ukuran", () => {
    const { file, error } = toUploadFile({
      uri: "file:///cache/akta.pdf",
      name: "akta.pdf",
      mimeType: "application/pdf",
      size: 1024,
    });
    expect(error).toBeUndefined();
    expect(file).toEqual({
      uri: "file:///cache/akta.pdf",
      name: "akta.pdf",
      type: "application/pdf",
    });

    // Jenis MIME ditebak dari ekstensi bila picker tidak memberi.
    expect(toUploadFile({ uri: "file:///x.png", name: "x.png", size: 10 }).file.type).toBe(
      "image/png",
    );
  });

  it("menolak format lain dan berkas terlalu besar", () => {
    expect(toUploadFile({ uri: "file:///a.docx", name: "a.docx", size: 10 }).error).toMatch(
      /Format berkas tidak didukung/,
    );
    expect(
      toUploadFile({
        uri: "file:///a.pdf",
        name: "a.pdf",
        size: 6 * 1024 * 1024,
      }).error,
    ).toBe("Ukuran berkas 6 MB, melebihi batas 5 MB.");
    expect(
      toUploadFile(
        { uri: "file:///a.pdf", name: "a.pdf", size: 3 * 1024 * 1024 },
        { maxBytes: 2 * 1024 * 1024 },
      ).error,
    ).toBe("Ukuran berkas 3 MB, melebihi batas 2 MB.");
  });
});
