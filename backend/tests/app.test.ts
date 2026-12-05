
import {
  beforeAll,
  afterAll,
  describe,
  expect,
  it
} from "vitest";

// Test environment configuration
process.env.NODE_ENV = "test";
process.env.APP_NAME = "ZPDROID";
process.env.APP_VERSION = "1.0.0";
process.env.HOST = "127.0.0.1";
process.env.PORT = "3000";
process.env.API_PREFIX = "/api/v1";
process.env.CORS_ORIGIN = "http://localhost:8080";

process.env.DATABASE_HOST = "localhost";
process.env.DATABASE_PORT = "5432";
process.env.DATABASE_NAME = "zpdroid";
process.env.DATABASE_USER = "zpdroid_user";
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

// Import after environment configuration
const { buildApp } = await import("../src/app.js");

describe("ZPDROID Backend", () => {
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    app = await buildApp({
      logger: false
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it("should start the Fastify application", () => {
    expect(app).toBeDefined();
  });

  it("should return server health", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health"
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.service).toBe("ZPDROID");
    expect(body.status).toBe("healthy");
  });

  it("should return API health", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/health"
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.status).toBe("healthy");
  });

  it("should return 404 for unknown endpoints", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/unknown-endpoint"
    });

    expect(response.statusCode).toBe(404);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe("ROUTE_NOT_FOUND");
  });

  it("should include a timestamp in health responses", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/health"
    });

    const body = response.json();

    expect(body.timestamp).toBeDefined();
    expect(Number.isNaN(Date.parse(body.timestamp))).toBe(false);
  });

  describe("DUMP API route registration", () => {
    it("should protect the DUMP reports list endpoint", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/dump/reports"
      });

      expect(response.statusCode).toBe(401);
    });

    it("should protect the DUMP report detail endpoint", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/dump/reports/00000000-0000-4000-8000-000000000001"
      });

      expect(response.statusCode).toBe(401);
    });

    it("should protect the DUMP device settings endpoint", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/dump/devices/00000000-0000-4000-8000-000000000001/settings"
      });

      expect(response.statusCode).toBe(401);
    });

    it("should protect the DUMP settings update endpoint", async () => {
      const response = await app.inject({
        method: "PUT",
        url: "/api/v1/dump/devices/00000000-0000-4000-8000-000000000001/settings",
        payload: {
          enabled: true,
          autoUpload: false,
          maxSizeMb: 25,
          retentionDays: 30
        }
      });

      expect(response.statusCode).toBe(401);
    });

    it("should protect the global DUMP settings endpoint", async () => {
      const response = await app.inject({
        method: "GET",
        url: "/api/v1/dump/settings"
      });

      expect(response.statusCode).toBe(401);
    });

    it("should protect the global DUMP settings update endpoint", async () => {
      const response = await app.inject({
        method: "PUT",
        url: "/api/v1/dump/settings",
        payload: {
          enabled: true,
          autoUpload: false,
          maxSizeMb: 25,
          retentionDays: 30
        }
      });

      expect(response.statusCode).toBe(401);
    });
  });
});
