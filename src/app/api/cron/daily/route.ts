import { catalog } from "@/modules/metadata";
import { cleanup } from "@/modules/media";
import { q } from "@/lib/db";
export async function POST(req: Request) {
  if (
    !process.env.CRON_SECRET ||
    req.headers.get("authorization") !== "Bearer " + process.env.CRON_SECRET
  )
    return new Response(null, { status: 403 });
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
  return Response.json({ ok: true });
}

export const GET = POST;
