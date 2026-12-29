import { expect, test } from "vitest";

import { annotationJsonSchema, annotationSchema, imageJsonSchema, Page } from "../models.ts";
import { catalog, LEGACY_SAMPLE, parity, SAMPLE } from "./helpers.ts";

test("JSON schemas match Python's exactly", async () => {
  const kinds = (await catalog()).noteKinds;
  expect(kinds).toEqual(parity.note_kinds);
  expect(JSON.stringify(annotationJsonSchema(kinds))).toBe(
    JSON.stringify(parity.annotation_schema),
  );
  expect(JSON.stringify(imageJsonSchema())).toBe(JSON.stringify(parity.image_schema));
});

test("schema is strict", async () => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const schema = annotationJsonSchema((await catalog()).noteKinds) as any;
  expect(schema.additionalProperties).toBe(false);
  for (const def of Object.values(schema.$defs) as Record<string, object>[]) {
    expect(def.additionalProperties).toBe(false);
    expect(new Set(def.required as unknown as string[])).toEqual(
      new Set(Object.keys(def.properties!)),
    );
  }
});

test("the sample validates and extra keys are refused", async () => {
  const schema = annotationSchema((await catalog()).noteKinds);
  expect(schema.parse(SAMPLE)).toEqual(SAMPLE);
  expect(schema.safeParse({ ...SAMPLE, extra: 1 }).success).toBe(false);
});

test("German-only annotations from v1 are upgraded like Python does", async () => {
  const schema = annotationSchema((await catalog()).noteKinds);
  expect(schema.parse(LEGACY_SAMPLE)).toEqual(parity.legacy_upgraded);
});

test("pages fill in defaults and drop unknown keys", () => {
  const page = Page.parse({
    url: "u", title: "t", site: "s", lang: "de",
    blocks: [{ id: 0, kind: "para", text: "x", lang: "de", surprise: 1 }],
  });
  expect(page.is_index).toBe(false);
  expect(page.image).toBe("");
  expect(page.blocks[0]).toEqual({ id: 0, kind: "para", text: "x", lang: "de", href: "", meta: "", depth: 0 });
});
