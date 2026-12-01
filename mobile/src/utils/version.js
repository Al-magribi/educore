// Perbandingan versi aplikasi (semver inti: MAJOR.MINOR.PATCH).
// Label prerelease/build (-beta, +5) diabaikan.

const parse = (version) => {
  const core = String(version ?? "")
    .trim()
    .replace(/^v/i, "")
    .split(/[-+]/)[0];
  if (!/^\d+(\.\d+){0,2}$/.test(core)) return null;
  const parts = core.split(".").map(Number);
  while (parts.length < 3) parts.push(0);
  return parts;
};

/**
 * @returns {number} -1 bila a < b, 0 bila sama, 1 bila a > b.
 * Versi yang tidak bisa dibaca dianggap 0.0.0.
 */
export function compareVersions(a, b) {
  const pa = parse(a) ?? [0, 0, 0];
  const pb = parse(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i += 1) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

/**
 * True bila aplikasi harus diperbarui. `minVersion` kosong/tidak valid berarti
 * server tidak mensyaratkan versi minimum.
 */
export function isUpdateRequired(appVersion, minVersion) {
  if (!parse(minVersion)) return false;
  return compareVersions(appVersion, minVersion) < 0;
}
