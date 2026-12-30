import fs from "node:fs";

function envFileHasDatabaseUrl(filePath) {
  if (!fs.existsSync(filePath)) return false;
  const content = fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "");
  for (const line of content.split(/\r?\n/)) {
    const match = line.match(/^\s*DATABASE_URL\s*=(.*)$/);
    if (!match) continue;
    const value = match[1].trim().replace(/^["']|["']$/g, "");
    if (value) return true;
  }
  return false;
}

if (process.env.ALLOW_SHARED_E2E === "1") {
  process.exit(0);
}

const configuredInProcess =
  typeof process.env.DATABASE_URL === "string" &&
  process.env.DATABASE_URL.trim().length > 0;
const overriddenEmpty =
  typeof process.env.DATABASE_URL === "string" &&
  process.env.DATABASE_URL.trim().length === 0;
const configuredInFile =
  !overriddenEmpty &&
  (envFileHasDatabaseUrl(".env.local") || envFileHasDatabaseUrl(".env"));

if (configuredInProcess || configuredInFile) {
  console.error(
    "Refusing to run Playwright E2E with DATABASE_URL configured.\n" +
      "Browser tests create and delete accounts, posts, and watchlist rows.\n" +
      "Run against a credential-free preview (or explicitly set ALLOW_SHARED_E2E=1 for a disposable DB).",
  );
  process.exit(1);
}
