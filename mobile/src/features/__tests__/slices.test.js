import sessionReducer, {
  noticeDismissed,
  sessionExpired,
  sessionHydrated,
  signedIn,
  signedOut,
} from "../auth/sessionSlice";
import schoolReducer, {
  schoolCleared,
  schoolHydrated,
  schoolSelected,
  selectHasFeature,
} from "../school/schoolSlice";

const SAVED = {
  host: "sekolah.sch.id",
  baseUrl: "https://sekolah.sch.id",
  school: { name: "SMA Contoh" },
  features: ["attendance_push"],
  apiVersion: 1,
};

describe("schoolSlice", () => {
  it("hydrate tanpa data → none", () => {
    const state = schoolReducer(undefined, schoolHydrated(null));
    expect(state.status).toBe("none");
    expect(state.baseUrl).toBeNull();
  });

  it("hydrate/pilih sekolah → selected", () => {
    const state = schoolReducer(undefined, schoolSelected(SAVED));
    expect(state).toMatchObject({ status: "selected", baseUrl: SAVED.baseUrl });
    expect(selectHasFeature({ school: state }, "attendance_push")).toBe(true);
    expect(selectHasFeature({ school: state }, "billing")).toBe(false);
  });

  it("ganti sekolah mengosongkan semuanya", () => {
    const selected = schoolReducer(undefined, schoolHydrated(SAVED));
    expect(schoolReducer(selected, schoolCleared())).toMatchObject({
      status: "none",
      baseUrl: null,
      features: [],
    });
  });
});

describe("sessionSlice", () => {
  it("hydrate sesuai ada/tidaknya token", () => {
    expect(sessionReducer(undefined, sessionHydrated({ hasToken: true })).status).toBe(
      "signedIn",
    );
    expect(sessionReducer(undefined, sessionHydrated({ hasToken: false })).status).toBe(
      "signedOut",
    );
  });

  it("sesi berakhir memberi pesan untuk layar Login", () => {
    const signedInState = sessionReducer(undefined, signedIn({ id: 1, role: "student" }));
    const state = sessionReducer(signedInState, sessionExpired());
    expect(state).toEqual({
      status: "signedOut",
      user: null,
      notice: "Sesi berakhir, silakan masuk lagi.",
    });
    expect(sessionReducer(state, noticeDismissed()).notice).toBeNull();
  });

  it("login ulang menghapus pesan lama", () => {
    const expired = sessionReducer(undefined, sessionExpired());
    expect(sessionReducer(expired, signedIn({ id: 2 })).notice).toBeNull();
  });

  it("keluar dengan pesan opsional", () => {
    const state = sessionReducer(undefined, signedOut({ notice: "Untuk siswa saja." }));
    expect(state).toMatchObject({ status: "signedOut", notice: "Untuk siswa saja." });
    expect(sessionReducer(undefined, signedOut()).notice).toBeNull();
  });
});
