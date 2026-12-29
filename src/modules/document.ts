import { z } from "zod";
const mark = z
  .object({ type: z.enum(["bold", "italic", "strike", "code"]) })
  .strict();
export type Block = {
  type: string;
  attrs?: { level?: number; id?: number; label?: string };
  marks?: z.infer<typeof mark>[];
  text?: string;
  content?: Block[];
};
const node: z.ZodType<Block> = z.lazy(() =>
  z
    .object({
      type: z.enum([
        "doc",
        "paragraph",
        "heading",
        "text",
        "hardBreak",
        "blockquote",
        "bulletList",
        "orderedList",
        "listItem",
        "codeBlock",
        "animeTag",
      ]),
      text: z.string().optional(),
      marks: z.array(mark).max(4).optional(),
      attrs: z
        .union([
          z.object({ level: z.union([z.literal(2), z.literal(3)]) }).strict(),
          z
            .object({
              id: z.number().int().positive().max(2147483647),
              label: z.string().min(1).max(500),
            })
            .strict(),
        ])
        .optional(),
      content: z.array(node).optional(),
    })
    .strict()
    .superRefine((n, ctx) => {
      const children = n.content ?? [];
      const allowed: Record<string, string[]> = {
        doc: [
          "paragraph",
          "heading",
          "blockquote",
          "bulletList",
          "orderedList",
          "codeBlock",
        ],
        paragraph: ["text", "animeTag", "hardBreak"],
        heading: ["text", "animeTag", "hardBreak"],
        bulletList: ["listItem"],
        orderedList: ["listItem"],
        codeBlock: ["text"],
      };
      const types =
        allowed[n.type] ??
        (n.type === "blockquote" || n.type === "listItem" ? allowed.doc : []);
      if (
        children.some((c) => !types.includes(c.type)) ||
        ([
          "doc",
          "blockquote",
          "bulletList",
          "orderedList",
          "listItem",
        ].includes(n.type) &&
          !children.length) ||
        (n.type === "listItem" && children[0]?.type !== "paragraph") ||
        (n.type === "animeTag"
          ? !n.attrs || !("id" in n.attrs)
          : n.type === "heading"
            ? !n.attrs || !("level" in n.attrs)
            : !!n.attrs) ||
        (n.type !== "text" &&
          n.type !== "hardBreak" &&
          n.type !== "animeTag" &&
          n.marks) ||
        (["animeTag", "hardBreak"].includes(n.type) && n.content)
      )
        ctx.addIssue({ code: "custom", message: "Invalid document structure" });
      if (
        (n.type === "text" && (!n.text || n.content)) ||
        (n.type !== "text" && n.text !== undefined)
      )
        ctx.addIssue({ code: "custom", message: "Invalid text node" });
    }),
);
export function parseDoc(raw: string) {
  if (
    !raw ||
    raw.length > 51200 ||
    new TextEncoder().encode(raw).length > 51200
  )
    throw Error("Invalid length");
  const json = JSON.parse(raw);
  const visit = (n: Block, depth: number) => {
    if (depth > 16) throw Error("Invalid document depth");
    n.content?.forEach((c) => visit(c, depth + 1));
  };
  visit(json, 0);
  const doc = node.parse(json);
  if (doc.type !== "doc") throw Error("Expected document");
  const ids = new Set<number>();
  function flatten(n: Block): string {
    if (n.type === "hardBreak") return "\n";
    if (n.type === "animeTag") {
      ids.add(n.attrs!.id!);
      return "@[" + n.attrs!.id + "]";
    }
    if (n.text)
      for (const match of n.text.matchAll(/@\[(\d+)\]/g)) {
        const id = Number(match[1]);
        if (id < 1 || id > 2147483647 || String(id) !== match[1])
          throw Error("Invalid tag");
        ids.add(id);
      }
    return (
      n.text ??
      (n.content || [])
        .map(flatten)
        .join(
          ["paragraph", "heading", "codeBlock"].includes(n.type) ? "" : "\n",
        )
    );
  }
  return { doc, text: flatten(doc).trim(), ids: [...ids] };
}
