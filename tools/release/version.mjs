#!/usr/bin/env node
/**
 * DunneLearn's version lives in several files; this keeps them in step.
 *
 *   node tools/release/version.mjs               check: every copy agrees (npm test runs this)
 *   node tools/release/version.mjs 0.9.1         set the version everywhere
 *   node tools/release/version.mjs --build 3     set the iOS build number (TestFlight wants a
 *                                                higher one for every upload)
 *
 * The version is x.y.z (no pre-release part: Apple's version fields refuse it). The iOS
 * build number is a whole number, kept in tauri.conf.json `bundle.iOS.bundleVersion`.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const VERSION = /^\d+\.\d+\.\d+$/;

/** Each copy: a file and how to read and replace the version in it. */
const COPIES = [
  { file: "package.json", re: /^( {2}"version": ")([^"]+)(")/m },
  { file: "package-lock.json", re: /^( {2}"name": "dunnelearn-core",\n {2}"version": ")([^"]+)(")/m },
  { file: "package-lock.json", re: /^( {4}"": \{\n {6}"name": "dunnelearn-core",\n {6}"version": ")([^"]+)(")/m },
  { file: "src-tauri/Cargo.toml", re: /^(version = ")([^"]+)(")/m },
  { file: "src-tauri/Cargo.lock", re: /^(name = "dunnelearn"\nversion = ")([^"]+)(")/m },
  { file: "src-tauri/tauri.conf.json", re: /^( {2}"version": ")([^"]+)(")/m },
  { file: "src-tauri/gen/apple/project.yml", re: /^(\s+CFBundleShortVersionString: )(\S+)()$/m },
  { file: "src-tauri/gen/apple/dunnelearn_iOS/Info.plist", re: /(<key>CFBundleShortVersionString<\/key>\s*<string>)([^<]+)(<)/ },
];

/** Each copy of the iOS build number. */
const BUILDS = [
  { file: "src-tauri/tauri.conf.json", re: /^(\s+"bundleVersion": ")([^"]+)(")/m },
  { file: "src-tauri/gen/apple/project.yml", re: /^(\s+CFBundleVersion: ")([^"]+)(")$/m },
  { file: "src-tauri/gen/apple/dunnelearn_iOS/Info.plist", re: /(<key>CFBundleVersion<\/key>\s*<string>)([^<]+)(<)/ },
];

const read = (file) => readFileSync(join(ROOT, file), "utf8");

/** Every copy's current value: [{file, value}], or value null where the pattern is missing. */
export function found(copies = COPIES) {
  return copies.map(({ file, re }) => ({ file, value: re.exec(read(file))?.[2] ?? null }));
}

function set(copies, value) {
  for (const { file, re } of copies) {
    const text = read(file);
    if (!re.test(text)) throw new Error(`no version in ${file}`);
    writeFileSync(join(ROOT, file), text.replace(re, `$1${value}$3`));
  }
}

/** Problems with the version files, as sentences ([] when all is well). */
export function problems() {
  const out = [];
  const versions = found();
  for (const { file, value } of versions) if (value === null) out.push(`${file}: no version found`);
  const values = new Set(versions.map((v) => v.value).filter(Boolean));
  if (values.size > 1) out.push(`versions differ: ${versions.map((v) => `${v.file} ${v.value}`).join(", ")}`);
  for (const v of values) if (!VERSION.test(v)) out.push(`${v} isn't x.y.z`);
  const builds = found(BUILDS);
  for (const { file, value } of builds) if (value === null) out.push(`${file}: no iOS build number found`);
  const numbers = new Set(builds.map((b) => b.value).filter(Boolean));
  if (numbers.size > 1) out.push(`iOS build numbers differ: ${builds.map((b) => `${b.file} ${b.value}`).join(", ")}`);
  for (const n of numbers) if (!/^\d+$/.test(n)) out.push(`iOS build number ${n} isn't a whole number`);
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [first, second] = process.argv.slice(2);
  if (first === "--build") {
    if (!/^\d+$/.test(second ?? "")) throw new Error("--build needs a whole number");
    set(BUILDS, second);
  } else if (first) {
    if (!VERSION.test(first)) throw new Error(`${first} isn't x.y.z`);
    set(COPIES, first);
  }
  const bad = problems();
  if (bad.length) {
    console.error(bad.join("\n"));
    process.exit(1);
  }
  console.log(`DunneLearn ${found()[0].value} (iOS build ${found(BUILDS)[0].value})`);
}
