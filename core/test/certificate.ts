/** A self-signed certificate, made anew for each run, so that no private key is in the repository. */

import { generateKeyPairSync, sign } from "node:crypto";

const der = (tag: number, ...parts: Uint8Array[]): Buffer => {
  const body = Buffer.concat(parts);
  const n = body.length;
  return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), body]);
};
const seq = (...parts: Uint8Array[]) => der(0x30, ...parts);

export function selfSigned(name = "DunneLearn test"): { key: string; cert: string } {
  const { privateKey, publicKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const ecdsaSha256 = seq(der(0x06, Buffer.from("2a8648ce3d040302", "hex")));
  const subject = seq(der(0x31, seq(der(0x06, Buffer.from("550403", "hex")), der(0x0c, Buffer.from(name)))));
  const validity = seq(...["200101000000Z", "491231235959Z"].map((t) => der(0x17, Buffer.from(t))));
  const body = seq(
    der(0xa0, der(0x02, Buffer.from([2]))), // version 3
    der(0x02, Buffer.from([1])), ecdsaSha256, subject, validity, subject,
    publicKey.export({ type: "spki", format: "der" }),
  );
  const cert = seq(body, ecdsaSha256, der(0x03, Buffer.from([0]), sign("sha256", body, privateKey)));
  return {
    key: privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
    cert: `-----BEGIN CERTIFICATE-----\n${cert.toString("base64").replace(/(.{64})/g, "$1\n")}\n-----END CERTIFICATE-----\n`,
  };
}
