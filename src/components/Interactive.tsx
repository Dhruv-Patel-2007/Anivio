"use client";
import { createPortal, useFormStatus } from "react-dom";
import { useId, useRef, useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Check, Search, ArrowRight, Plus, X } from "lucide-react";
import { save, reveal } from "@/modules/actions";
import type { Show } from "@/modules/metadata";
import { MAX_INTEGER, positive } from "@/modules/metadata/episodes";
import type { Row } from "@/lib/db";

export function MobileMenu({ children }: { children: React.ReactNode }) {
  return (
    <details
      className="mobile"
      onKeyDown={(event) => {
        const menu = event.currentTarget;
        if (event.key !== "Escape" || !menu.open) return;
        event.preventDefault();
        menu.open = false;
        menu.querySelector("summary")?.focus();
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget))
          event.currentTarget.open = false;
      }}
    >
      {children}
    </details>
  );
}

export function ReplyButton() {
  const { pending } = useFormStatus();
  return (
    <button className="primary" type="submit" disabled={pending}>
      {pending ? "Posting…" : "Reply"}
    </button>
  );
}

export function SearchBox({ hero = false }: { hero?: boolean }) {
  const listId = useId();
  const [open, setOpen] = useState(false);
  const [text, set] = useState(""),
    [items, list] = useState<Show[]>([]),
    [selected, pick] = useState(-1);
  useEffect(() => {
    list([]);
    pick(-1);
    if (!open || !text.trim()) return;
    const c = new AbortController(),
      timer = setTimeout(
        () =>
          fetch("/api/search/anime?q=" + encodeURIComponent(text), {
            signal: c.signal,
          })
            .then((r) => (r.ok ? r.json() : []))
            .then((results) => {
              if (!c.signal.aborted)
                list(Array.isArray(results) ? results : []);
            })
            .catch(() => {
              if (!c.signal.aborted) list([]);
            }),
        300,
      );
    return () => {
      clearTimeout(timer);
      c.abort();
    };
  }, [text, open]);
  useEffect(() => {
    if (selected >= 0)
      document
        .getElementById(listId + "-" + selected)
        ?.scrollIntoView({ block: "nearest" });
  }, [selected, listId]);
  const expanded = open && items.length > 0;
  return (
    <form
      className={hero ? "search big" : "search"}
      action="/search"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onSubmit={(e) => {
        if (expanded && items[selected]) {
          e.preventDefault();
          location.href = "/anime/" + items[selected].id;
        }
      }}
    >
      <Search />
      <input
        name="q"
        aria-label="Search"
        role="combobox"
        aria-expanded={expanded}
        aria-autocomplete="list"
        aria-controls={expanded ? listId : undefined}
        aria-activedescendant={
          expanded && selected >= 0 ? listId + "-" + selected : undefined
        }
        autoComplete="off"
        placeholder={hero ? "Search anime and posts…" : "Search anime…"}
        value={text}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          setOpen(true);
          set(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") setOpen(false);
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            setOpen(true);
            if (items.length)
              pick(
                e.key === "ArrowDown"
                  ? (selected + 1) % items.length
                  : selected <= 0
                    ? items.length - 1
                    : selected - 1,
              );
          }
        }}
      />
      <button aria-label="Search">
        <ArrowRight />
      </button>
      {expanded && (
        <div
          className="results"
          id={listId}
          role="listbox"
          aria-label="Anime suggestions"
        >
          {items.map((s, i) => (
            <a
              key={s.id}
              id={listId + "-" + i}
              role="option"
              aria-selected={selected === i}
              tabIndex={-1}
              onMouseDown={(e) => e.preventDefault()}
              className={i === selected ? "active" : ""}
              href={"/anime/" + s.id}
            >
              <Poster width={32} show={s} />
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
  show: Pick<Show, "id" | "title" | "episodes">;
  entry?: Row;
  compact?: boolean;
}) {
  const [ready, mount] = useState(false);
  useEffect(() => mount(true), []);
  const router = useRouter();
  const total = positive(show.episodes) ? show.episodes : null;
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
    } catch {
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
            ? entry.status +
              " · " +
              entry.episodes_watched +
              "/" +
              (total ?? "?") +
              " ep"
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
            disabled={
              pending || entry.episodes_watched >= (total ?? MAX_INTEGER)
            }
            onClick={() =>
              update("watching", entry.episodes_watched + 1, entry.score)
            }
          >
            +1 episode
          </button>
          <form
            className="stack"
            key={[entry.status, entry.episodes_watched, entry.score ?? ""].join(
              ":",
            )}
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
              Episodes watched {total ? "of " + total : "(total unknown)"}
              <input
                name="episodes"
                type="number"
                min="0"
                max={total ?? MAX_INTEGER}
                required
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
  const [body, set] = useState<string | null>(null);
  const [pending, busy] = useState(true);
  const [error, fail] = useState(false);
  useEffect(() => busy(false), []);
  async function toggle() {
    if (body !== null) {
      set(null);
      return;
    }
    busy(true);
    fail(false);
    try {
      const text = await reveal(kind, id);
      if (text === null) fail(true);
      else set(text);
    } catch {
      fail(true);
    } finally {
      busy(false);
    }
  }
  return (
    <>
      <button
        type="button"
        aria-expanded={body !== null}
        disabled={pending}
        onClick={toggle}
      >
        {body === null ? "Reveal spoiler" : "Hide spoiler"}
      </button>
      {error && (
        <p role="status">Spoiler unavailable. Try again or refresh the page.</p>
      )}
      {body !== null && <p className="copy">{body}</p>}
    </>
  );
}
export function Tag({
  show,
  entry,
}: {
  show: Pick<
    Show,
    "id" | "title" | "image" | "score" | "episodes" | "genres" | "synopsis"
  >;
  entry?: Row;
}) {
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
        disabled={!mounted}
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
        <Poster show={show} width={20} />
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
            <Poster show={show} width={100} />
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
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return (
    <form className="filters" onChange={(e) => e.currentTarget.requestSubmit()}>
      <fieldset disabled={!ready} aria-label="Anime filters">
        {children}
      </fieldset>
    </form>
  );
}
export function Poster({
  show,
  width,
  priority = false,
}: {
  show: Pick<Show, "image" | "title">;
  width?: number;
  priority?: boolean;
}) {
  const [broken, set] = useState("");
  const image = useRef<HTMLImageElement>(null);
  useEffect(() => {
    // The browser can finish a failed request before hydration attaches onError.
    if (image.current?.complete && image.current.naturalWidth === 0) {
      set(show.image);
    }
  }, [show.image]);
  const size = width ? { width, height: Math.round(width * 1.5) } : undefined;
  // Paint the first posters' fallback with the server HTML. A failed image
  // should not have to wait for React hydration to show the title.
  if (priority && !width) {
    const missing = !show.image || broken === show.image;
    return (
      <span
        className={"cover priority-art" + (missing ? " missing-art" : "")}
        role={missing ? "img" : undefined}
        aria-label={
          missing ? "Artwork unavailable for " + show.title : undefined
        }
      >
        <span aria-hidden="true">{show.title}</span>
        {!missing && (
          <img
            ref={image}
            fetchPriority="high"
            loading="eager"
            width={300}
            height={450}
            src={show.image}
            alt=""
            onError={() => set(show.image)}
          />
        )}
      </span>
    );
  }
  return broken === show.image || !show.image ? (
    <span
      className="cover missing-art"
      style={size}
      role={width ? undefined : "img"}
      aria-hidden={width ? true : undefined}
      aria-label={width ? undefined : "Artwork unavailable for " + show.title}
    >
      {width ? show.title.slice(0, 1) : show.title}
    </span>
  ) : (
    <img
      ref={image}
      className="cover"
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : "auto"}
      decoding="async"
      width={width ?? 300}
      height={Math.round((width ?? 300) * 1.5)}
      style={size}
      src={show.image}
      alt=""
      onError={() => set(show.image)}
    />
  );
}
