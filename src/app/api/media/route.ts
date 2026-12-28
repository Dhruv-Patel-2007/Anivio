import { previewImage } from "@/modules/media";

// Keep the whole development bucket private, including unprocessed uploads.
export async function GET(request: Request) {
  const body = await previewImage(
    new URL(request.url).searchParams.get("id") ?? "",
  ).catch(() => null);
  return new Response(body, {
    status: body ? 200 : 404,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Type": "image/webp",
    },
  });
}
