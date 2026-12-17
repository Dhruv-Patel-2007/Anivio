import { z } from "zod";
const https = z.url({ protocol: /^https$/ });
const secret = z.string().trim().min(32);
const field = z.string().trim().min(1);
export const hosted = z
  .object({
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    AUTH_SECRET: secret,
    CRON_SECRET: secret,
    AUTH_GOOGLE_ID: field,
    AUTH_GOOGLE_SECRET: field,
    AUTH_DISCORD_ID: field,
    AUTH_DISCORD_SECRET: field,
    NEXT_PUBLIC_SITE_URL: https,
    UPSTASH_REDIS_REST_URL: https,
    UPSTASH_REDIS_REST_TOKEN: field,
    R2_ACCOUNT_ID: z.string().regex(/^[a-f0-9]{32}$/i),
    R2_BUCKET: field,
    R2_PUBLIC_URL: https,
    R2_ACCESS_KEY_ID: field,
    R2_SECRET_ACCESS_KEY: field,
    SENTRY_DSN: https,
    TENRAI_BASE_URL: https.optional(),
  })
  .superRefine((env, ctx) => {
    if (env.AUTH_SECRET === env.CRON_SECRET)
      ctx.addIssue({
        code: "custom",
        path: ["CRON_SECRET"],
        message: "Use separate secrets",
      });
    if (
      URL.canParse(env.R2_PUBLIC_URL) &&
      URL.canParse(env.NEXT_PUBLIC_SITE_URL) &&
      new URL(env.R2_PUBLIC_URL).origin ===
        new URL(env.NEXT_PUBLIC_SITE_URL).origin
    )
      ctx.addIssue({
        code: "custom",
        path: ["R2_PUBLIC_URL"],
        message: "Use an isolated media origin",
      });
  });
export function check(env) {
  const parsed = hosted.safeParse(env);
  if (!parsed.success)
    throw Error(
      "Missing or invalid deployment settings: " +
        [...new Set(parsed.error.issues.map((x) => x.path[0]))].join(", "),
    );
  return parsed.data;
}
if (process.argv[1]?.endsWith("environment.mjs")) {
  try {
    check(process.env);
    console.log("Hosted settings validated. Connectivity checks are separate.");
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
