import { fireEvent, render, screen } from "@testing-library/react-native";

import Button from "../Button";
import { EmptyState, ErrorState } from "../StateView";
import StatusBadge, { getStatusMeta } from "../StatusBadge";
import TextField from "../TextField";

describe("Button", () => {
  it("memanggil onPress", async () => {
    const onPress = jest.fn();
    await render(<Button title="Masuk" onPress={onPress} />);
    await fireEvent.press(screen.getByRole("button", { name: "Masuk" }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("tidak bisa ditekan saat disabled atau loading", async () => {
    const onPress = jest.fn();
    const { rerender } = await render(<Button title="Masuk" onPress={onPress} disabled />);
    await fireEvent.press(screen.getByRole("button"));
    await rerender(<Button title="Masuk" onPress={onPress} loading />);
    await fireEvent.press(screen.getByRole("button"));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole("button").props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true,
    });
  });
});

describe("TextField", () => {
  it("menampilkan label dan pesan error", async () => {
    await render(<TextField label="Username" error="Username wajib diisi." />);
    expect(screen.getByLabelText("Username")).toBeTruthy();
    expect(screen.getByText("Username wajib diisi.")).toBeTruthy();
  });

  it("kata sandi bisa ditampilkan dan disembunyikan", async () => {
    await render(<TextField label="Kata sandi" secure />);
    const input = screen.getByLabelText("Kata sandi");
    expect(input.props.secureTextEntry).toBe(true);

    await fireEvent.press(screen.getByRole("button", { name: "Tampilkan kata sandi" }));
    expect(screen.getByLabelText("Kata sandi").props.secureTextEntry).toBe(false);
    expect(screen.getByRole("button", { name: "Sembunyikan kata sandi" })).toBeTruthy();
  });
});

describe("StatusBadge", () => {
  it.each([
    ["hadir", "Hadir"],
    ["terlambat", "Terlambat"],
    ["izin", "Izin"],
    ["sakit", "Sakit"],
    ["alpa", "Alpa"],
    ["libur", "Libur"],
    ["belum_absen", "Belum absen"],
  ])("%s → %s", async (status, label) => {
    await render(<StatusBadge status={status} />);
    expect(screen.getByText(label)).toBeTruthy();
    expect(screen.getByLabelText(`Status: ${label}`)).toBeTruthy();
  });

  it("status baru dari server tetap tampil netral", async () => {
    expect(getStatusMeta("dispensasi_lomba")).toEqual({
      label: "Dispensasi lomba",
      tone: "neutral",
    });
    expect(getStatusMeta(null).label).toBe("Tidak diketahui");
  });
});

describe("EmptyState & ErrorState", () => {
  it("EmptyState dengan tombol aksi", async () => {
    const onAction = jest.fn();
    await render(
      <EmptyState
        title="Belum ada data absensi bulan ini."
        actionLabel="Lihat bulan lalu"
        onAction={onAction}
      />,
    );
    await fireEvent.press(screen.getByRole("button", { name: "Lihat bulan lalu" }));
    expect(onAction).toHaveBeenCalled();
  });

  it("ErrorState memakai pesan server dan tombol Coba lagi", async () => {
    const onRetry = jest.fn();
    await render(
      <ErrorState error={{ status: 403, data: { message: "Akses ditolak." } }} onRetry={onRetry} />,
    );
    expect(screen.getByText("Gagal memuat data")).toBeTruthy();
    expect(screen.getByText("Akses ditolak.")).toBeTruthy();
    await fireEvent.press(screen.getByRole("button", { name: "Coba lagi" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("ErrorState untuk gangguan koneksi", async () => {
    await render(<ErrorState error={{ status: "FETCH_ERROR" }} />);
    expect(screen.getByText("Tidak bisa terhubung")).toBeTruthy();
  });
});
