import { expect, test, vi, afterAll } from "vitest";
import sharp from "sharp";
import {
  S3Client,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import { validImage, maxBytes } from "@/modules/attachments";
const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/db", () => ({ q: query }));
vi.mock("@/lib/limits", () => ({ allow: async () => true }));
vi.mock("@/modules/metadata", () => ({ redis: {} }));
for (const k of [
  "ACCOUNT_ID",
  "BUCKET",
  "ACCESS_KEY_ID",
  "SECRET_ACCESS_KEY",
  "PUBLIC_URL",
])
  vi.stubEnv("R2_" + k, "local-fixture");
afterAll(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});
test("private preview rejects staging keys, missing rows and production access", async () => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("R2_PUBLIC_URL", "");
  const { previewImage } = await import("@/modules/media");
  const id = crypto.randomUUID();
  const send = vi
    .spyOn(S3Client.prototype, "send")
    .mockImplementation(async () => ({
      ContentType: "image/webp",
      ContentLength: 123,
      Body: { transformToWebStream: () => new ReadableStream() },
    }));
  query
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([{ storage_key: "staging/" + id }])
    .mockResolvedValueOnce([{ storage_key: "posts/" + id + ".webp" }]);
  expect(await previewImage(id)).toBeNull();
  expect(await previewImage(id)).toBeNull();
  expect(send).not.toHaveBeenCalled();
  expect(await previewImage(id)).toBeInstanceOf(ReadableStream);
  vi.stubEnv("NODE_ENV", "production");
  expect(await previewImage(id)).toBeNull();
  expect(send).toHaveBeenCalledTimes(1);
  send.mockRestore();
  vi.stubEnv("NODE_ENV", "test");
});

test("presigned PUT binds length, media type, object and expiry offline", async () => {
  const { signUpload } = await import("@/modules/media");
  for (const size of [0, -1, 0.5, maxBytes + 1])
    expect(validImage("image/png", size)).toBe(false);
  expect(validImage("image/png", maxBytes)).toBe(true);
  await expect(signUpload("owner", "image/svg+xml", 10)).rejects.toThrow();
  const { url, id } = await signUpload("owner", "image/png", 123);
  const { pathname, searchParams } = new URL(url);
  expect(pathname.endsWith("/staging/" + id)).toBe(true);
  expect(searchParams.get("X-Amz-Expires")).toBe("180");
  expect(searchParams.get("X-Amz-SignedHeaders")?.split(";")).toEqual(
    expect.arrayContaining(["content-length", "content-type"]),
  );
});
test("prepare rejects invalid attachments and converts verified bytes to a bounded WebP", async () => {
  const { prepare } = await import("@/modules/media");
  const id = crypto.randomUUID();
  const form = new FormData();
  form.append("upload", id);
  const alt = "alt-" + id;
  form.set(alt, "   ");
  await expect(prepare("owner", form)).rejects.toThrow();
  form.set(alt, "x".repeat(501));
  await expect(prepare("owner", form)).rejects.toThrow();
  form.set(alt, "A banner");
  form.append("upload", id);
  await expect(prepare("owner", form)).rejects.toThrow();
  form.set("upload", id);
  form.set("spoiler", "on");
  await expect(prepare("owner", form)).rejects.toThrow();
  form.delete("spoiler");
  const tooMany = new FormData();
  for (let i = 0; i < 5; i++) tooMany.append("upload", crypto.randomUUID());
  await expect(prepare("owner", tooMany)).rejects.toThrow();
  const png = await sharp({
    create: { width: 2400, height: 1200, channels: 3, background: "white" },
  })
    .png()
    .toBuffer();
  let type = "image/jpeg",
    data = png,
    output: Buffer | undefined;
  query.mockResolvedValue([{ storage_key: "staging/" + id }]);
  vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command) => {
    if (command instanceof GetObjectCommand)
      return {
        ContentType: type,
        ContentLength: data.length,
        Body: { transformToByteArray: async () => data },
      };
    if (command instanceof PutObjectCommand)
      output = command.input.Body as Buffer;
    return {};
  });
  await expect(prepare("owner", form)).rejects.toThrow();
  type = "image/png";
  data = Buffer.from("not an image");
  await expect(prepare("owner", form)).rejects.toThrow();
  data = png;
  await prepare("owner", form);
  expect(await sharp(output).metadata()).toMatchObject({
    format: "webp",
    width: 1920,
    height: 960,
  });
});
