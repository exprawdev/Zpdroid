
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";

// Test environment
process.env.NODE_ENV = "test";
process.env.APP_NAME = "ZPDROID";
process.env.APP_VERSION = "1.0.0";
process.env.HOST = "127.0.0.1";
process.env.PORT = "3000";
process.env.API_PREFIX = "/api/v1";
process.env.CORS_ORIGIN = "http://localhost:8080";

process.env.DATABASE_HOST = "localhost";
process.env.DATABASE_PORT = "5432";
process.env.DATABASE_NAME = "zpdroid_test";
process.env.DATABASE_USER = "zpdroid_test";
process.env.DATABASE_PASSWORD = "test_database_password";
process.env.DATABASE_SSL = "false";

process.env.REDIS_HOST = "localhost";
process.env.REDIS_PORT = "6379";
process.env.REDIS_PASSWORD = "";
process.env.REDIS_DB = "0";

process.env.JWT_ISSUER = "zpdroid";
process.env.JWT_AUDIENCE = "zpdroid-clients";
process.env.JWT_ACCESS_TTL = "15m";
process.env.JWT_REFRESH_TTL = "30d";
process.env.JWT_SECRET =
  "test_only_secret_key_for_zpdroid_backend_123456789";

process.env.PAIRING_CODE_TTL_SECONDS = "300";
process.env.PAIRING_SESSION_TTL_SECONDS = "600";
process.env.PAIRING_MAX_ATTEMPTS = "5";

process.env.STORAGE_DRIVER = "local";
process.env.STORAGE_PATH = "./storage";
process.env.MAX_UPLOAD_SIZE_MB = "25";

process.env.HLS_ENABLED = "true";
process.env.HLS_SEGMENT_DURATION_SECONDS = "4";
process.env.HLS_PLAYLIST_WINDOW = "6";

process.env.DUMP_ENABLED = "true";
process.env.DUMP_STORAGE_PATH = "./storage/dumps";
process.env.DUMP_MAX_SIZE_MB = "25";
process.env.DUMP_RETENTION_DAYS = "30";
process.env.DUMP_HASH_ALGORITHM = "sha256";

process.env.LOG_LEVEL = "silent";

// Import after environment setup
const { buildApp } = await import("../src/app.js");

describe("ZPDROID Authentication API", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp({
      logger: false
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("should reject registration with invalid email", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        email: "invalid-email",
        password: "StrongPassword123"
      }
    });

    expect(response.statusCode).toBe(400);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_EMAIL");
  });

  it("should reject registration with a weak password", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        email: "test@example.com",
        password: "short"
      }
    });

    expect(response.statusCode).toBe(400);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_PASSWORD");
  });

  it("should reject login with invalid email format", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: {
        email: "not-an-email",
        password: "SomePassword123"
      }
    });

    expect(response.statusCode).toBe(400);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe(
      "INVALID_CREDENTIALS_FORMAT"
    );
  });

  it("should reject malformed refresh tokens", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: {
        refreshToken: "invalid-token"
      }
    });

    expect(response.statusCode).toBe(401);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe(
      "INVALID_REFRESH_TOKEN"
    );
  });

  it("should reject profile access without bearer token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me"
    });

    expect(response.statusCode).toBe(401);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe(
      "AUTHENTICATION_REQUIRED"
    );
  });

  it("should reject logout without bearer token", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout"
    });

    expect(response.statusCode).toBe(401);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe(
      "AUTHENTICATION_REQUIRED"
    );
  });

  it("should reject an empty bearer token", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: {
        authorization: "Bearer "
      }
    });

    expect(response.statusCode).toBe(401);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe("INVALID_TOKEN");
  });
});
