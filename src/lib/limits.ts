import { Redis } from "@upstash/redis";
export const redis = process.env.UPSTASH_REDIS_REST_URL
  ? Redis.fromEnv({ retry: false, signal: () => AbortSignal.timeout(2000) })
  : null;
// Atomic token bucket. Expire a bucket once it would be full again.
const take = `
if KEYS[2] and redis.call("EXISTS",KEYS[2])==1 then return -1 end
local now=redis.call("TIME")
local time=now[1]*1000+math.floor(now[2]/1000)
local old=redis.call("HMGET",KEYS[1],"at","tokens")
local cap=tonumber(ARGV[1])
local period=tonumber(ARGV[2])
local available=math.min(cap,(tonumber(old[2]) or cap)+math.max(0,time-(tonumber(old[1]) or time))*cap/period)
if available<1 then return 0 end
redis.call("HSET",KEYS[1],"at",time,"tokens",available-1)
redis.call("PEXPIRE",KEYS[1],period)
return 1`;
async function consume(
  key: string,
  capacity: number,
  seconds: number,
  pause?: string,
) {
  if (!redis) return process.env.NODE_ENV !== "production" ? 1 : -1;
  try {
    return Number(
      await redis.eval(
        take,
        pause ? ["limit:" + key, pause] : ["limit:" + key],
        [Math.max(1, Math.floor(capacity)), seconds * 1000],
      ),
    );
  } catch {
    return -1;
  }
}
export async function allow(key: string, capacity: number, seconds: number) {
  return (await consume(key, capacity, seconds)) === 1;
}

const pauseKey = "tenrai:pause";
export async function allowProvider() {
  const result = await consume("outbound", 2, 1, pauseKey);
  if (result !== 0) return result === 1;
  // Wait for one token only on exhaustion. Never retry a pause or Redis failure.
  await new Promise((resolve) => setTimeout(resolve, 510));
  return (await consume("outbound", 2, 1, pauseKey)) === 1;
}

export async function pauseProvider(header: string | null) {
  const value = header?.trim() || "";
  const delay = /^\d+$/.test(value)
    ? Number(value)
    : Math.ceil((Date.parse(value) - Date.now()) / 1000);
  const seconds = Number.isSafeInteger(delay) ? Math.max(1, delay) : 60;
  // Concurrent 429s must never shorten an existing cooldown.
  await redis
    ?.eval(
      `if redis.call("PTTL",KEYS[1]) < tonumber(ARGV[1])*1000 then
       return redis.call("SET",KEYS[1],1,"EX",ARGV[1])
     end return 0`,
      [pauseKey],
      [seconds],
    )
    .catch(() => null);
}
