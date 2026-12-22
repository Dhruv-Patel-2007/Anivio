"use client";
import { createPortal, useFormStatus } from "react-dom";
import { useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Check, Search, ArrowRight, Plus, X } from "lucide-react";
import { save, reveal } from "@/modules/actions";
import type { Show } from "@/modules/metadata";
import type { Row } from "@/lib/db";
export function ReplyButton() {
  const { pending } = useFormStatus();
  return (
    <button className="primary" type="submit" disabled={pending}>
      {pending ? "Posting…" : "Reply"}
    </button>
  );
}

export function SearchBox({ hero = false }: { hero?: boolean }) {
  const [text, set] = useState(""),
    [items, list] = useState<Show[]>([]),
    [selected, pick] = useState(-1);
  useEffect(() => {
    list([]);
    pick(-1);
    if (!text.trim()) return;
    const c = new AbortController(),
      timer = setTimeout(
        () =>
          fetch("/api/search/anime?q=" + encodeURIComponent(text), {
            signal: c.signal,
          })
            .then((r) => r.json())
            .then(list)
            .catch(() => list([])),
        300,
      );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [text]);
  return (
    <form
      className={hero ? "search big" : "search"}
      action="/search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) list([]);
      }}
      onSubmit={(e) => {
        if (items[selected]) {
          e.preventDefault();
          location.href = "/anime/" + items[selected].id;
        }
      }}
    >
      <Search />
      <input
        name="q"
        aria-label="Search"
        autoComplete="off"
        placeholder={hero ? "Search anime and posts…" : "Search anime…"}
        value={text}
        onChange={(e) => set(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") list([]);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            pick(
              Math.max(
                -1,
                Math.min(
                  items.length - 1,
                  selected + (e.key === "ArrowDown" ? 1 : -1),
                ),
              ),
            );
          }
        }}
      />
      <button aria-label="Search">
        <ArrowRight />
      </button>
      {items.length > 0 && (
        <div className="results">
          {items.map((s, i) => (
            <a
              key={s.id}
              className={i === selected ? "active" : ""}
              href={"/anime/" + s.id}
            >
              <img width="32" alt="" src={s.image} />
              {s.title}
            </a>
          ))}
        </div>
      )}
    </form>
  );
}
export function Watch({
  show,
  entry,
  compact = false,
}: {
  show: Show;
  entry?: Row;
  compact?: boolean;
}) {
  const [ready, mount] = useState(false);
  useEffect(() => mount(true), []);
  const router = useRouter();
  const modal = useRef<HTMLDialogElement>(null),
    [pending, set] = useState(false),
    [error, msg] = useState("");
  async function update(status: string, n = 0, rating: number | null = null) {
    set(true);
    msg("");
    try {
      const r = await save(show.id, status, n, rating);
      if (r === "login")
        location.href =
          "/auth/signin?back=" +
          encodeURIComponent(location.pathname + location.search);
      else if (r === "ok") {
        modal.current?.close();
        router.refresh();
      } else msg(r);
    } catch (e) {
      console.error(e);
      msg("Could not save. Please retry.");
    } finally {
      set(false);
    }
  }
  return (
    <>
      <button
        className={compact ? "save" : "primary"}
        disabled={!ready || pending}
        aria-label={(entry ? "Edit " : "Save ") + show.title}
        onClick={() => (entry ? modal.current?.showModal() : update("planned"))}
      >
        {entry ? <Check /> : compact ? <Bookmark /> : <Plus />}
        {!compact &&
          (entry
            ? entry.status + " · " + entry.episodes_watched + " ep"
            : "Add to watchlist")}
      </button>
      {!entry && error && <small role="alert">{error}</small>}
      {entry && (
        <dialog
          ref={modal}
          aria-label={"Edit watchlist entry for " + show.title}
        >
          <button
            className="close"
            aria-label="Close"
            onClick={() => modal.current?.close()}
          >
            <X />
          </button>
          <h2>{show.title}</h2>
          <button
            disabled={pending || entry.episodes_watched === show.episodes}
            onClick={() =>
              update("watching", entry.episodes_watched + 1, entry.score)
            }
          >
            +1 episode
          </button>
          <form
            className="stack"
            key={entry.updated_at + ""}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              update(
                String(f.get("status")),
                Number(f.get("episodes")),
                Number(f.get("score")) || null,
              );
            }}
          >
            <select
              name="status"
              aria-label="Status"
              defaultValue={entry.status}
            >
              {["planned", "watching", "completed", "dropped"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <label>
              Episodes watched
              <input
                name="episodes"
                type="number"
                min="0"
                max={show.episodes ?? undefined}
                defaultValue={entry.episodes_watched}
              />
            </label>
            <label>
              My rating
              <input
                name="score"
                type="number"
                min="1"
                max="10"
                defaultValue={entry.score ?? ""}
              />
            </label>
            <button disabled={pending} className="primary">
              Save changes
            </button>
            <button
              disabled={pending}
              type="button"
              onClick={() => update("remove")}
            >
              Remove from watchlist
            </button>
            <small role="alert">{error}</small>
          </form>
        </dialog>
      )}
    </>
  );
}
export function Spoiler({ id, kind }: { id: string; kind: string }) {
  const [body, set] = useState("");
  return body ? (
    <p>{body}</p>
  ) : (
    <button onClick={async () => set(await reveal(kind, id))}>
      Reveal spoiler
    </button>
  );
}
export function Tag({ show, entry }: { show: Show; entry?: Row }) {
  const ref = useRef<HTMLDialogElement>(null);
  const timer = useRef<number>(0);
  function cancel() {
    window.clearTimeout(timer.current);
  }
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
    return cancel;
  }, []);
  function dismiss() {
    cancel();
    timer.current = window.setTimeout(() => {
      const d = ref.current;
      if (d?.open && !d.matches(":modal") && !d.matches(":focus-within"))
        d.close();
    }, 250);
  }
  function preview(el: HTMLButtonElement) {
    if (!window.matchMedia("(hover: hover) and (min-width: 768px)").matches)
      return;
    cancel();
    timer.current = window.setTimeout(() => {
      const d = ref.current;
      if (!d || d.open) return;
      const rect = el.getBoundingClientRect();
      d.setAttribute("open", "");
      d.style.position = "fixed";
      d.style.margin = "0";
      d.style.left =
        Math.max(
          8,
          Math.min(rect.left, window.innerWidth - d.offsetWidth - 12),
        ) + "px";
      d.style.top =
        Math.max(
          8,
          Math.min(rect.bottom, window.innerHeight - d.offsetHeight - 12),
        ) + "px";
    }, 250);
  }
  return (
    <>
      <button
        className="tag"
        onMouseEnter={(e) => preview(e.currentTarget)}
        onMouseLeave={dismiss}
        onClick={() => {
          cancel();
          const d = ref.current;
          if (d) {
            d.close();
            d.removeAttribute("style");
            d.showModal();
          }
        }}
      >
        <img src={show.image} width="20" alt="" />
        {show.title}
      </button>
      {mounted &&
        createPortal(
          <dialog
            ref={ref}
            aria-label={show.title}
            onMouseEnter={cancel}
            onMouseLeave={dismiss}
            onKeyDown={(e) => {
              if (e.key === "Escape") ref.current?.close();
            }}
          >
            <button
              className="close"
              aria-label="Close"
              onClick={() => ref.current?.close()}
            >
              <X />
            </button>
            <img width="100" src={show.image} alt="" />
            <h2>{show.title}</h2>
            <p>
              ★ {show.score || "—"} · {show.genres.join(" · ")}
            </p>
            <p>{show.synopsis}</p>
            <Watch show={show} entry={entry} />{" "}
            <a href={"/anime/" + show.id}>View show →</a>
          </dialog>,
          document.body,
        )}
    </>
  );
}
export function Filters({ children }: { children: React.ReactNode }) {
  return (
    <form className="filters" onChange={(e) => e.currentTarget.requestSubmit()}>
      {children}
    </form>
  );
}
export function Poster({ show }: { show: Show }) {
  const [broken, set] = useState(false);
  return broken || !show.image ? (
    <div className="cover">{show.title}</div>
  ) : (
    <img className="cover" src={show.image} alt="" onError={() => set(true)} />
  );
}
