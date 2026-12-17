import { q } from "@/lib/db";
import { redis } from "@/modules/metadata";
export async function GET() {
  try {
    await q("select 1 from visible_posts limit 1");
    const paused = await redis?.get("tenrai:pause");
    return Response.json({
      database: true,
      metadata: paused ? "paused" : "available for requests",
      redis: (await redis?.ping()) || "unconfigured",
    });
  } catch {
    return new Response(null, { status: 503 });
  }
}
