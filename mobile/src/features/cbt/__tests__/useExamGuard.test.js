import { act, renderHook } from "@testing-library/react-native";
import { AppState } from "react-native";

import { useExamGuard } from "../useExamGuard";

const mockWindowListeners = new Set();
jest.mock("../../../../modules/exam-guard", () => ({
  getWindowState: () => ({ focused: true, multiWindow: false }),
  addWindowStateListener: (listener) => {
    mockWindowListeners.add(listener);
    return () => mockWindowListeners.delete(listener);
  },
}));

let appStateListener;
beforeEach(() => {
  mockWindowListeners.clear();
  appStateListener = null;
  jest.spyOn(AppState, "addEventListener").mockImplementation((_event, listener) => {
    appStateListener = listener;
    return { remove: jest.fn() };
  });
  Object.defineProperty(AppState, "currentState", { value: "active", configurable: true });
});

afterEach(() => jest.restoreAllMocks());

const setWindow = (state) =>
  act(async () => mockWindowListeners.forEach((listener) => listener(state)));
const setAppState = (state) => act(async () => appStateListener(state));

async function setup(enabled = true) {
  const onLeave = jest.fn();
  const onReturn = jest.fn();
  const hook = await renderHook((props) => useExamGuard(props), {
    initialProps: { enabled, onLeave, onReturn },
  });
  return { onLeave, onReturn, hook };
}

describe("useExamGuard", () => {
  it("pindah aplikasi lalu kembali: satu leave dan satu return", async () => {
    const { onLeave, onReturn } = await setup();
    await setAppState("inactive");
    await setAppState("background");
    expect(onLeave).toHaveBeenCalledTimes(1);
    await setAppState("active");
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it("panel notifikasi (kehilangan fokus) dihitung keluar", async () => {
    const { onLeave, onReturn } = await setup();
    await setWindow({ focused: false, multiWindow: false });
    expect(onLeave).toHaveBeenCalledTimes(1);
    await setWindow({ focused: true, multiWindow: false });
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it("split screen tetap dihitung keluar walau aplikasi aktif dan fokus", async () => {
    const { onLeave, onReturn } = await setup();
    await setWindow({ focused: true, multiWindow: true });
    expect(onLeave).toHaveBeenCalledTimes(1);
    await setWindow({ focused: false, multiWindow: true });
    expect(onLeave).toHaveBeenCalledTimes(1);
    await setWindow({ focused: true, multiWindow: false });
    expect(onReturn).toHaveBeenCalledTimes(1);
  });

  it("tidak memantau apa pun saat belum di halaman ujian", async () => {
    const { onLeave } = await setup(false);
    expect(appStateListener).toBeNull();
    expect(mockWindowListeners.size).toBe(0);
    expect(onLeave).not.toHaveBeenCalled();
  });

  it("melepas listener saat ujian selesai", async () => {
    const { hook, onLeave, onReturn } = await setup();
    await hook.rerender({ enabled: false, onLeave, onReturn });
    expect(mockWindowListeners.size).toBe(0);
  });
});
