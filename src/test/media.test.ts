import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { validImage, maxBytes } from "@/modules/attachments";

const { mockQ, mockAllow, mockSend, mockGetSignedUrl, mockViewer, mockState } =
  vi.hoisted(() => ({
    mockQ: vi.fn(),
    mockAllow: vi.fn(),
    mockSend: vi.fn(),
    mockGetSignedUrl: vi.fn(),
    mockViewer: vi.fn(),
    mockState: { redis: {} as object | null },
  }));

vi.mock("@/lib/db", () => ({
  q: mockQ,
}));

vi.mock("@/lib/limits", () => ({
  allow: mockAllow,
}));

vi.mock("@/modules/metadata", () => ({
  get redis() {
    return mockState.redis;
  },
}));

vi.mock("@/auth", () => ({
  viewer: mockViewer,
}));

vi.mock("@aws-sdk/s3-request-presigner", () => ({
  getSignedUrl: mockGetSignedUrl,
}));

import { cleanup, isEnabled, prepare, signUpload } from "@/modules/media";
import { POST } from "@/app/api/upload/sign/route";

const savedEnv = { ...process.env };
const r2Env = {
  R2_BUCKET: "anivio-test",
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "test-key",
  R2_SECRET_ACCESS_KEY: "test-secret",
  R2_PUBLIC_URL: "https://media.example.test",
};

const u1 = "11111111-1111-4111-8111-111111111111";
const u2 = "22222222-2222-4222-8222-222222222222";
const u3 = "33333333-3333-4333-8333-333333333333";
const u4 = "44444444-4444-4444-8444-444444444444";
const u5 = "55555555-5555-4555-8555-555555555555";
const ownerId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const postId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

async function tinyPng() {
  return sharp({
    create: { width: 2, height: 2, channels: 3, background: "#336699" },
  })
    .png()
    .toBuffer();
}

function makeForm(entries: [string, string | Blob][]) {
  const f = new FormData();
  for (const [k, v] of entries) f.append(k, v);
  return f;
}

describe("media uploads", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(S3Client.prototype, "send").mockImplementation(mockSend);
    Object.assign(process.env, r2Env);
    mockState.redis = {};
    mockAllow.mockResolvedValue(true);
    mockQ.mockResolvedValue([]);
    mockSend.mockResolvedValue({});
    mockGetSignedUrl.mockResolvedValue("https://r2.example.test/signed");
  });

  afterEach(() => {
    for (const k of Object.keys(r2Env)) {
      if (k in savedEnv) process.env[k] = savedEnv[k];
      else delete process.env[k];
    }
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("checks required R2 and Redis config dynamically", () => {
    expect(isEnabled()).toBe(true);
    delete process.env.R2_BUCKET;
    expect(isEnabled()).toBe(false);
    process.env.R2_BUCKET = "anivio-test";
    mockState.redis = null;
    expect(isEnabled()).toBe(false);
  });

  it("validates upload MIME types, byte sizes, rate limits, and rolls back failed signing", async () => {
    await expect(signUpload(ownerId, "image/svg+xml", 100)).rejects.toThrow();
    await expect(signUpload(ownerId, "image/png", 0)).rejects.toThrow();
    await expect(signUpload(ownerId, "image/png", -5)).rejects.toThrow();
    await expect(signUpload(ownerId, "image/png", 1.5)).rejects.toThrow();
    await expect(signUpload(ownerId, "image/png", 5242881)).rejects.toThrow();

    mockAllow.mockResolvedValueOnce(false);
    await expect(signUpload(ownerId, "image/webp", 500)).rejects.toThrow(
      /rate limit/i,
    );

    const signed = await signUpload(ownerId, "image/png", 512);
    expect(signed.url).toBe("https://r2.example.test/signed");
    expect(mockAllow).toHaveBeenCalledWith("uploads:" + ownerId, 10, 3600);
    expect(mockQ).toHaveBeenCalledWith(
      expect.stringContaining("insert into uploads"),
      signed.id,
      ownerId,
      "staging/" + signed.id,
    );
    expect(mockGetSignedUrl).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        input: expect.objectContaining({
          Bucket: "anivio-test",
          Key: "staging/" + signed.id,
          ContentType: "image/png",
          ContentLength: 512,
        }),
      }),
      {
        expiresIn: 180,
        signableHeaders: new Set(["content-type", "content-length"]),
      },
    );

    mockQ.mockClear();
    mockGetSignedUrl.mockRejectedValueOnce(new Error("sign failed"));
    await expect(signUpload(ownerId, "image/jpeg", 100)).rejects.toThrow(
      "sign failed",
    );
    expect(mockQ).toHaveBeenCalledWith(
      "delete from uploads where id=$1 and owner_id=$2",
      expect.any(String),
      ownerId,
    );
  });

  it("allows empty upload forms when disabled and rejects invalid upload metadata", async () => {
    delete process.env.R2_BUCKET;
    const noop = await prepare(ownerId, new FormData());
    await expect(noop(vi.fn(), postId)).resolves.toBeUndefined();
    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["alt-" + u1, "Poster"],
        ]),
      ),
    ).rejects.toThrow(/disabled/i);

    process.env.R2_BUCKET = "anivio-test";
    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["upload", u2],
          ["upload", u3],
          ["upload", u4],
          ["upload", u5],
        ]),
      ),
    ).rejects.toThrow(/too many/i);

    await expect(
      prepare(ownerId, makeForm([["upload", "not-a-uuid"]])),
    ).rejects.toThrow(/invalid upload id/i);

    await expect(
      prepare(
        ownerId,
        makeForm([["upload", new Blob(["x"], { type: "image/png" })]]),
      ),
    ).rejects.toThrow(/invalid upload id/i);

    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["upload", u1],
        ]),
      ),
    ).rejects.toThrow(/duplicate/i);

    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["alt-" + u1, "   "],
        ]),
      ),
    ).rejects.toThrow(/alt/i);

    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["alt-" + u1, "a".repeat(501)],
        ]),
      ),
    ).rejects.toThrow(/alt/i);
  });

  it("rejects missing ownership, spoofed bytes, and oversized bodies", async () => {
    mockQ.mockResolvedValueOnce([]);
    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["alt-" + u1, "Cover"],
        ]),
      ),
    ).rejects.toThrow(/unavailable/i);

    mockQ.mockResolvedValueOnce([{ id: u1, storage_key: "staging/" + u1 }]);
    mockSend.mockResolvedValueOnce({ ContentLength: 5242881, Body: {} });
    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["alt-" + u1, "Cover"],
        ]),
      ),
    ).rejects.toThrow(/size/i);

    mockQ.mockResolvedValueOnce([{ id: u1, storage_key: "staging/" + u1 }]);
    mockSend.mockResolvedValueOnce({
      ContentType: "image/png",
      ContentLength: 10,
      Body: { transformToByteArray: async () => new Uint8Array(5242881) },
    });
    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["alt-" + u1, "Cover"],
        ]),
      ),
    ).rejects.toThrow(/size/i);

    mockQ.mockResolvedValueOnce([{ id: u1, storage_key: "staging/" + u1 }]);
    mockSend.mockResolvedValueOnce({
      ContentType: "image/png",
      ContentLength: 11,
      Body: {
        transformToByteArray: async () => Buffer.from("<svg></svg>"),
      },
    });
    await expect(
      prepare(
        ownerId,
        makeForm([
          ["upload", u1],
          ["alt-" + u1, "Vector"],
        ]),
      ),
    ).rejects.toThrow();
  });

  it("re-encodes images to WebP, queues orphan sweeps, and commits atomically", async () => {
    const png = await tinyPng();
    mockQ.mockImplementation(async (sql: string) => {
      if (sql.includes("select storage_key from uploads"))
        return [{ id: u1, storage_key: "staging/" + u1 }];
      return [];
    });
    mockSend.mockResolvedValueOnce({
      ContentType: "image/png",
      ContentLength: png.length,
      Body: { transformToByteArray: async () => png },
    });
    mockSend.mockResolvedValueOnce({});

    const attach = await prepare(
      ownerId,
      makeForm([
        ["upload", u1],
        ["alt-" + u1, "Scene preview"],
      ]),
    );

    const orphanJobCall = mockQ.mock.calls.find(([sql]) =>
      String(sql).includes("insert into jobs"),
    );
    expect(orphanJobCall).toBeTruthy();
    const publishedKey = String(orphanJobCall?.[1]);
    expect(publishedKey).toMatch(/^posts\/.+\.webp$/);
    expect(mockSend).toHaveBeenLastCalledWith(
      expect.objectContaining({
        input: expect.objectContaining({
          Bucket: "anivio-test",
          Key: publishedKey,
          ContentType: "image/webp",
        }),
      }),
    );

    const run = vi.fn(async (sql: string) => {
      if (sql.includes("delete from uploads"))
        return [{ storage_key: "staging/" + u1 }];
      if (sql.includes("delete from jobs")) return [{ id: u1 }];
      return [];
    });
    await attach(run, postId);
    expect(run).toHaveBeenCalledWith(
      expect.stringContaining("delete from jobs"),
      publishedKey,
    );
    expect(run).toHaveBeenCalledWith(
      expect.stringContaining("insert into post_media"),
      postId,
      publishedKey,
      2,
      2,
      expect.any(Number),
      "Scene preview",
    );
    expect(run).toHaveBeenCalledWith(
      expect.stringContaining("insert into jobs"),
      "staging/" + u1,
    );

    const racedRun = vi.fn(async () => []);
    await expect(attach(racedRun, postId)).rejects.toThrow(/unavailable/i);
  });

  it("cleans up valid objects, backs off failures, and skips invalid cleanup keys", async () => {
    delete process.env.R2_BUCKET;
    await cleanup();
    expect(mockQ).not.toHaveBeenCalled();

    process.env.R2_BUCKET = "anivio-test";
    mockQ.mockResolvedValueOnce([
      { id: "j1", payload: { key: "staging/" + u1 } },
      { id: "j2", payload: { key: "posts/" + u2 + ".webp" } },
      { id: "j3", payload: { key: "../evil" } },
      { id: "j4", payload: { key: "staging/../evil" } },
      { id: "j5", payload: { key: "posts/nested/file.webp" } },
    ]);
    mockSend
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("transient R2 outage"));

    await cleanup();

    expect(mockSend).toHaveBeenCalledTimes(2);
    expect(mockQ).toHaveBeenCalledWith("delete from jobs where id=$1", "j1");
    expect(mockQ).toHaveBeenCalledWith(
      expect.stringContaining("run_after=now()+interval '1 hour'"),
      "j2",
    );
    expect(mockQ).toHaveBeenCalledWith(
      expect.stringContaining("run_after=now()+interval '1 hour'"),
      "j3",
    );
    expect(mockQ).toHaveBeenCalledWith(
      expect.stringContaining("run_after=now()+interval '1 hour'"),
      "j4",
    );
    expect(mockQ).toHaveBeenCalledWith(
      expect.stringContaining("run_after=now()+interval '1 hour'"),
      "j5",
    );
  });

  it("enforces auth, same-origin checks, and error status codes in POST /api/upload/sign", async () => {
    mockViewer.mockResolvedValueOnce(undefined);
    const unauth = await POST(
      new Request("http://localhost:3000/api/upload/sign", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ type: "image/png", size: 100 }),
      }),
    );
    expect(unauth.status).toBe(403);

    mockViewer.mockResolvedValueOnce({ id: ownerId, username: "alice" });
    const crossOrigin = await POST(
      new Request("http://localhost:3000/api/upload/sign", {
        method: "POST",
        headers: { origin: "https://evil.example" },
        body: JSON.stringify({ type: "image/png", size: 100 }),
      }),
    );
    expect(crossOrigin.status).toBe(403);

    mockViewer.mockResolvedValueOnce({ id: ownerId, username: "alice" });
    const bad = await POST(
      new Request("http://localhost:3000/api/upload/sign", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ type: "image/svg+xml", size: 100 }),
      }),
    );
    expect(bad.status).toBe(400);

    mockViewer.mockResolvedValueOnce({ id: ownerId, username: "alice" });
    const ok = await POST(
      new Request("http://localhost:3000/api/upload/sign", {
        method: "POST",
        headers: { origin: "http://localhost:3000" },
        body: JSON.stringify({ type: "image/webp", size: 1024 }),
      }),
    );
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({
      id: expect.any(String),
      url: "https://r2.example.test/signed",
    });
  });

  it("private preview rejects staging keys, missing rows and production access", async () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("R2_PUBLIC_URL", "");
    const { previewImage } = await import("@/modules/media");
    const id = crypto.randomUUID();
    const send = mockSend.mockImplementation(async () => ({
      ContentType: "image/webp",
      ContentLength: 123,
      Body: { transformToWebStream: () => new ReadableStream() },
    }));
    mockQ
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
    vi.stubEnv("NODE_ENV", "test");
  });

  it("presigned PUT binds length, media type, object and expiry offline", async () => {
    const { signUpload } = await import("@/modules/media");
    for (const size of [0, -1, 0.5, maxBytes + 1])
      expect(validImage("image/png", size)).toBe(false);
    expect(validImage("image/png", maxBytes)).toBe(true);
    await expect(signUpload("owner", "image/svg+xml", 10)).rejects.toThrow();
    const signer = await vi.importActual<
      typeof import("@aws-sdk/s3-request-presigner")
    >("@aws-sdk/s3-request-presigner");
    mockGetSignedUrl.mockImplementationOnce(signer.getSignedUrl);
    const { url, id } = await signUpload("owner", "image/png", 123);
    const { pathname, searchParams } = new URL(url);
    expect(pathname.endsWith("/staging/" + id)).toBe(true);
    expect(searchParams.get("X-Amz-Expires")).toBe("180");
    expect(searchParams.get("X-Amz-SignedHeaders")?.split(";")).toEqual(
      expect.arrayContaining(["content-length", "content-type"]),
    );
  });
  it("prepare rejects invalid attachments and converts verified bytes to a bounded WebP", async () => {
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
    mockQ.mockResolvedValue([{ storage_key: "staging/" + id }]);
    mockSend.mockImplementation(async (command) => {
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
});
