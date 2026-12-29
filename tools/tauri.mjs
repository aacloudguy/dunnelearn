#!/usr/bin/env node
/**
 * Runs the Tauri CLI (or, with --cargo, cargo in src-tauri/) with the Rust build folder on
 * the internal disk, on every system. The folder's last part must stay `target`: dev builds
 * find their resources only there. CARGO_TARGET_DIR, when already set (CI), wins.
 *
 *   node tools/tauri.mjs dev | build | ios build …
 *   node tools/tauri.mjs --cargo test
 *
 * Release builds also get --remap-path-prefix: Rust writes the full path of every source
 * file into the program (for panic messages), and those paths name the person who built it.
 * Xcode calls this script again for its Rust step (`ios xcode-script`), so that is covered too.
 */
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const env = { ...process.env };
env.CARGO_TARGET_DIR ||= join(homedir(), ".cache", "dunnelearn", "target");

const args = process.argv.slice(2);
const cargo = args[0] === "--cargo";
const [command, commandArgs, cwd] = cargo
  ? ["cargo", args.slice(1), join(ROOT, "src-tauri")]
  : [process.execPath, [join(ROOT, "node_modules", "@tauri-apps", "cli", "tauri.js"), ...args], ROOT];

const release = !cargo && !args.includes("--debug") && !args.includes("-d")
  && (args.includes("build") || (args.includes("xcode-script") && args.some((a) => /^release$/i.test(a))));
if (release) {
  const SEP = "\x1f"; // between flags in CARGO_ENCODED_RUSTFLAGS, so paths may hold spaces
  const given = env.CARGO_ENCODED_RUSTFLAGS?.split(SEP) ?? env.RUSTFLAGS?.split(/\s+/) ?? [];
  // The last match wins, so the more particular folders come after the home folder.
  const remap = [
    [homedir(), "/home"],
    [env.CARGO_HOME || join(homedir(), ".cargo"), "/cargo"],
    [env.CARGO_TARGET_DIR, "/target"],
    [ROOT, "/dunnelearn"],
  ].map(([from, to]) => `--remap-path-prefix=${from}=${to}`);
  env.CARGO_ENCODED_RUSTFLAGS = [...new Set([...given.filter(Boolean), ...remap])].join(SEP);
}

const run = spawnSync(command, commandArgs, { cwd, env, stdio: "inherit", shell: false });
if (run.error) {
  console.error(`Couldn't start ${cargo ? "cargo" : "the Tauri CLI"}: ${run.error.message}`);
  process.exit(1);
}
process.exit(run.status ?? 1);
