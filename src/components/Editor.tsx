"use client";
import { Document } from "./Document";
import type { Block } from "@/modules/document";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState, useReducer } from "react";
import type { Show } from "@/modules/metadata";
export default function Editor({
  slug,
  initial,
  shows,
}: {
  slug: string;
  initial: Block | undefined;
  shows: Show[];
}) {
  const key = "draft:" + slug;
  const [body, set] = useState(""),
    [preview, toggle] = useState(false);
  const [, refresh] = useReducer((n) => n + 1, 0);
  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        heading: { levels: [2, 3] },
        link: false,
        underline: false,
        orderedList: false,
        codeBlock: false,
        horizontalRule: false,
      }),
    ],
    immediatelyRender: false,
    onCreate: ({ editor }) => {
      const saved = sessionStorage.getItem(key);
      if (initial?.type) editor.commands.setContent(initial);
      else if (saved) editor.commands.setContent(JSON.parse(saved));
      set(editor.getText());
    },
    onUpdate: ({ editor }) => {
      refresh();
      const text = editor.getText();
      set(text);
      sessionStorage.setItem(key, JSON.stringify(editor.getJSON()));
    },
  });
  const match = body.match(/@([^@\[\n]*)$/);
  const term = match?.[1]?.trim();
  const [extra, list] = useState<Show[]>([]);
  useEffect(() => {
    list([]);
    if (!term) return;
    const ctrl = new AbortController();
    const timer = setTimeout(
      () =>
        fetch("/api/search/anime?q=" + encodeURIComponent(term), {
          signal: ctrl.signal,
        })
          .then((r) => r.json())
          .then(list)
          .catch(() => {}),
      300,
    );
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [term]);
  return (
    <>
      <input
        type="hidden"
        name="document"
        value={JSON.stringify(editor?.getJSON() || {})}
      />
      <div className="line">
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          Bold
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          Italic
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          List
        </button>
        <button
          type="button"
          onClick={() => editor?.chain().focus().insertContent("@").run()}
        >
          @ Tag anime
        </button>
        <button type="button" onClick={() => toggle(!preview)}>
          {preview ? "Edit" : "Preview"}
        </button>
      </div>
      {preview ? (
        <Document block={editor!.getJSON() as Block} />
      ) : (
        <EditorContent editor={editor} />
      )}
      {match &&
        !preview &&
        shows
          .concat(extra.filter((x) => !shows.some((y) => y.id === x.id)))
          .filter((s) => s.title.toLowerCase().includes(match[1].toLowerCase()))
          .slice(0, 6)
          .map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                if (editor) {
                  const end = editor.state.doc.content.size - 1;
                  editor
                    .chain()
                    .focus()
                    .insertContentAt(
                      { from: end - match[0].length, to: end },
                      "@[" + s.id + "] ",
                    )
                    .run();
                }
              }}
            >
              {s.title}
            </button>
          ))}
    </>
  );
}
