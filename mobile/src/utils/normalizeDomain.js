// Mengubah ketikan pengguna di layar "Masukkan domain sekolah" menjadi base URL
// server sekolah. Lihat docs/RANCANGAN.md §3.1.
//
// - trim, huruf kecil, buang skema, kredensial, path, query, hash, "/" di akhir
// - selalu https; http:// dan IP/localhost hanya bila allowInsecure (build development)

const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const IPV4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/;

const ERRORS = {
  empty: "Masukkan domain sekolah.",
  invalid: "Domain tidak valid. Contoh: sekolah.sch.id",
  local: "Masukkan domain sekolah, bukan alamat IP. Contoh: sekolah.sch.id",
};

const isIpv4 = (host) => {
  const m = IPV4.exec(host);
  return Boolean(m) && m.slice(1).every((part) => Number(part) <= 255);
};

const isValidHostname = (host) => {
  if (host.length > 253) return false;
  const labels = host.split(".");
  if (labels.length < 2) return false;
  // TLD tidak boleh hanya angka (itu berarti IP yang salah ketik).
  if (/^\d+$/.test(labels[labels.length - 1])) return false;
  return labels.every((label) => LABEL.test(label));
};

/**
 * @param {string} input
 * @param {{ allowInsecure?: boolean }} [options]
 * @returns {{ ok: true, host: string, baseUrl: string } | { ok: false, error: string }}
 */
export function normalizeDomain(input, { allowInsecure = false } = {}) {
  let value = String(input ?? "")
    .trim()
    .toLowerCase();
  if (!value) return { ok: false, error: ERRORS.empty };

  let scheme = null;
  const schemeMatch = /^([a-z][a-z0-9+.-]*):\/\//.exec(value);
  if (schemeMatch) {
    scheme = schemeMatch[1];
    if (scheme !== "http" && scheme !== "https") {
      return { ok: false, error: ERRORS.invalid };
    }
    value = value.slice(schemeMatch[0].length);
  }

  // Ambil bagian host[:port] saja.
  value = value.split(/[/?#]/)[0];
  value = value.slice(value.lastIndexOf("@") + 1);
  value = value.replace(/\.+$/, "");

  const portMatch = /:(\d{1,5})$/.exec(value);
  const port = portMatch ? Number(portMatch[1]) : null;
  const host = portMatch ? value.slice(0, portMatch.index) : value;

  if (!host || value.includes(" ")) return { ok: false, error: ERRORS.invalid };
  if (port !== null && (port < 1 || port > 65535)) {
    return { ok: false, error: ERRORS.invalid };
  }

  const isLocal = host === "localhost" || isIpv4(host);
  if (isLocal && !allowInsecure) return { ok: false, error: ERRORS.local };
  if (!isLocal && !isValidHostname(host)) {
    return { ok: false, error: ERRORS.invalid };
  }

  // Di production http:// dinaikkan ke https. Di development, skema yang
  // diketik dipakai; IP/localhost tanpa skema dianggap server lokal (http).
  let protocol = "https";
  if (allowInsecure && (scheme === "http" || (!scheme && isLocal))) {
    protocol = "http";
  }

  const hostWithPort = port !== null ? `${host}:${port}` : host;
  return { ok: true, host: hostWithPort, baseUrl: `${protocol}://${hostWithPort}` };
}
