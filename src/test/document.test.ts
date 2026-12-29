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

test("inline anime nodes and legacy tags produce one searchable identity", () => {
  const paragraph = {
    type: "paragraph",
    content: [
      { type: "animeTag", attrs: { id: 23, label: "Selected" } },
      { type: "hardBreak" },
      { type: "text", text: "Also @[23]" },
    ],
  };
  const parsed = parseDoc(
    JSON.stringify({ type: "doc", content: [paragraph, paragraph] }),
  );
  expect(parsed.ids).toEqual([23]);
  expect(parsed.text).toBe("@[23]\nAlso @[23]\n@[23]\nAlso @[23]");
});
test("reject invalid nesting, unsafe marks, oversized UTF-8 content and invalid MAL IDs", () => {
  const text = { type: "text", text: "hello" };
  const paragraph = (child: unknown) => ({
    type: "paragraph",
    content: [child],
  });
  for (const item of [
    text,
    paragraph(paragraph(text)),
    paragraph({
      ...text,
      marks: [{ type: "link", attrs: { href: "javascript:void(0)" } }],
    }),
    paragraph({ type: "animeTag", attrs: { id: -1, label: "Unknown" } }),
    paragraph({ type: "text", text: "あ".repeat(18000) }),
    paragraph({ ...text, text: "@[999999999999]" }),
  ]) {
    expect(() =>
      parseDoc(JSON.stringify({ type: "doc", content: [item] })),
    ).toThrow();
  }
});
