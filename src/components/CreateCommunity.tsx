"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { createCommunity } from "@/modules/actions";
import type { CommunityDraft } from "@/modules/community";

export function CreateCommunity() {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [state, submit, pending] = useActionState(createCommunity, null);
  const form = useRef<HTMLFormElement>(null);
  const issue = state?.issue;
  useEffect(() => {
    if (issue)
      form.current
        ?.querySelector<HTMLElement>(
          issue.field ? '[aria-invalid="true"]' : '[role="alert"]',
        )
        ?.focus();
  }, [issue]);
  function field(name: keyof CommunityDraft) {
    const invalid = issue?.field === name;
    return {
      name,
      defaultValue: state?.draft[name],
      required: true,
      readOnly: pending,
      "aria-invalid": invalid,
      "aria-describedby": invalid ? "creation-error" : undefined,
    };
  }
  return (
    <form ref={form} action={submit} className="reading stack">
      <h1>Create community</h1>
      <p>You can create up to two communities in any seven days.</p>
      <label>
        Slug (3–24 lowercase letters, digits or hyphens)
        <input
          {...field("slug")}
          placeholder="season-club"
          pattern="[a-z0-9\-]{3,24}"
          autoCapitalize="none"
          spellCheck={false}
        />
      </label>
      <label>
        Community name
        <input {...field("title")} placeholder="Season Club" maxLength={50} />
      </label>
      <label>
        Description
        <textarea {...field("body")} placeholder="What will members discuss?" />
      </label>
      {issue && (
        <p role="alert" id="creation-error" tabIndex={-1}>
          {issue.message}
        </p>
      )}
      <button className="primary" disabled={!ready || pending}>
        {pending ? "Creating…" : "Create"}
      </button>
    </form>
  );
}
