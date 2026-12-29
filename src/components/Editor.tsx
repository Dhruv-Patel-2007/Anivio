"use client";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Node, useEditor, useEditorState, EditorContent } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Document } from "./Document";
import Upload from "./Upload";
import { parseDoc, type Block } from "@/modules/document";
import { publishPost } from "@/modules/actions";

type Anime = { id: number; title: string };
type Draft = { title: string; spoiler: boolean; doc: Block };
type Props = {
  viewer: string;
  slug: string;
  community: string;
  edit: string;
  version: string;
  initial?: Block;
  initialText: string;
  initialTitle: string;
  initialSpoiler: boolean;
  shows: Anime[];
  uploads: boolean;
};

const AnimeTag = Node.create({
  name: "animeTag",
  inline: true,
  group: "inline",
  atom: true,
  addAttributes() {
    return { id: { default: null }, label: { default: "" } };
  },
  renderHTML({ node }) {
    return ["span", { class: "anime-token" }, String(node.attrs.label)];
  },
  renderText({ node }) {
    return "@[" + node.attrs.id + "]";
  },
});
function restore(key: string, base: Draft, version: string) {
  try {
    const raw = sessionStorage.getItem(key);
    if (!raw) return { draft: base, status: "" };
    const saved = JSON.parse(raw);
    // Main stored the version with the document before title and spoiler were included.
    // Unversioned drafts cannot be safely paired with the current post.
    if (saved?.version !== version) {
      sessionStorage.removeItem(key);
      return { draft: base, status: "" };
    }
    const draft = { ...base, ...saved };
    if (
      typeof draft.title !== "string" ||
      draft.title.length > 300 ||
      typeof draft.spoiler !== "boolean"
    )
      throw Error();
    const { doc } = parseDoc(JSON.stringify(draft.doc));
    return {
      draft: { title: draft.title, spoiler: draft.spoiler, doc },
      status: "Draft restored from this session.",
    };
  } catch {
    return {
      draft: base,
      status: "Couldn’t read the saved draft. Copy your work before leaving.",
    };
  }
}

function previewLabels(doc: Block, shows: Anime[], extra: Anime[]) {
  const labels = new Map(
    [...extra, ...shows].map(({ id, title }) => [id, title]),
  );
  function collect(block: Block) {
    if (block.type === "animeTag" && block.attrs?.id && block.attrs.label) {
      labels.set(block.attrs.id, block.attrs.label);
    }
    block.content?.forEach(collect);
  }
  collect(doc);
  return labels;
}

function renderPreviewText(text: string, labels: Map<number, string>) {
  return text.split(/(@\[\d+\])/).map((part, index) => {
    const id = Number(part.match(/^@\[(\d+)\]$/)?.[1]);
    const label = labels.get(id);
    return label ? (
      <span className="anime-token" key={index}>
        {label}
      </span>
    ) : (
      part
    );
  });
}

export default function Editor({
  viewer,
  slug,
  community,
  edit,
  version,
  initial,
  initialText,
  initialTitle,
  initialSpoiler,
  shows,
  uploads,
}: Props) {
  const [uploading, setUploading] = useState(false);
  const key = "draft:" + viewer + ":" + slug + ":" + (edit || "new");
  const base: Draft = {
    title: initialTitle,
    spoiler: initialSpoiler,
    doc: initial ?? {
      type: "doc",
      content: [
        {
          type: "paragraph",
          ...(initialText
            ? { content: [{ type: "text", text: initialText }] }
            : {}),
        },
      ],
    },
  };
  const [start] = useState(() => restore(key, base, version));
  const [draft, setDraft] = useState(start.draft),
    [status, setStatus] = useState(start.status);
  const [preview, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const [query, search] = useState<{
    from: number;
    to: number;
    term: string;
  } | null>(null);
  const [extra, list] = useState<Anime[]>([]),
    [active, select] = useState(0);
  const dismissedAt = useRef<number | null>(null);
  const keyboard = useRef<(e: KeyboardEvent) => boolean>(() => false);
  const current = useRef(draft);
  function save(changes: Partial<Draft>) {
    const next = { ...current.current, ...changes };
    current.current = next;
    setDraft(next);
    setError("");
    try {
      if (new TextEncoder().encode(JSON.stringify(next.doc)).length > 51200)
        throw Error();
      sessionStorage.setItem(key, JSON.stringify({ ...next, version }));
      setStatus("Draft saved in this tab");
    } catch {
      setStatus(
        "Latest changes aren’t saved. Check the 50 KB limit and browser storage.",
      );
    }
  }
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
      AnimeTag,
    ],
    immediatelyRender: false,
    content: start.draft.doc,
    editorProps: {
      attributes: {
        role: "textbox",
        "aria-label": "Post body",
        "aria-multiline": "true",
      },
      handleKeyDown: (_, event) => keyboard.current(event),
    },
    onUpdate: ({ editor }) => save({ doc: editor.getJSON() as Block }),
    onTransaction: ({ transaction }) => {
      if (!transaction.docChanged && !transaction.selectionSet) return;
      const { empty, $from } = transaction.selection;
      const before = $from.parent.textBetween(
        0,
        $from.parentOffset,
        "\n",
        "\ufffc",
      );
      const match = empty && before.match(/(?:^|\s)@([^@\[\]\n\ufffc]{0,80})$/);
      const from = match ? $from.pos - match[1].length - 1 : null;
      if (match && from === dismissedAt.current) return;
      dismissedAt.current = null;
      search(
        match && from !== null
          ? { from, to: $from.pos, term: match[1].trim() }
          : null,
      );
      select(0);
    },
  });
  const toolbar = useEditorState({
    editor,
    selector: ({ editor }) => ({
      bold: editor?.isActive("bold") ?? false,
      italic: editor?.isActive("italic") ?? false,
      heading: editor?.isActive("heading", { level: 2 }) ?? false,
      quote: editor?.isActive("blockquote") ?? false,
      list: editor?.isActive("bulletList") ?? false,
    }),
  });
  const term = query?.term;
  useEffect(() => {
    list([]);
    if (!term) return;
    const ctrl = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const result = await fetch(
          "/api/search/anime?q=" + encodeURIComponent(term),
          { signal: ctrl.signal },
        );
        if (result.ok) {
          const items = await result.json();
          if (!ctrl.signal.aborted && Array.isArray(items)) list(items);
        }
      } catch {
        /* Keep local catalogue suggestions available offline. */
      }
    }, 300);
    return () => {
      ctrl.abort();
      clearTimeout(timer);
    };
  }, [term]);
  const choices = shows
    .filter((s) => s.title.toLowerCase().includes(term?.toLowerCase() ?? ""))
    .concat(extra.filter((x) => !shows.some((y) => y.id === x.id)))
    .slice(0, 6);
  function choose(show: Anime) {
    dismissedAt.current = null;
    if (!editor || !query) return;
    editor
      .chain()
      .focus()
      .insertContentAt({ from: query.from, to: query.to }, [
        { type: "animeTag", attrs: { id: show.id, label: show.title } },
        { type: "text", text: " " },
      ])
      .run();
    search(null);
  }
  keyboard.current = (e) => {
    if (!query || preview || e.isComposing) return false;
    if (e.key === "Escape") {
      dismissedAt.current = query.from;
      search(null);
      return true;
    }
    if (!choices.length) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      select(
        (index) =>
          (index + (e.key === "ArrowDown" ? 1 : -1) + choices.length) %
          choices.length,
      );
      return true;
    }
    if (e.key === "Enter") {
      choose(choices[active] ?? choices[0]);
      return true;
    }
    return false;
  };
  function discard() {
    if (!window.confirm("Discard this draft and restore the original post?"))
      return;
    try {
      sessionStorage.removeItem(key);
    } catch {
      setStatus("Couldn’t remove this draft.");
      return;
    }
    window.location.reload();
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editor || busy || uploading) return;
    const data = new FormData(event.currentTarget);
    data.set("document", JSON.stringify(editor.getJSON()));
    data.set("expectedUser", viewer);
    data.set("slug", slug);
    data.set("edit", edit);
    setBusy(true);
    setError("");
    editor.setEditable(false, false);
    try {
      const result = await publishPost(data);
      if (result.url) {
        try {
          sessionStorage.removeItem(key);
        } catch {
          /* Publication succeeded even if storage is blocked. */
        }
        window.location.replace(result.url);
        return;
      }
      setError(result.error ?? "Couldn’t publish this post.");
    } catch {
      setError("Couldn’t confirm publication. Check the feed before retrying.");
    }
    setBusy(false);
    editor.setEditable(true, false);
  }
  const labels = preview ? previewLabels(draft.doc, shows, extra) : null;
  return (
    <form className="stack reading composer" onSubmit={submit}>
      <h1>
        {edit ? "Edit" : "New"} post · {community}
      </h1>
      <label>
        Post title
        <input
          name="title"
          placeholder="Post title"
          required
          minLength={3}
          maxLength={300}
          value={draft.title}
          disabled={busy}
          onChange={(e) => save({ title: e.target.value })}
        />
      </label>
      <div
        className="line compose-tools"
        role="group"
        aria-label="Post formatting"
      >
        {editor && !preview && (
          <>
            <button
              type="button"
              disabled={busy}
              aria-pressed={toolbar?.bold ?? false}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              Bold
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={toolbar?.italic ?? false}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              Italic
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={toolbar?.heading ?? false}
              onClick={() =>
                editor.chain().focus().toggleHeading({ level: 2 }).run()
              }
            >
              Heading
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={toolbar?.list ?? false}
              onClick={() => editor.chain().focus().toggleBulletList().run()}
            >
              List
            </button>
            <button
              type="button"
              disabled={busy}
              aria-pressed={toolbar?.quote ?? false}
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
            >
              Quote
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                const { $from } = editor.state.selection;
                editor
                  .chain()
                  .focus()
                  .insertContent(
                    $from.parentOffset &&
                      !/\s$/.test($from.nodeBefore?.text || "")
                      ? " @"
                      : "@",
                  )
                  .run();
              }}
            >
              @ Tag anime
            </button>
          </>
        )}
        <button
          type="button"
          disabled={!editor || busy}
          aria-pressed={preview}
          onClick={() => {
            search(null);
            toggle(!preview);
          }}
        >
          {preview ? "Edit" : "Preview"}
        </button>
      </div>
      {labels ? (
        <section className="panel copy" aria-label="Post preview">
          <h2>{draft.title || "Untitled post"}</h2>
          {draft.spoiler && (
            <small>Contains spoilers · Readers must reveal this text.</small>
          )}
          <Document
            block={draft.doc}
            render={(text) => renderPreviewText(text, labels)}
          />
        </section>
      ) : (
        <>
          <small>
            Type @ to tag an anime. Use ↑ and ↓ to choose, Enter to insert or
            Escape to close.
          </small>
          <EditorContent editor={editor} />
          {query && (
            <div
              className="stack suggestions"
              role="group"
              aria-label="Anime suggestions"
            >
              <small role="status">
                {choices.length
                  ? "Selected: " + choices[active]?.title
                  : "No matching anime yet"}
              </small>
              {choices.map((show, i) => (
                <button
                  type="button"
                  key={show.id}
                  aria-current={i === active}
                  onMouseEnter={() => select(i)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => choose(show)}
                >
                  {show.title}
                </button>
              ))}
            </div>
          )}
        </>
      )}
      {uploads && (
        <>
          <Upload
            pending={setUploading}
            disabled={busy}
            spoiler={draft.spoiler}
          />
          <small>
            Images are for non-spoiler posts only. Reattach them after restoring
            a draft.
          </small>
        </>
      )}
      <label>
        <input
          type="checkbox"
          name="spoiler"
          checked={draft.spoiler}
          disabled={busy}
          onChange={(e) => save({ spoiler: e.target.checked })}
        />{" "}
        Contains spoilers
      </label>
      <small role="status">
        {status || "Drafts stay in this browser tab."}
      </small>
      {error && <p role="alert">{error}</p>}
      <div className="line">
        <button className="primary" disabled={!editor || busy || uploading}>
          {busy ? "Publishing…" : "Publish"}
        </button>
        {status && (
          <button type="button" disabled={busy} onClick={discard}>
            Discard draft
          </button>
        )}
      </div>
    </form>
  );
}
