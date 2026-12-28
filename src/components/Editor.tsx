"use client";
import { Document } from "./Document";
import type { Block } from "@/modules/document";
import { useEditor, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { useEffect, useState, useReducer, useRef, useMemo } from "react";
import type { Show } from "@/modules/metadata";

type Mention = { query: string; from: number; to: number };

function currentMention(editor: {
  state: {
    selection: {
      $from: {
        pos: number;
        parentOffset: number;
        parent: { textBetween: (a: number, b: number, c: string) => string };
      };
    };
  };
}): Mention | null {
  const { $from } = editor.state.selection;
  const before = $from.parent.textBetween(0, $from.parentOffset, "\n");
  const match = before.match(/@([^@\[\n]*)$/);
  if (!match) return null;
  return {
    query: match[1],
    from: $from.pos - match[0].length,
    to: $from.pos,
  };
}

export default function Editor({
  slug,
  version = "",
  initial,
  shows,
}: {
  slug: string;
  version?: string;
  initial: Block | undefined;
  shows: Show[];
}) {
  const key = "draft:" + slug;
  const [preview, toggle] = useState(false);
  const [restored, setRestored] = useState(false);
  const [mention, setMention] = useState<Mention | null>(null);
  const [active, setActive] = useState(0);
  const [dismissedAt, setDismissedAt] = useState<number | null>(null);
  const [, refresh] = useReducer((n) => n + 1, 0);
  const [extra, list] = useState<Show[]>([]);
  const suggestionRef = useRef<Show[]>([]);
  const activeRef = useRef(0);
  const mentionRef = useRef<Mention | null>(null);
  const dismissedRef = useRef<number | null>(null);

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
      let loaded = false;
      try {
        const saved = sessionStorage.getItem(key);
        if (saved) {
          const parsed = JSON.parse(saved);
          const doc = parsed?.doc?.type === "doc" ? parsed.doc : parsed;
          const matchesVersion =
            parsed?.doc?.type === "doc" ? parsed.version === version : !version;
          if (doc?.type === "doc" && matchesVersion) {
            editor.commands.setContent(doc);
            loaded = true;
            setRestored(true);
          } else {
            sessionStorage.removeItem(key);
          }
        }
      } catch {
        try {
          sessionStorage.removeItem(key);
        } catch {}
      }
      if (!loaded && initial?.type) {
        editor.commands.setContent(initial);
      }
      setMention(currentMention(editor));
    },
    onTransaction: () => {
      refresh();
    },
    onUpdate: ({ editor }) => {
      const next = currentMention(editor);
      setMention(next);
      setActive(0);
      if (!next || next.from !== dismissedRef.current) setDismissedAt(null);
      try {
        sessionStorage.setItem(
          key,
          JSON.stringify({ version, doc: editor.getJSON() }),
        );
      } catch {}
    },
    onSelectionUpdate: ({ editor }) => {
      const next = currentMention(editor);
      setMention(next);
      setActive(0);
      if (!next || next.from !== dismissedRef.current) setDismissedAt(null);
    },
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": "Post body",
      },
      handleKeyDown: (_view, event) => {
        const items = suggestionRef.current;
        const m = mentionRef.current;
        if (!m || !items.length || m.from === dismissedRef.current)
          return false;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setActive((i) => (i + 1) % items.length);
          return true;
        }
        if (event.key === "ArrowUp") {
          event.preventDefault();
          setActive((i) => (i - 1 + items.length) % items.length);
          return true;
        }
        if (event.key === "Enter") {
          event.preventDefault();
          const chosen = items[activeRef.current] ?? items[0];
          if (chosen && insertRef.current) insertRef.current(chosen);
          return true;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          setDismissedAt(m.from);
          return true;
        }
        return false;
      },
    },
  });

  const term = mention?.query.trim() || "";
  useEffect(() => {
    list([]);
    if (!term) return;
    const ctrl = new AbortController();
    const timer = setTimeout(
      () =>
        fetch("/api/search/anime?q=" + encodeURIComponent(term), {
          signal: ctrl.signal,
        })
          .then((r) => (r.ok ? r.json() : []))
          .then((data) => list(Array.isArray(data) ? data : []))
          .catch(() => {}),
      300,
    );
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [term]);

  const pool = useMemo(
    () => shows.concat(extra.filter((x) => !shows.some((y) => y.id === x.id))),
    [shows, extra],
  );
  const suggestions = useMemo(() => {
    if (!mention || preview || mention.from === dismissedAt) return [];
    const q = mention.query.toLowerCase();
    return pool.filter((s) => s.title.toLowerCase().includes(q)).slice(0, 6);
  }, [mention, preview, dismissedAt, pool]);

  const insertTag = (s: Show) => {
    if (!editor || !mention) return;
    editor
      .chain()
      .focus()
      .insertContentAt(
        { from: mention.from, to: mention.to },
        "@[" + s.id + "] ",
      )
      .run();
    setDismissedAt(null);
    setActive(0);
  };
  const insertRef = useRef<((s: Show) => void) | null>(null);
  insertRef.current = insertTag;
  suggestionRef.current = suggestions;
  activeRef.current = active;
  mentionRef.current = mention;
  dismissedRef.current = dismissedAt;

  const discardDraft = () => {
    try {
      sessionStorage.removeItem(key);
    } catch {}
    setRestored(false);
    setMention(null);
    setDismissedAt(null);
    if (!editor) return;
    if (initial?.type) editor.commands.setContent(initial);
    else editor.commands.clearContent(true);
    editor.commands.focus();
  };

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
          disabled={!editor}
          aria-pressed={editor?.isActive("bold") ?? false}
          onClick={() => editor?.chain().focus().toggleBold().run()}
        >
          Bold
        </button>
        <button
          type="button"
          disabled={!editor}
          aria-pressed={editor?.isActive("italic") ?? false}
          onClick={() => editor?.chain().focus().toggleItalic().run()}
        >
          Italic
        </button>
        <button
          type="button"
          disabled={!editor}
          aria-pressed={editor?.isActive("bulletList") ?? false}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          List
        </button>
        <button
          type="button"
          disabled={!editor}
          onClick={() => editor?.chain().focus().insertContent("@").run()}
        >
          @ Tag anime
        </button>
        <button
          type="button"
          disabled={!editor}
          aria-pressed={preview}
          onClick={() => toggle(!preview)}
        >
          {preview ? "Edit" : "Preview"}
        </button>
        {restored && (
          <button type="button" onClick={discardDraft}>
            Discard draft
          </button>
        )}
      </div>
      {restored && (
        <p role="status">
          <small>Draft restored from this session.</small>
        </p>
      )}
      {preview && editor ? (
        <div className="tiptap">
          <Document
            block={editor.getJSON() as Block}
            render={(text) =>
              text.split(/(@\[\d+\])/).map((t, i) => {
                const matchId = t.match(/^@\[(\d+)\]$/);
                const found = matchId
                  ? pool.find((x) => x.id === Number(matchId[1]))
                  : undefined;
                return found ? <strong key={i}>@{found.title}</strong> : t;
              })
            }
          />
        </div>
      ) : (
        <EditorContent editor={editor} />
      )}
      {suggestions.length > 0 && (
        <div className="line" aria-label="Anime suggestions">
          {suggestions.map((s, i) => (
            <button
              key={s.id}
              type="button"
              className={i === active ? "active-suggestion" : ""}
              aria-current={i === active ? "true" : undefined}
              onMouseEnter={() => setActive(i)}
              onClick={() => insertTag(s)}
            >
              {s.title}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
