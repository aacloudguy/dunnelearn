/**
 * Requests to a DunneTurnstile on another computer, for the dev server and the tests; the app
 * does the same in src-tauri/src/turnstile.rs. The rules are in DunneTurnstile's guide
 * (`/guide`, "Which connection"): the certificate is its own, so the usual check is replaced by
 * ours, which runs before a single byte of the request is written.
 */

import { createHash, createHmac } from "node:crypto";
import { request as httpRequest } from "node:http";
import { isIP } from "node:net";
import { connect, type TLSSocket } from "node:tls";

import { type CertificateCheck, type PinnedAnswer, PinnedError, type PinnedRequest } from "../platform.ts";

const MAX_ANSWER = 1024 * 1024;

/** A pairing code's last 6 digits, from its first 6 and the certificate it is made for. */
export function codeEnd(first: string, fingerprint: Uint8Array): string {
  const mac = createHmac("sha256", first).update(fingerprint).digest();
  return String(mac.readUInt32BE(0) % 1_000_000).padStart(6, "0");
}

export function codeFits(code: string, fingerprint: Uint8Array): boolean {
  return /^\d{12}$/.test(code) && codeEnd(code.slice(0, 6), fingerprint) === code.slice(6);
}

function fits(check: CertificateCheck, print: Buffer): boolean {
  if (check === "any") return true;
  return "code" in check ? codeFits(check.code, print) : check.fingerprint === print.toString("hex");
}

export function pinnedRequest(r: PinnedRequest): Promise<PinnedAnswer> {
  return new Promise((resolve, reject) => {
    const url = new URL(r.base);
    if (url.protocol !== "https:") throw new PinnedError("unreachable", "only https");
    if (r.token !== undefined && (r.check === "any" || !("fingerprint" in r.check))) {
      throw new PinnedError("mismatch", "a token needs a known certificate");
    }
    if (r.path === "/pair" && (r.check === "any" || !("code" in r.check))) {
      throw new PinnedError("mismatch", "a code must be checked first");
    }
    const host = url.hostname.replace(/^\[|\]$/g, "");
    const socket: TLSSocket = connect({
      host, port: Number(url.port) || 443, minVersion: "TLSv1.3",
      ...(isIP(host) ? {} : { servername: host }),
      rejectUnauthorized: false, // replaced by the check in `secureConnect`
    });
    let done = false;
    const end = (go: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      go();
      socket.destroy();
    };
    const fail = (err: Error) => end(() => reject(err));
    const timer = setTimeout(() => fail(new PinnedError("unreachable", "no answer in time")), r.timeoutMs);
    socket.on("error", (err: NodeJS.ErrnoException) =>
      fail(new PinnedError(/^(ERR_SSL|EPROTO)/.test(err.code ?? "") ? "noTls" : "unreachable", err.message)));
    socket.on("close", () => fail(new PinnedError("unreachable", "the connection ended")));
    socket.once("secureConnect", () => {
      const leaf = socket.getPeerCertificate().raw;
      const print = createHash("sha256").update(leaf ?? "").digest();
      if (!leaf || !fits(r.check, print)) return fail(new PinnedError("mismatch"));
      const form = new URLSearchParams(r.fields).toString();
      const req = httpRequest({
        createConnection: () => socket,
        method: r.method,
        path: r.path + (r.method === "GET" && form ? `?${form}` : ""),
        headers: {
          Host: url.host,
          Connection: "close",
          ...(r.token ? { "X-DunneTurnstile-Token": r.token } : {}),
          ...(r.method === "POST" ? { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(form) } : {}),
        },
      }, (res) => {
        const parts: Buffer[] = [];
        let size = 0;
        res.on("data", (part: Buffer) => {
          size += part.length;
          if (size > MAX_ANSWER) fail(new PinnedError("unreachable", "the answer is too long"));
          else parts.push(part);
        });
        res.on("end", () => end(() => resolve({
          status: res.statusCode ?? 0, body: Buffer.concat(parts).toString("utf8"), fingerprint: print.toString("hex"),
        })));
      });
      req.on("error", (err) => fail(new PinnedError("unreachable", err.message)));
      req.end(r.method === "POST" ? form : undefined);
    });
  });
}
