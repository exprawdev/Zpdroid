import { Redis } from "ioredis";

import { env } from "./env.js";

export const redis = new Redis({
  host: env.REDIS_HOST,
  port: env.REDIS_PORT,
  password: env.REDIS_PASSWORD || undefined,
  db: env.REDIS_DB,

  lazyConnect: true,
  enableReadyCheck: true,
  maxRetriesPerRequest: 3,
  connectTimeout: 10_000,

  retryStrategy(times: number): number | null {
    if (times > 10) {
      return null;
    }

    return Math.min(times * 500, 5_000);
  }
});

redis.on("error", (error: Error) => {
  console.error(
    "Redis connection error:",
    error.message
  );
});

export async function connectRedis(): Promise<void> {
  if (redis.status === "ready") {
    return;
  }

  if (redis.status === "wait") {
    await redis.connect();
  }

  await redis.ping();
}

export async function checkRedis(): Promise<boolean> {
  try {
    return (await redis.ping()) === "PONG";
  } catch {
    return false;
  }
}

export async function closeRedis(): Promise<void> {
  if (redis.status === "end") {
    return;
  }

  if (redis.status === "wait") {
    redis.disconnect();
    return;
  }

  await redis.quit();
}
