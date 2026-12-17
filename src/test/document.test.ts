import { test, expect } from "vitest";
import { parseDoc } from "../modules/document";
test("restrict editor JSON and extract searchable text", () => {
  const doc = (type: string) =>
    JSON.stringify({
      type: "doc",
      content: [
        {
          type: "paragraph",
          content: [{ type: "text", text: "hello", marks: [{ type }] }],
        },
      ],
    });
  expect(parseDoc(doc("bold")).text).toBe("hello");
  expect(() => parseDoc(doc("script"))).toThrow();
  expect(() => parseDoc("a".repeat(51201))).toThrow();
});
