
import { z } from "zod";

const booleanValue = z
  .enum(["true", "false"])
  .default("false")
  .transform((value) => value === "true");

const environmentSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  APP_NAME: z.string().default("ZPDROID"),
  APP_VERSION: z.string().default("1.0.0"),

  HOST: z.string().default("0.0.0.0"),

  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(3000),

  API_PREFIX: z.string().default("/api/v1"),

  CORS_ORIGIN: z.string().default("http://localhost:8080"),

  DATABASE_HOST: z.string().default("localhost"),
  DATABASE_PORT: z.coerce.number().default(5432),
  DATABASE_NAME: z.string().default("zpdroid"),
  DATABASE_USER: z.string().default("zpdroid_user"),
  DATABASE_PASSWORD: z.string().min(1),
  DATABASE_SSL: booleanValue,

  REDIS_HOST: z.string().default("localhost"),
  REDIS_PORT: z.coerce.number().default(6379),
  REDIS_PASSWORD: z.string().default(""),
  REDIS_DB: z.coerce.number().default(0),

  JWT_ISSUER: z.string().default("zpdroid"),
  JWT_AUDIENCE: z.string().default("zpdroid-clients"),
  JWT_ACCESS_TTL: z.string().default("15m"),
  JWT_REFRESH_TTL: z.string().default("30d"),
  JWT_SECRET: z.string()
    .min(32, "JWT_SECRET minimal 32 karakter")
    .refine(
      (value) => !value.includes("REPLACE_WITH"),
      "JWT_SECRET masih menggunakan nilai contoh"
    ),

  PAIRING_CODE_TTL_SECONDS: z.coerce.number().int().positive().default(300),
  PAIRING_SESSION_TTL_SECONDS: z.coerce.number().int().positive().default(600),
  PAIRING_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),

  // API RATE LIMITING
  RATE_LIMIT_MAX: z.coerce
    .number()
    .int()
    .min(1)
    .max(10000)
    .default(100),

  RATE_LIMIT_TIME_WINDOW_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(3600000)
    .default(60000),

  // GENERAL STORAGE
  STORAGE_DRIVER: z.enum(["local"]).default("local"),
  STORAGE_PATH: z.string().default("./storage"),
  MAX_UPLOAD_SIZE_MB: z.coerce.number().positive().default(25),

  // HLS STREAMING
  HLS_ENABLED: booleanValue,

  HLS_SEGMENT_DURATION_SECONDS: z.coerce
    .number()
    .int()
    .min(1)
    .max(20)
    .default(4),

  HLS_PLAYLIST_WINDOW: z.coerce
    .number()
    .int()
    .min(2)
    .max(30)
    .default(6),

  // DUMP DIAGNOSTICS
  DUMP_ENABLED: booleanValue,
  DUMP_STORAGE_PATH: z.string().default("./storage/dumps"),
  DUMP_MAX_SIZE_MB: z.coerce.number().positive().default(25),
  DUMP_RETENTION_DAYS: z.coerce.number().int().positive().default(30),
  DUMP_HASH_ALGORITHM: z.enum(["sha256"]).default("sha256"),

  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info")
});

const result = environmentSchema.safeParse(process.env);

if (!result.success) {
  const errors = result.error.issues.map((issue) => ({
    field: issue.path.join("."),
    message: issue.message
  }));

  throw new Error(
    `Invalid backend environment configuration: ${JSON.stringify(errors)}`
  );
}

export const env = Object.freeze(result.data);
export type Environment = typeof env;
