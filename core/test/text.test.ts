import { expect, test } from "vitest";

import { cpLen, cpSlice, unescape } from "../text.ts";

test("lengths and slices count code points, like Python", () => {
  expect(cpLen("🎉ab")).toBe(3);
  expect(cpLen("𠮷野家")).toBe(3);
  expect(cpSlice("🎉🎉🎉", 2)).toBe("🎉🎉");
  expect(cpLen("e\u0301")).toBe(2); // e + combining accent: two code points in Python too
});

test("unescape decodes HTML5 references like html.unescape", () => {
  expect(unescape("&amp; &lt;b&gt; &#39; &#x263a; &eacute; &copy")).toBe("& <b> ' ☺ é ©");
});
