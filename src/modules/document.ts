import { z } from "zod";
const mark = z
  .object({ type: z.enum(["bold", "italic", "strike", "code"]) })
  .strict();
export type Block = {
  type: string;
  attrs?: { level: number };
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
      ]),
      text: z.string().optional(),
      marks: z.array(mark).max(4).optional(),
      attrs: z.object({ level: z.number().int().min(2).max(3) }).optional(),
      content: z.array(node).optional(),
    })
    .superRefine((n, ctx) => {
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
  function flatten(n: Block): string {
    return (
      n.text ??
      (n.content || []).map(flatten).join(n.type === "doc" ? "\n" : "")
    );
  }
  return { doc, text: flatten(doc).trim() };
}
