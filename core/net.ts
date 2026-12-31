/** Which addresses are at home. */

/**
 * This computer, a home or office network, or a VPN such as Tailscale. DunneTurnstile
 * is asked only there, and a site on the internet may not redirect there (fetch.ts).
 */
export function isNearby(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, "").toLowerCase();
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) {
    const [a, b] = h.split(".").map(Number) as [number, number];
    return a === 127 || a === 10 || (a === 192 && b === 168) || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) return h === "::1" || /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h);
  return h !== "" && (!h.includes(".") || h.endsWith(".local"));
}
