"use client";
import {
  useActionState,
  useEffect,
  useOptimistic,
  useState,
  useTransition,
} from "react";
import { changeMembership, changeRole } from "@/modules/actions";
import type { MembershipRole } from "@/modules/membership";

type Props = {
  community: string;
  viewer: string | null;
  role: MembershipRole | null;
  count: number;
  name: string;
  back: string;
};
export function Membership({
  community,
  viewer,
  role,
  count,
  name,
  back,
}: Props) {
  const [joined, showJoined] = useOptimistic(!!role);
  // The streamed directory can paint before this button has a click handler.
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [pending, start] = useTransition();
  const [error, setError] = useState(false);
  const total = count + Number(joined) - Number(!!role);
  const label = joined ? "Leave" : "Join";
  return (
    <div>
      <div className="line">
        <span aria-live="polite">
          {total} {total === 1 ? "member" : "members"}
        </span>
        {!viewer ? (
          <a
            className="primary"
            href={"/auth/signin?back=" + encodeURIComponent(back)}
          >
            Sign in to join
          </a>
        ) : role === "owner" || role === "moderator" ? (
          <strong>{role === "owner" ? "Owner" : "Moderator"}</strong>
        ) : (
          <button
            type="button"
            aria-label={label + " " + name}
            disabled={!ready || pending}
            onClick={() => {
              setError(false);
              start(async () => {
                showJoined(!joined);
                try {
                  if (!(await changeMembership(viewer, community, !joined)))
                    setError(true);
                } catch {
                  setError(true);
                }
              });
            }}
          >
            {pending ? (joined ? "Joining…" : "Leaving…") : label}
          </button>
        )}
      </div>
      {error && (
        <p role="alert">Couldn’t update membership. Refresh and try again.</p>
      )}
    </div>
  );
}

export function ModeratorForm({
  viewer,
  community,
}: {
  viewer: string;
  community: string;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  const [message, submit, pending] = useActionState(
    changeRole.bind(null, viewer, community),
    "",
  );
  return (
    <details>
      <summary>Manage moderators</summary>
      <form className="stack" action={submit}>
        <label>
          Member username
          <input
            name="username"
            required
            maxLength={24}
            autoCapitalize="none"
          />
        </label>
        <label>
          Community role
          <select name="role" required defaultValue="">
            <option value="" disabled>
              Choose role
            </option>
            <option value="moderator">Moderator</option>
            <option value="member">Member</option>
          </select>
        </label>
        <button disabled={!ready || pending}>
          {pending ? "Saving…" : "Save role"}
        </button>
        <span role="status">{message}</span>
      </form>
    </details>
  );
}
