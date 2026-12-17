import { Redis } from "@upstash/redis";
export const redis = process.env.UPSTASH_REDIS_REST_URL
  ? Redis.fromEnv()
  : null;
// Atomic token bucket. Expire a bucket once it would be full again.
const take = `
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
export async function allow(key: string, capacity: number, seconds: number) {
  if (!redis) return process.env.NODE_ENV !== "production";
  try {
    return (
      Number(
        await redis.eval(
          take,
          ["limit:" + key],
          [Math.max(1, Math.floor(capacity)), seconds * 1000],
        ),
      ) === 1
    );
  } catch {
    return false;
  }
}
