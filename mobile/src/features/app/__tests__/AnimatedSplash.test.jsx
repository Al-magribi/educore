import { act, render, screen } from "@testing-library/react-native";
import { AccessibilityInfo } from "react-native";

import AnimatedSplash from "../AnimatedSplash";

describe("AnimatedSplash", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest
      .spyOn(AccessibilityInfo, "isReduceMotionEnabled")
      .mockResolvedValue(false);
  });
  afterEach(() => {
    jest.useRealTimers();
    jest.restoreAllMocks();
  });

  it("menampilkan nama aplikasi dan label memuat", async () => {
    await render(<AnimatedSplash ready={false} onFinish={jest.fn()} />);
    expect(screen.getByLabelText("Memuat EduCore")).toBeTruthy();
    expect(screen.getByText("E")).toBeTruthy();
    expect(screen.getByText("C")).toBeTruthy();
  });

  it("tidak selesai sebelum aplikasi siap", async () => {
    const onFinish = jest.fn();
    await render(<AnimatedSplash ready={false} onFinish={onFinish} />);
    await act(async () => {
      jest.advanceTimersByTime(5000);
    });
    expect(onFinish).not.toHaveBeenCalled();
  });

  it("memanggil onFinish setelah siap dan animasi masuk selesai", async () => {
    const onFinish = jest.fn();
    await render(<AnimatedSplash ready onFinish={onFinish} />);
    // Tahap 1: animasi masuk selesai. Tahap 2: animasi keluar berjalan.
    for (let i = 0; i < 2; i += 1) {
      await act(async () => {
        jest.advanceTimersByTime(3000);
      });
    }
    expect(onFinish).toHaveBeenCalledTimes(1);
  });
});
