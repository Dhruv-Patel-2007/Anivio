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
  expect(parseDoc(doc("italic")).text).toBe("hello");
  expect(parseDoc(doc("strike")).text).toBe("hello");
  expect(parseDoc(doc("code")).text).toBe("hello");
  expect(() => parseDoc(doc("script"))).toThrow();
  expect(() => parseDoc("a".repeat(51201))).toThrow();
});

test("reject extra keys, misplaced marks/attrs, invalid roots and deep trees", () => {
  expect(() =>
    parseDoc(
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", extra: "bad" }],
      }),
    ),
  ).toThrow();
  expect(() =>
    parseDoc(
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", marks: [{ type: "bold" }] }],
      }),
    ),
  ).toThrow();
  expect(() =>
    parseDoc(JSON.stringify({ type: "doc", content: [{ type: "heading" }] })),
  ).toThrow();
  expect(() =>
    parseDoc(
      JSON.stringify({
        type: "doc",
        content: [{ type: "paragraph", attrs: { level: 2 } }],
      }),
    ),
  ).toThrow();
  expect(() =>
    parseDoc(
      JSON.stringify({
        type: "doc",
        content: [{ type: "heading", attrs: { level: 1 }, content: [] }],
      }),
    ),
  ).toThrow();
  expect(() =>
    parseDoc(JSON.stringify({ type: "paragraph", content: [] })),
  ).toThrow();

  let nested: Record<string, unknown> = { type: "text", text: "x" };
  for (let i = 0; i < 18; i++)
    nested = { type: "blockquote", content: [nested] };
  expect(() =>
    parseDoc(JSON.stringify({ type: "doc", content: [nested] })),
  ).toThrow(/depth/);

  expect(() =>
    parseDoc(
      JSON.stringify({
        type: "doc",
        content: [
          {
            type: "paragraph",
            content: [{ type: "text", text: "あ".repeat(18000) }],
          },
        ],
      }),
    ),
  ).toThrow(/length/);
});

test("flatten multi-paragraph and bullet list documents cleanly", () => {
  const parsed = parseDoc(
    JSON.stringify({
      type: "doc",
      content: [
        {
          type: "heading",
          attrs: { level: 2 },
          content: [{ type: "text", text: "Title" }],
        },
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "One" }] },
              ],
            },
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [{ type: "text", text: "Two" }] },
              ],
            },
          ],
        },
      ],
    }),
  );
  expect(parsed.text).toBe("Title\nOne\nTwo");
});
