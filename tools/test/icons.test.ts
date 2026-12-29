import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";

const ROOT = join(import.meta.dirname, "..", "..");
const SET = join(ROOT, "src-tauri/gen/apple/Assets.xcassets/AppIcon.appiconset");

/** A PNG's colour type (IHDR byte 25): 2 = RGB, 6 = RGB with alpha. */
const colourType = (file: string): number => readFileSync(join(SET, file))[25]!;

test("the iOS app icon has no alpha channel (App Store Connect refuses one)", () => {
  expect(readFileSync(join(SET, "AppIcon-1024.png")).subarray(1, 4).toString()).toBe("PNG");
  expect(colourType("AppIcon-1024.png")).toBe(2);
});
