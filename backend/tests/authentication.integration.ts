
import {
  afterAll,
  beforeAll,
  describe,
  expect,
  it
} from "vitest";

import {
  randomUUID,
  createHash
} from "node:crypto";

function hashRefreshToken(token: string): string {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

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
process.env.DATABASE_PASSWORD = "zpdroid_test_password";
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

const { buildApp } = await import("../src/app.js");
const { database } = await import("../src/config/database.js");

describe("ZPDROID Authentication Integration", () => {
  const email = `integration-${randomUUID()}@example.com`;
  const password = "IntegrationPassword123";

  let app: Awaited<ReturnType<typeof buildApp>>;

  let userId = "";
  let accessToken = "";
  let refreshToken = "";
  let previousRefreshToken = "";

  beforeAll(async () => {
    app = await buildApp({
      logger: false
    });

    await database.query("SELECT 1");
  });

  afterAll(async () => {
    if (userId) {
      await database.query(
        "DELETE FROM users WHERE id = $1",
        [userId]
      );
    }

    if (app) {
      await app.close();
    }

    await database.end();
  });

  it("registers a new account and creates a session", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        email,
        password,
        displayName: "Integration Tester"
      }
    });

    expect(response.statusCode).toBe(201);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.user.email).toBe(email);
    expect(body.data.user.id).toBeDefined();
    expect(body.data.accessToken).toBeDefined();
    expect(body.data.refreshToken).toBeDefined();

    userId = body.data.user.id;
    accessToken = body.data.accessToken;
    refreshToken = body.data.refreshToken;

    const history = await database.query(
      `
        SELECT token_hash
        FROM auth_refresh_tokens
        WHERE token_hash = $1
      `,
      [hashRefreshToken(refreshToken)]
    );

    expect(history.rowCount).toBe(1);
  });

  it("rejects duplicate email registration", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/register",
      payload: {
        email,
        password
      }
    });

    expect(response.statusCode).toBe(409);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe(
      "EMAIL_ALREADY_REGISTERED"
    );
  });

  it("returns the authenticated user profile", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.user.id).toBe(userId);
    expect(body.data.user.email).toBe(email);
  });

  it("rejects an incorrect password", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: {
        email,
        password: "WrongPassword123"
      }
    });

    expect(response.statusCode).toBe(401);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe(
      "INVALID_CREDENTIALS"
    );
  });

  it("logs in with valid credentials", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: {
        email,
        password
      }
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.user.email).toBe(email);
    expect(body.data.accessToken).toBeDefined();
    expect(body.data.refreshToken).toBeDefined();

    accessToken = body.data.accessToken;
    refreshToken = body.data.refreshToken;
  });

  it("records the initial login refresh token", async () => {
    const history = await database.query(
      `
        SELECT token_hash
        FROM auth_refresh_tokens
        WHERE token_hash = $1
      `,
      [hashRefreshToken(refreshToken)]
    );

    expect(history.rowCount).toBe(1);
  });

  it("rotates the refresh token", async () => {
    previousRefreshToken = refreshToken;

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: {
        refreshToken: previousRefreshToken
      }
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.accessToken).toBeDefined();
    expect(body.data.refreshToken).toBeDefined();

    expect(body.data.refreshToken).not.toBe(
      previousRefreshToken
    );

    accessToken = body.data.accessToken;
    refreshToken = body.data.refreshToken;
  });

  it("marks the previous refresh token as consumed", async () => {
    const history = await database.query(
      `
        SELECT consumed_at
        FROM auth_refresh_tokens
        WHERE token_hash = $1
      `,
      [hashRefreshToken(previousRefreshToken)]
    );

    expect(history.rowCount).toBe(1);
    expect(history.rows[0]?.consumed_at).not.toBeNull();
  });

  it("rejects reuse of the old refresh token and revokes its session", async () => {
    expect(previousRefreshToken).not.toBe("");
    expect(refreshToken).not.toBe(previousRefreshToken);

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/refresh",
      payload: {
        refreshToken: previousRefreshToken
      }
    });

    expect(response.statusCode).toBe(401);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe(
      "REFRESH_TOKEN_REUSE_DETECTED"
    );

    const profileResponse = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    });

    expect(profileResponse.statusCode).toBe(401);

    const profileBody = profileResponse.json();

    expect(profileBody.error.code).toBe("SESSION_EXPIRED");

    const revokedSession = await database.query(
      `
        SELECT id
        FROM auth_sessions
        WHERE user_id = $1
          AND revoke_reason = 'refresh_token_reuse'
          AND revoked_at IS NOT NULL
      `,
      [userId]
    );

    expect(revokedSession.rowCount).toBeGreaterThan(0);
  });

  it("creates a new session after the compromised session is revoked", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/login",
      payload: {
        email,
        password
      }
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);

    accessToken = body.data.accessToken;
    refreshToken = body.data.refreshToken;
  });

  it("logs out and revokes the active session", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/auth/logout",
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
  });

  it("rejects profile access after logout", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/auth/me",
      headers: {
        authorization: `Bearer ${accessToken}`
      }
    });

    expect(response.statusCode).toBe(401);

    const body = response.json();

    expect(body.success).toBe(false);
    expect(body.error.code).toBe("SESSION_EXPIRED");
  });
});
