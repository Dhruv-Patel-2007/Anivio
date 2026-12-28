import { timingSafeEqual } from "node:crypto";
import { catalog } from "@/modules/metadata";
import { cleanup } from "@/modules/media";
import { q } from "@/lib/db";

function authorized(header: string | null) {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret || !header) return false;
  const expected = Buffer.from("Bearer " + secret);
  const actual = Buffer.from(header);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

export async function POST(req: Request) {
  if (!authorized(req.headers.get("authorization")))
    return new Response(null, {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  await q(
    "with expired as (delete from uploads where created_at<now()-interval '24 hours' returning storage_key) insert into jobs(kind,payload) select 'cleanup',jsonb_build_object('key',storage_key) from expired",
  );
  await q(
    "update audit_log set ip_hash=null where ip_hash is not null and created_at<now()-interval '30 days'",
  );
  await q("delete from sessions where expires<now()");
  await cleanup();
  await q(
    "delete from provider_snapshots where cache_key like 'search/%' and fetched_at<now()-interval '1 day'",
  );
  await catalog("season/now");
  return Response.json(
    { ok: true },
    { headers: { "Cache-Control": "no-store" } },
  );
}

export const GET = POST;
