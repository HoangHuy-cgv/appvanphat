const RESERVED_PORTS = [5173];

// Ports a browser or fetch() refuses to use (WHATWG fetch "bad port"
// list: SMTP/FTP/IRC ports such as 6665-6669). Vite binds them fine and
// prints ready, but neither the run-e2e.mjs readiness probe (undici
// throws "bad port") nor Chromium (ERR_UNSAFE_PORT) can load the page,
// so the shard would idle until the 120 s timeout. Skip them like 5173.
const UNSAFE_PORTS = new Set([
  1, 7, 9, 11, 13, 15, 17, 19, 20, 21, 22, 23, 25, 37, 42, 43, 53, 69, 77, 79,
  87, 95, 101, 102, 103, 104, 109, 110, 111, 113, 115, 117, 119, 123, 135, 137,
  138, 139, 143, 161, 179, 389, 427, 465, 512, 513, 514, 515, 526, 530, 531,
  532, 540, 548, 554, 556, 563, 587, 601, 636, 989, 990, 993, 995, 2049, 3659,
  4045, 4190, 5060, 5061, 6000, 6566, 6665, 6666, 6667, 6668, 6669, 6697,
]);

export function portOffset(runId) {
  const value = Number(runId);
  if (!Number.isInteger(value) || value <= 0) return 0;
  return (value % 100) * 20;
}

export function isPortTaken(text) {
  return /EADDRINUSE|already in use/i.test(String(text));
}

export async function pickPort(start, isFree, limit = 20) {
  for (let port = start; port < start + limit; port += 1) {
    if (RESERVED_PORTS.includes(port)) continue;
    if (UNSAFE_PORTS.has(port)) continue;
    if (await isFree(port)) return port;
  }
  throw new Error(`no free port from ${start} to ${start + limit - 1}`);
}
