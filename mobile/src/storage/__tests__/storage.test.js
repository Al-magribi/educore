import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";

import { clearToken, getToken, loadToken, saveToken } from "../authToken";
import { clearSchool, loadSchool, saveSchool } from "../schoolStorage";

jest.mock("@react-native-async-storage/async-storage", () =>
  require("@react-native-async-storage/async-storage/jest/async-storage-mock"),
);

// Nama berawalan "mock" boleh dipakai di dalam factory jest.mock.
const mockSecureStore = new Map();

jest.mock("expo-secure-store", () => ({
  getItemAsync: jest.fn(async (key) => mockSecureStore.get(key) ?? null),
  setItemAsync: jest.fn(async (key, value) => {
    mockSecureStore.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key) => {
    mockSecureStore.delete(key);
  }),
}));

const SCHOOL = {
  host: "smaalbayan.sch.id",
  baseUrl: "https://smaalbayan.sch.id",
  school: { name: "SMA Al Bayan", logo_url: "/assets/web/logo.png" },
  features: ["attendance_push"],
  apiVersion: 1,
};

beforeEach(async () => {
  mockSecureStore.clear();
  await AsyncStorage.clear();
  await clearToken();
});

describe("authToken", () => {
  it("menyimpan ke SecureStore dan menyalin ke memori", async () => {
    await saveToken("jwt-abc");
    expect(getToken()).toBe("jwt-abc");
    expect(SecureStore.setItemAsync).toHaveBeenCalledWith("educore.auth_token", "jwt-abc");
  });

  it("loadToken membaca token yang tersimpan", async () => {
    mockSecureStore.set("educore.auth_token", "jwt-lama");
    expect(getToken()).toBeNull();
    await expect(loadToken()).resolves.toBe("jwt-lama");
    expect(getToken()).toBe("jwt-lama");
  });

  it("loadToken mengembalikan null bila Keystore gagal dibaca", async () => {
    SecureStore.getItemAsync.mockRejectedValueOnce(new Error("keystore"));
    await expect(loadToken()).resolves.toBeNull();
  });

  it("clearToken menghapus dari memori dan SecureStore", async () => {
    await saveToken("jwt-abc");
    await clearToken();
    expect(getToken()).toBeNull();
    expect(mockSecureStore.has("educore.auth_token")).toBe(false);
  });

  it("menolak token kosong", async () => {
    await expect(saveToken("")).rejects.toThrow();
  });

  it("token tidak pernah ditulis ke AsyncStorage", async () => {
    await saveToken("jwt-rahasia");
    await saveSchool(SCHOOL);
    const keys = await AsyncStorage.getAllKeys();
    const values = await AsyncStorage.multiGet(keys);
    expect(JSON.stringify(values)).not.toContain("jwt-rahasia");
  });
});

describe("schoolStorage", () => {
  it("menyimpan dan membaca kembali sekolah", async () => {
    await saveSchool(SCHOOL);
    await expect(loadSchool()).resolves.toEqual(SCHOOL);
  });

  it("null bila belum ada sekolah", async () => {
    await expect(loadSchool()).resolves.toBeNull();
  });

  it("null bila data rusak atau versi skema berbeda", async () => {
    await AsyncStorage.setItem("educore.school", "{bukan json");
    await expect(loadSchool()).resolves.toBeNull();
    await AsyncStorage.setItem("educore.school", JSON.stringify({ v: 99, ...SCHOOL }));
    await expect(loadSchool()).resolves.toBeNull();
  });

  it("clearSchool menghapus sekolah", async () => {
    await saveSchool(SCHOOL);
    await clearSchool();
    await expect(loadSchool()).resolves.toBeNull();
  });
});
