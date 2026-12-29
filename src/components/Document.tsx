import type { Block } from "@/modules/document";
import type { ReactNode } from "react";
export function Document({
  block,
  render,
}: {
  block: Block;
  render?: (text: string) => ReactNode;
}) {
  if (block.type === "animeTag") {
    const token = "@[" + block.attrs?.id + "]";
    return render ? (
      <>{render(token)}</>
    ) : (
      <span className="anime-token">{block.attrs?.label}</span>
    );
  }
  const children = block.content?.map((b, i) => (
    <Document block={b} key={i} render={render} />
  ));
  if (block.type === "text") {
    let value: ReactNode = render ? render(block.text || "") : block.text;
    for (const m of block.marks || [])
      value =
        m.type === "italic" ? (
          <em>{value}</em>
        ) : m.type === "strike" ? (
          <s>{value}</s>
        ) : m.type === "code" ? (
          <code>{value}</code>
        ) : (
          <strong>{value}</strong>
        );
    return <>{value}</>;
  }
  const Element = (
    {
      paragraph: "p",
      heading: block.attrs?.level === 3 ? "h3" : "h2",
      bulletList: "ul",
      orderedList: "ol",
      listItem: "li",
      blockquote: "blockquote",
      codeBlock: "pre",
    } as const
  )[block.type as "paragraph"];
  if (block.type === "hardBreak") return <br />;
  return Element ? <Element>{children}</Element> : <>{children}</>;
}
