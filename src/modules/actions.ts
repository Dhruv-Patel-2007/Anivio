"use server";
import { allow } from "@/lib/limits";
import { prepare } from "./media";
import { parseDoc } from "./document";
import {
  insertCommunity,
  type CreationIssue,
  type CommunityDraft,
} from "./community";
import { viewer, signIn, signOut } from "@/auth";
import { atomic, q, demo, Row } from "@/lib/db";
import { positive, pageOf, validProgress } from "./metadata/episodes";
import { catalog, episodePage, redis } from "./metadata";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { canModerate, setCommunityRole, setMembership } from "./membership";
import { canEditPost } from "./controls";

export async function changeMembership(
  expectedUser: string,
  community: string,
  join: boolean,
) {
  const user = await viewer();
  if (!user?.username || user.id !== expectedUser) return false;
  let ok = false;
  await atomic(async (run) => {
    ok = await setMembership(run, user.id, community, join);
  });
  revalidatePath("/", "layout");
  return ok;
}

export async function changeRole(
  expectedUser: string,
  community: string,
  _state: string,
  form: FormData,
) {
  const user = await viewer();
  if (!user?.username || user.id !== expectedUser)
    return "Sign in again and retry.";
  const name = String(form.get("username") ?? "").trim();
  const role = String(form.get("role") ?? "");
  if (!name) return "Enter a member’s username.";
  let ok = false;
  try {
    await atomic(async (run) => {
      ok = await setCommunityRole(run, user.id, community, name, role);
    });
  } catch {
    return "Couldn’t update this role. Try again.";
  }
  if (!ok)
    return "No change. Check the username, current role and your permissions.";
  revalidatePath("/", "layout");
  return role === "moderator"
    ? "Moderator appointed."
    : "Moderator returned to member.";
}
export async function reveal(kind: string, id: string) {
  const [r] = await q(
    kind === "post"
      ? "select content_text as body from visible_posts where id=$1"
      : "select content as body from visible_comments where id=$1",
    id,
  );
  return r?.body || "Unavailable";
}
async function notifyMentions(
  run: import("@/lib/db").Query,
  body: string,
  id: string,
  uid: string,
  exclude = uid,
) {
  const names = [
    ...new Set(
      Array.from(
        body.matchAll(/(?:^|\s)@([A-Za-z0-9_-]{3,24})(?![a-zA-Z0-9_-])/g),
        (m) => m[1].toLowerCase(),
      ),
    ),
  ].slice(0, 5);
  if (names.length)
    await run(
      "insert into notifications(recipient,post_id,message) select id,$1,'You were mentioned in a discussion' from users where lower(username::text) in (select jsonb_array_elements_text($2::jsonb)) and id<>$3 and id<>$4 and not is_deleted and exists(select from visible_posts where id=$1)",
      id,
      JSON.stringify(names),
      uid,
      exclude,
    );
}
type CreationState = { draft: CommunityDraft; issue: CreationIssue } | null;
export async function createCommunity(
  _previous: CreationState,
  form: FormData,
): Promise<CreationState> {
  const user = await viewer();
  if (!user?.username) redirect("/auth/signin?back=/c/create");
  const read = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value.trim() : "";
  };
  const draft = {
    slug: read("slug"),
    title: read("title"),
    body: read("body"),
  };
  let issue: CreationIssue | undefined;
  try {
    await atomic(async (run) => {
      issue = await insertCommunity(run, user.id, draft);
    });
  } catch {
    return {
      draft,
      issue: { message: "Couldn’t create this community. Please retry." },
    };
  }
  if (issue) return { draft, issue };
  revalidatePath("/communities");
  redirect("/c/" + draft.slug);
}

export async function act(f: FormData) {
  const v = (k: string) => String(f.get(k) || "").trim();
  const op = v("op"),
    id = v("id"),
    title = v("title"),
    body = ["post", "edit"].includes(op)
      ? parseDoc(v("document")).text
      : v("body"),
    slug = v("slug"),
    spoiler = f.has("spoiler");
  const back = /^\/(?![\/\\])[^\\\s]*$/.test(v("back")) ? v("back") : "/";
  const user = await viewer();
  const prefCookieOpts = {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
  };
  const clearPrefs = async () => {
    const jar = await cookies();
    const expired = { ...prefCookieOpts, maxAge: 0 };
    jar.set("pref_sort", "", expired);
    jar.set("pref_view", "", expired);
  };
  let to = "",
    deletedAccount = false;
  try {
    if (op === "login") {
      if (!demo)
        return await signIn(z.enum(["google", "discord"]).parse(id), {
          redirectTo: "/auth/onboarding?back=" + encodeURIComponent(back),
        });
      const [local] = await q(
        "insert into users(created_at) values(now()-interval '4 days') returning id",
      );
      const token = crypto.randomUUID();
      await q(
        `insert into sessions("userId","sessionToken",expires) values($1,$2,now()+interval '1 day')`,
        local.id,
        token,
      );
      (await cookies()).set("local", token, {
        httpOnly: true,
        sameSite: "lax",
      });
      redirect("/auth/onboarding?back=" + encodeURIComponent(back));
    }
    if (!user) redirect("/auth/signin?back=" + encodeURIComponent(back));
    const uid = user.id;
    if (op === "logout") {
      await clearPrefs();
      if (!demo) await signOut({ redirectTo: "/" });
      await q('delete from sessions where "userId"=$1', uid);
      (await cookies()).delete("local");
      redirect("/");
    }
    if (!user.username) {
      if (op !== "onboard") redirect("/auth/onboarding");
      if (
        !/^[a-z0-9_-]{3,24}$/i.test(title) ||
        /^(admin|mod|anivio)$/i.test(title)
      )
        throw Error();
      await q(
        "update users set username=$1 where id=$2 and username is null",
        title,
        uid,
      );
      redirect(back);
    }
    if (op === "preferences") {
      const sort = z.enum(["Hot", "New", "Best"]).parse(v("sort") || "Hot");
      const view = z.enum(["list", "grid"]).parse(v("view") || "list");
      const jar = await cookies();
      const opts = { ...prefCookieOpts, maxAge: 60 * 60 * 24 * 365 };
      jar.set("pref_sort", sort, opts);
      jar.set("pref_view", view, opts);
      revalidatePath("/", "layout");
      redirect("/me/settings?saved=1");
    }
    const age = (Date.now() - Number(new Date(user.created_at))) / 86400000;
    const limit: Record<string, number> = {
      post: 5,
      comment: 30,
      vote: 120,
      report: 30,
    };
    if (
      Object.hasOwn(limit, op) &&
      !(await allow(
        uid + ":" + op,
        limit[op] * (age < 1 ? 0.25 : 1),
        op === "vote" ? 60 : 3600,
      ))
    )
      throw Error();
    if (
      age < 1 &&
      ["post", "edit", "comment"].includes(op) &&
      /https?:\/\//i.test(title + " " + body)
    )
      throw Error();
    let episodeTitle: string | undefined;
    if (op === "episode") {
      const n = Number(v("n"));
      if (!positive(n) || !positive(Number(id))) throw Error();
      const anime = (await catalog("show/" + Number(id))).items[0];
      if (!anime || anime.id !== Number(id)) throw Error();
      if (
        positive(anime.episodes)
          ? n > anime.episodes
          : !(await episodePage(anime, pageOf(n))).rows.some(
              (r) => r.episode_number === n,
            )
      )
        throw Error();
      episodeTitle = anime.title;
    }
    if (
      op === "post" &&
      (!body ||
        Buffer.byteLength(body) > 50000 ||
        title.length < 3 ||
        title.length > 300)
    )
      throw Error();
    if (op === "post" && f.has("upload")) {
      if (
        !(await q(
          "select 1 from community_members m join communities c on c.id=m.community_id where c.slug=$1 and m.user_id=$2",
          slug,
          uid,
        ).then((r) => r.length))
      )
        throw Error();
      if (spoiler) throw Error();
    }
    const attach = op === "post" ? await prepare(uid, f) : null;
    await atomic(async (run) => {
      const one = async (sql: string, ...a: any[]) => (await run(sql, ...a))[0];
      const can = async (cid: string) =>
        user.role === "admin" || canModerate(run, uid, cid);
      if (op === "delete") {
        if (title !== "DELETE MY ACCOUNT") throw Error();
        await run("select id from users where id=$1 for update", uid);
        for (const t of ["sessions", "accounts"])
          await run("delete from " + t + ' where "userId"=$1', uid);
        await run(
          "with gone as (delete from uploads where owner_id=$1 returning storage_key) insert into jobs(kind,payload) select 'cleanup',jsonb_build_object('key',storage_key) from gone",
          uid,
        );
        await run(
          "select id from communities where id in (select community_id from community_members where user_id=$1) order by id for update",
          uid,
        );
        const removed = await run(
          "delete from community_members where user_id=$1 returning community_id",
          uid,
        );
        if (removed.length)
          await run(
            "update communities c set member_count=(select count(*) from community_members where community_id=c.id) where c.id in (select jsonb_array_elements_text($1::jsonb)::uuid)",
            JSON.stringify(removed.map((r) => r.community_id)),
          );
        await run("delete from watchlists where user_id=$1", uid);
        await run("delete from notifications where recipient=$1", uid);
        await run(
          "with gone as (delete from post_media where post_id in (select id from posts where author_id=$1) returning storage_key) insert into jobs(kind,payload) select 'cleanup',jsonb_build_object('key',storage_key) from gone",
          uid,
        );
        await run(
          "update posts set title='[deleted]',content='{}',content_text='',status='removed' where author_id=$1",
          uid,
        );
        await run(
          "update comments set content='[deleted]',is_deleted=true where author_id=$1",
          uid,
        );
        await run(
          "update users set username=null,email=null,image=null,name=null,is_deleted=true where id=$1",
          uid,
        );
        deletedAccount = true;
        to = "/";
      }
      if (op === "read")
        await run("update notifications set seen=true where recipient=$1", uid);
      if (op === "post" || op === "edit") {
        if (
          !body ||
          Buffer.byteLength(body) > 50000 ||
          title.length < 3 ||
          title.length > 300
        )
          throw Error();
        const c = await one("select * from communities where slug=$1", slug);
        if (
          !c ||
          (!(await one(
            "select 1 from community_members where community_id=$1 and user_id=$2 for share",
            c.id,
            uid,
          )) &&
            !(op === "edit" && user.role === "admin"))
        )
          throw Error();
        let pid = id;
        if (op === "post") {
          pid = (
            await one(
              "insert into posts(community_id,author_id,title,content,content_text,is_spoiler,hot_rank) values($1,$2,$3,'{}',$4,$5,hot_rank(0,now())) returning id",
              c.id,
              uid,
              title,
              body,
              spoiler,
            )
          ).id;
        } else {
          const p = await one(
            "select * from posts where id=$1 and community_id=$2 for update",
            id,
            c.id,
          );
          if (!p || !canEditPost(p, uid, await can(c.id))) throw Error();
          await run(
            "update posts set title=$1,content_text=$2,is_spoiler=$3,edited_at=now() where id=$4",
            title,
            body,
            spoiler,
            id,
          );
          await run("delete from post_tags where post_id=$1", id);
        }
        await run(
          "update posts set content=$1 where id=$2",
          JSON.stringify(parseDoc(v("document")).doc),
          pid,
        );
        for (const match of body.matchAll(/@\[(\d+)\]/g)) {
          const key = Number(match[1]);
          const item = await one(
            "select obj->>'title' as title from provider_snapshots, jsonb_array_elements(payload->'items') obj where obj->>'id'=$1 limit 1",
            String(key),
          );
          const label = item?.title || sampleTitle(key);
          if (label)
            await run(
              "insert into post_tags values($1,'anime',$2,$3) on conflict do nothing",
              pid,
              key,
              label,
            );
        }
        if (op === "post") await notifyMentions(run, body, pid, uid);
        await attach?.(run, pid);
        to = "/c/" + slug + "/p/" + pid;
      }
      if (op === "episode") {
        const n = z.coerce.number().int().positive().parse(v("n")),
          mal = z.coerce.number().int().positive().parse(id);
        await run("select pg_advisory_xact_lock(hashtext($1))", mal + "-" + n);
        let thread = await one(
          "select post_id from episode_threads where mal_id=$1 and episode_number=$2",
          mal,
          n,
        );
        if (!thread) {
          const show = episodeTitle;
          if (!show) throw Error();
          const p = await one(
            "insert into posts(community_id,author_id,title,content,content_text,linked_mal_id) select id,created_by,$1,'{}','Discuss this episode. Mark spoilers for later episodes.',$2 from communities where slug='episodes' returning id",
            show + " · Episode " + n,
            mal,
          );
          if (!p) throw Error("Episodes community unavailable");
          await run(
            "insert into episode_threads(mal_id,episode_number,post_id) values($1,$2,$3)",
            mal,
            n,
            p.id,
          );
        }
        to = "/anime/" + mal + "/episodes/" + n;
      }
      if (op === "comment") {
        const p = await one(
          "select * from visible_posts where id=$1 and not locked",
          id,
        );
        if (!p || !body || body.length > 10000) throw Error();
        const parent = v("parent")
          ? await one(
              "select * from visible_comments where id=$1 and post_id=$2",
              v("parent"),
              id,
            )
          : null;
        if (v("parent") && !parent) throw Error();
        // Take add_comment's lock before reading so concurrent retries see
        // the first committed reply under PostgreSQL READ COMMITTED.
        await run("select pg_advisory_xact_lock(hashtext($1::uuid::text))", id);
        const duplicate = await one(
          `select 1 from comments
           where post_id=$1 and author_id=$2 and parent_id is not distinct from $3::uuid
             and content=$4 and is_spoiler=$5 and not is_deleted
             and created_at >= now() - interval '30 seconds' limit 1`,
          id,
          uid,
          parent?.id || null,
          body,
          spoiler,
        );
        if (duplicate) return;
        await run(
          "select add_comment($1,$2,$3,$4,$5)",
          id,
          uid,
          parent?.id || null,
          body,
          spoiler,
        );
        const recipient = parent?.author_id || p.author_id;
        await notifyMentions(run, body, id, uid, recipient);
        if (recipient !== uid)
          await run(
            "insert into notifications(recipient,post_id,message) values($1,$2,$3)",
            recipient,
            id,
            user.username + " replied to your discussion",
          );
      }
      if (
        ["vote", "report", "resolve", "pin", "lock", "remove", "ban"].includes(
          op,
        )
      ) {
        const comment = v("kind") === "comment",
          kind = comment ? "comment" : "post",
          table = kind + "s";
        const target = await one(
          comment
            ? "select t.*,p.community_id from comments t join posts p on p.id=t.post_id where t.id=$1 for update"
            : "select * from posts where id=$1 for update",
          id,
        );
        if (op === "vote" || op === "report") {
          if (
            !target ||
            target.author_id === uid ||
            !(await one("select 1 from visible_" + table + " where id=$1", id))
          )
            throw Error();
          if (op === "vote") {
            const val = Number(v("value")),
              votes = kind + "_votes",
              col = kind + "_id";
            if (![-1, 0, 1].includes(val)) throw Error("Invalid vote value");
            const old = await one(
              "select value from " +
                votes +
                " where user_id=$1 and " +
                col +
                "=$2",
              uid,
              id,
            );
            await run(
              "delete from " + votes + " where user_id=$1 and " + col + "=$2",
              uid,
              id,
            );
            if (val && old?.value !== val)
              await run(
                "insert into " +
                  votes +
                  "(user_id," +
                  col +
                  ",value) values($1,$2,$3)",
                uid,
                id,
                val,
              );
            const { up, down } = await one(
              "select count(*) filter(where value=1)::int up,count(*) filter(where value=-1)::int down from " +
                votes +
                " where " +
                col +
                "=$1",
              id,
            );
            await run(
              "update " +
                table +
                " set score=$2::int-$3::int,wilson_lower=wilson_lower($2::int,$3::int)" +
                (comment
                  ? ""
                  : ",ups=$2,downs=$3,hot_rank=hot_rank($2::int-$3::int,created_at)") +
                " where id=$1",
              id,
              up,
              down,
            );
            await run(
              "update users set karma=karma+$1 where id=$2",
              up - down - target.score,
              target.author_id,
            );
          } else {
            await run(
              "insert into reports(reporter_id,target_type,target_id,reason) values($1,$2,$3,$4)",
              uid,
              kind,
              id,
              title,
            );
            if (
              await one(
                "select 1 from reports r join users u on u.id=r.reporter_id where target_id=$1 and target_type=$2 and state='open' and u.created_at<r.created_at-interval '24 hours' having count(*)>=3",
                id,
                kind,
              )
            )
              await run(
                "update " + table + " set status='filtered' where id=$1",
                id,
              );
          }
        } else {
          if (!target) throw Error();
          if (op === "remove" && target.author_id === uid)
            await run(
              "update " + table + " set status='removed' where id=$1",
              id,
            );
          else {
            if (!(await can(target.community_id))) throw Error();
            if (op === "ban") {
              if (user.role !== "admin" || target.author_id === uid)
                throw Error();
              await run(
                "update users set is_shadowbanned=not is_shadowbanned where id=$1",
                target.author_id,
              );
            } else if (op === "lock" || op === "pin") {
              if (comment) throw Error();
              const col = op === "lock" ? "locked" : "pinned";
              await run(
                "update posts set " + col + "=not " + col + " where id=$1",
                id,
              );
            } else {
              await run(
                "update " + table + " set status=$1 where id=$2",
                op === "remove" ? "removed" : "published",
                id,
              );
              await run(
                "update reports set state='actioned',resolved_by=$1,resolved_at=now() where target_id=$2 and state='open'",
                uid,
                id,
              );
            }
            await run(
              "insert into audit_log(actor_id,action,metadata) values($1,$2,$3)",
              uid,
              op,
              JSON.stringify({ id, kind }),
            );
          }
        }
      }
    });
    if (deletedAccount) await clearPrefs();
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith("NEXT_REDIRECT")) throw e;
    redirect("/problem?back=" + encodeURIComponent(back));
  }
  revalidatePath("/", "layout");
  if (to) redirect(to);
}
import sample from "./metadata/sample.json";
function sampleTitle(id: number) {
  return sample.find((x) => x.id === id)?.title;
}
export async function save(
  id: number,
  status: string,
  progress = 0,
  score: number | null = null,
) {
  const user = await viewer();
  if (!user?.username) return "login";
  if (
    !positive(id) ||
    !["watching", "planned", "completed", "dropped", "remove"].includes(
      status,
    ) ||
    (score !== null && (!Number.isInteger(score) || score < 1 || score > 10))
  )
    return "Check your rating and show.";
  if (status === "remove") {
    await q(
      "delete from watchlists where user_id=$1 and mal_id=$2",
      user.id,
      id,
    );
  } else {
    const show = (await catalog("show/" + id)).items.find((x) => x.id === id);
    if (!show || !validProgress(progress, show.episodes))
      return "Invalid episode progress or unavailable anime.";
    await q(
      "insert into watchlists(user_id,mal_id,status,episodes_watched,score) values($1,$2,$3,$4,$5) on conflict(user_id,mal_id) do update set status=excluded.status,episodes_watched=excluded.episodes_watched,score=excluded.score,updated_at=now()",
      user.id,
      id,
      status,
      progress,
      score,
    );
  }
  revalidatePath("/", "layout");
  return "ok";
}
