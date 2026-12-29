import { expect, test } from "vitest";

// @ts-expect-error: a plain .mjs tool without types
import { found, problems } from "../release/version.mjs";

test("every copy of the version agrees (tools/release/version.mjs)", () => {
  expect(problems()).toEqual([]);
  expect((found() as { value: string }[]).length).toBeGreaterThanOrEqual(8);
});
