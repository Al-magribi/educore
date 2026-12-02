import {
  dataOfResponse,
  notificationIdOf,
  responseKey,
  routeForNotification,
} from "../pushData";

const response = (data, identifier = "n-1", actionIdentifier = "default") => ({
  actionIdentifier,
  notification: { request: { identifier, content: { data } } },
});

describe("routeForNotification", () => {
  it("absensi → tab Absensi dengan anak & tanggal", () => {
    expect(
      routeForNotification({
        type: "attendance",
        event: "checkin",
        student_id: 101,
        date: "2026-12-01",
        notification_id: 62,
      }),
    ).toEqual({ pathname: "/menu/attendance", params: { student_id: "101", date: "2026-12-01" } });
  });

  it("data absensi rusak tetap membuka Absensi tanpa parameter", () => {
    expect(routeForNotification({ type: "attendance", student_id: "x", date: "kemarin" })).toEqual({
      pathname: "/menu/attendance",
      params: {},
    });
  });

  it("jenis lain atau tanpa data → tab Notifikasi", () => {
    expect(routeForNotification({ type: "tagihan" })).toEqual({ pathname: "/notifications" });
    expect(routeForNotification(undefined)).toEqual({ pathname: "/notifications" });
  });
});

describe("data respons", () => {
  it("mengambil data dan id inbox", () => {
    const data = dataOfResponse(response({ type: "attendance", notification_id: "62" }));
    expect(notificationIdOf(data)).toBe(62);
    expect(notificationIdOf({ notification_id: 0 })).toBeNull();
    expect(dataOfResponse(null)).toEqual({});
  });

  it("kunci respons unik per notifikasi + aksi", () => {
    expect(responseKey(response({}, "abc", "default"))).toBe("abc:default");
    expect(responseKey({})).toBeNull();
  });
});
