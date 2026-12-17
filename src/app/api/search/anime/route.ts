import { allow } from "@/lib/limits";
import { catalog } from "@/modules/metadata";
import { createHash } from "node:crypto";
export async function GET(req: Request) {
  const query = new URL(req.url).searchParams.get("q")?.trim().slice(0, 80);
  if (!query) return Response.json([]);
  {
    const key =
      "search:" +
      createHash("sha256")
        .update(
          (req.headers.get("x-real-ip") || "unknown") + process.env.AUTH_SECRET,
        )
        .digest("hex");
    if (!(await allow(key, 30, 60))) return new Response(null, { status: 429 });
  }
  return Response.json(
    (
      await catalog("search/" + encodeURIComponent(query.toLowerCase()))
    ).items.slice(0, 8),
  );
}
