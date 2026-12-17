import { viewer } from "@/auth";
import { signUpload } from "@/modules/media";
export async function POST(req: Request) {
  const me = await viewer();
  if (!me?.username || req.headers.get("origin") !== new URL(req.url).origin)
    return new Response(null, { status: 403 });
  try {
    const { size, type } = await req.json();
    return Response.json(await signUpload(me.id, type, size));
  } catch {
    return new Response(null, { status: 400 });
  }
}
