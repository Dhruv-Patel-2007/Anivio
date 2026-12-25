import { q } from "@/lib/db";
import { redis } from "@/modules/metadata";
export async function GET() {
  const database = await q("select 1 from visible_posts limit 1").then(
    () => true,
    () => false,
  );
  const options = { headers: { "Cache-Control": "no-store" } };
  try {
    const paused = await redis?.get("tenrai:pause");
    return Response.json(
      {
        database,
        metadata: paused ? "paused" : "not probed",
        redis: (await redis?.ping()) || "unconfigured",
      },
      { ...options, status: database ? 200 : 503 },
    );
  } catch {
    return Response.json(
      { database, redis: "unavailable", metadata: "not probed" },
      { ...options, status: 503 },
    );
  }
}
