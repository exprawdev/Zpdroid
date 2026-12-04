
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";

import type {
  FastifyInstance,
  FastifyReply,
  FastifyRequest
} from "fastify";

import {
  SignJWT,
  jwtVerify
} from "jose";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

const jwtKey = new TextEncoder().encode(env.JWT_SECRET);

const PASSWORD_MIN_LENGTH = 10;
const PASSWORD_MAX_LENGTH = 128;

interface AuthUser {
  id: string;
  email: string;
}

interface RegisterBody {
  email: string;
  password: string;
  displayName?: string;
}

interface LoginBody {
  email: string;
  password: string;
}

interface RefreshBody {
  refreshToken: string;
}

interface SessionRow {
  id: string;
}

interface LoginUserRow extends AuthUser {
  password_hash: string;
}

interface RefreshSessionRow extends AuthUser {
  session_id: string;
}

interface RefreshHistoryRow {
  session_id: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser;
    authSessionId?: string;
  }
}

function deriveKey(
  password: string,
  salt: Buffer,
  options: {
    N: number;
    r: number;
    p: number;
  }
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      64,
      {
        ...options,
        maxmem: 64 * 1024 * 1024
      },
      (error, derivedKey) => {
        if (error) {
          reject(error);
          return;
        }

        resolve(derivedKey);
      }
    );
  });
}

function hashToken(token: string): string {
  return createHash("sha256")
    .update(token)
    .digest("hex");
}

function parseDuration(value: string): number {
  const match = /^(\d+)(s|m|h|d)$/.exec(value);

  if (!match) {
    throw new Error("Invalid token duration configuration");
  }

  const amount = Number(match[1]);
  const unit = match[2];

  const multipliers: Record<string, number> = {
    s: 1,
    m: 60,
    h: 3600,
    d: 86400
  };

  if (!unit || multipliers[unit] === undefined) {
    throw new Error("Invalid duration unit");
  }

  return amount * multipliers[unit];
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);

  const derivedKey = await deriveKey(
    password,
    salt,
    {
      N: 16384,
      r: 8,
      p: 1
    }
  );

  return [
    "scrypt",
    "16384",
    "8",
    "1",
    salt.toString("hex"),
    derivedKey.toString("hex")
  ].join("$");
}

async function verifyPassword(
  password: string,
  storedHash: string
): Promise<boolean> {
  try {
    const parts = storedHash.split("$");

    if (parts.length !== 6 || parts[0] !== "scrypt") {
      return false;
    }

    const N = Number(parts[1]);
    const r = Number(parts[2]);
    const p = Number(parts[3]);

    if (N !== 16384 || r !== 8 || p !== 1) {
      return false;
    }

    const saltHex = parts[4];
    const expectedHex = parts[5];

    if (!saltHex || !expectedHex) {
      return false;
    }

    if (
      !/^[a-f0-9]{32}$/i.test(saltHex) ||
      !/^[a-f0-9]{128}$/i.test(expectedHex)
    ) {
      return false;
    }

    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(expectedHex, "hex");

    if (salt.length !== 16 || expected.length !== 64) {
      return false;
    }

    const actual = await deriveKey(
      password,
      salt,
      {
        N,
        r,
        p
      }
    );

    return timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function validateEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function getClientMetadata(request: FastifyRequest) {
  return {
    ipAddress: request.ip,
    userAgent: request.headers["user-agent"] ?? null
  };
}

function unauthorized(
  reply: FastifyReply,
  code: string,
  message: string
) {
  return reply.code(401).send({
    success: false,
    error: {
      code,
      message
    }
  });
}

async function createAccessToken(
  user: AuthUser,
  sessionId: string
): Promise<string> {
  return new SignJWT({
    email: user.email,
    sid: sessionId
  })
    .setProtectedHeader({
      alg: "HS256"
    })
    .setSubject(user.id)
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(env.JWT_ACCESS_TTL)
    .sign(jwtKey);
}

async function createSession(
  user: AuthUser,
  request: FastifyRequest
) {
  const refreshToken = randomBytes(48).toString("hex");
  const refreshTokenHash = hashToken(refreshToken);

  const refreshDuration = parseDuration(env.JWT_REFRESH_TTL);

  const expiresAt = new Date(
    Date.now() + refreshDuration * 1000
  );

  const metadata = getClientMetadata(request);

  const result = await database.query<SessionRow>(
    `
      INSERT INTO auth_sessions (
        user_id,
        refresh_token_hash,
        device_name,
        ip_address,
        user_agent,
        expires_at
      )
      VALUES ($1, $2, $3, $4, $5, $6)
      RETURNING id
    `,
    [
      user.id,
      refreshTokenHash,
      "ZPDROID Client",
      metadata.ipAddress,
      metadata.userAgent,
      expiresAt
    ]
  );

  const session = result.rows[0];

  if (!session) {
    throw new Error("Failed to create authentication session");
  }

  await database.query(
    `
      INSERT INTO auth_refresh_tokens (
        session_id,
        token_hash,
        expires_at
      )
      VALUES ($1, $2, $3)
    `,
    [
      session.id,
      refreshTokenHash,
      expiresAt
    ]
  );

  const accessToken = await createAccessToken(
    user,
    session.id
  );

  return {
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    expiresIn: parseDuration(env.JWT_ACCESS_TTL),
    refreshExpiresAt: expiresAt.toISOString()
  };
}

export async function authenticate(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authorization = request.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    unauthorized(
      reply,
      "AUTHENTICATION_REQUIRED",
      "Token autentikasi diperlukan"
    );
    return;
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    unauthorized(
      reply,
      "INVALID_TOKEN",
      "Token tidak valid"
    );
    return;
  }

  let userId: string;
  let email: string;
  let sessionId: string;

  try {
    const verified = await jwtVerify(token, jwtKey, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      algorithms: ["HS256"]
    });

    const payload = verified.payload;

    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.sid !== "string"
    ) {
      throw new Error("Invalid token claims");
    }

    userId = payload.sub;
    email = payload.email;
    sessionId = payload.sid;
  } catch {
    unauthorized(
      reply,
      "INVALID_OR_EXPIRED_TOKEN",
      "Token tidak valid atau sudah berakhir"
    );
    return;
  }

  const sessionResult = await database.query<SessionRow>(
    `
      SELECT id
      FROM auth_sessions
      WHERE id = $1
        AND user_id = $2
        AND revoked_at IS NULL
        AND expires_at > NOW()
    `,
    [
      sessionId,
      userId
    ]
  );

  if (sessionResult.rowCount !== 1) {
    unauthorized(
      reply,
      "SESSION_EXPIRED",
      "Sesi tidak aktif atau sudah berakhir"
    );
    return;
  }

  const userResult = await database.query<AuthUser>(
    `
      SELECT id, email
      FROM users
      WHERE id = $1
        AND is_active = TRUE
    `,
    [userId]
  );

  const user = userResult.rows[0];

  if (!user) {
    unauthorized(
      reply,
      "USER_INACTIVE",
      "Pengguna tidak aktif atau tidak ditemukan"
    );
    return;
  }

  request.authUser = {
    id: user.id,
    email: user.email
  };

  request.authSessionId = sessionId;
}

export async function registerAuthenticationRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/auth`;

  // REGISTER
  app.post<{ Body: RegisterBody }>(
    `${prefix}/register`,
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const email = normalizeEmail(
        String(request.body?.email ?? "")
      );

      const password = String(
        request.body?.password ?? ""
      );

      const displayName = String(
        request.body?.displayName ?? ""
      ).trim();

      if (!validateEmail(email) || email.length > 255) {
        return reply.code(400).send({
          success: false,
          error: {
            code: "INVALID_EMAIL",
            message: "Format email tidak valid"
          }
        });
      }

      if (
        password.length < PASSWORD_MIN_LENGTH ||
        password.length > PASSWORD_MAX_LENGTH
      ) {
        return reply.code(400).send({
          success: false,
          error: {
            code: "INVALID_PASSWORD",
            message: "Password harus memiliki 10 sampai 128 karakter"
          }
        });
      }

      if (displayName.length > 120) {
        return reply.code(400).send({
          success: false,
          error: {
            code: "INVALID_DISPLAY_NAME",
            message: "Nama maksimal 120 karakter"
          }
        });
      }

      const passwordHash = await hashPassword(password);
      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const userResult = await client.query<AuthUser>(
          `
            INSERT INTO users (
              email,
              password_hash,
              display_name
            )
            VALUES ($1, $2, $3)
            RETURNING id, email
          `,
          [
            email,
            passwordHash,
            displayName || null
          ]
        );

        const user = userResult.rows[0];

        if (!user) {
          throw new Error("Failed to create user");
        }

        const refreshToken = randomBytes(48).toString("hex");
        const refreshTokenHash = hashToken(refreshToken);

        const expiresAt = new Date(
          Date.now() +
          parseDuration(env.JWT_REFRESH_TTL) * 1000
        );

        const metadata = getClientMetadata(request);

        const sessionResult = await client.query<SessionRow>(
          `
            INSERT INTO auth_sessions (
              user_id,
              refresh_token_hash,
              device_name,
              ip_address,
              user_agent,
              expires_at
            )
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING id
          `,
          [
            user.id,
            refreshTokenHash,
            "ZPDROID Client",
            metadata.ipAddress,
            metadata.userAgent,
            expiresAt
          ]
        );

        const createdSession = sessionResult.rows[0];

        if (!createdSession) {
          throw new Error(
            "Failed to create authentication session"
          );
        }

        await client.query(
          `
            INSERT INTO auth_refresh_tokens (
              session_id,
              token_hash,
              expires_at
            )
            VALUES ($1, $2, $3)
          `,
          [
            createdSession.id,
            refreshTokenHash,
            expiresAt
          ]
        );

        await client.query(
          `
            INSERT INTO login_history (
              user_id,
              email_attempted,
              ip_address,
              user_agent,
              login_status
            )
            VALUES ($1, $2, $3, $4, 'success')
          `,
          [
            user.id,
            email,
            metadata.ipAddress,
            metadata.userAgent
          ]
        );

        await client.query("COMMIT");

        const accessToken = await createAccessToken(
          user,
          createdSession.id
        );

        return reply.code(201).send({
          success: true,
          data: {
            user,
            accessToken,
            refreshToken,
            tokenType: "Bearer",
            expiresIn: parseDuration(env.JWT_ACCESS_TTL),
            refreshExpiresAt: expiresAt.toISOString()
          }
        });
      } catch (error) {
        await client.query("ROLLBACK");

        const code = (error as { code?: string }).code;

        if (code === "23505") {
          return reply.code(409).send({
            success: false,
            error: {
              code: "EMAIL_ALREADY_REGISTERED",
              message: "Email sudah terdaftar"
            }
          });
        }

        throw error;
      } finally {
        client.release();
      }
    }
  );

  // LOGIN
  app.post<{ Body: LoginBody }>(
    `${prefix}/login`,
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const email = normalizeEmail(
        String(request.body?.email ?? "")
      );

      const password = String(
        request.body?.password ?? ""
      );

      const metadata = getClientMetadata(request);

      if (
        !validateEmail(email) ||
        email.length > 255 ||
        password.length > PASSWORD_MAX_LENGTH
      ) {
        return reply.code(400).send({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS_FORMAT",
            message: "Format email atau password tidak valid"
          }
        });
      }

      const userResult = await database.query<LoginUserRow>(
        `
          SELECT id, email, password_hash
          FROM users
          WHERE email = $1
            AND is_active = TRUE
          LIMIT 1
        `,
        [email]
      );

      const user = userResult.rows[0];

      if (!user) {
        await database.query(
          `
            INSERT INTO login_history (
              user_id,
              email_attempted,
              ip_address,
              user_agent,
              login_status,
              failure_reason
            )
            VALUES (NULL, $1, $2, $3, 'failed', $4)
          `,
          [
            email,
            metadata.ipAddress,
            metadata.userAgent,
            "invalid_credentials"
          ]
        );

        return reply.code(401).send({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Email atau password salah"
          }
        });
      }

      const passwordValid = await verifyPassword(
        password,
        user.password_hash
      );

      if (!passwordValid) {
        await database.query(
          `
            INSERT INTO login_history (
              user_id,
              email_attempted,
              ip_address,
              user_agent,
              login_status,
              failure_reason
            )
            VALUES ($1, $2, $3, $4, 'failed', $5)
          `,
          [
            user.id,
            email,
            metadata.ipAddress,
            metadata.userAgent,
            "invalid_credentials"
          ]
        );

        return reply.code(401).send({
          success: false,
          error: {
            code: "INVALID_CREDENTIALS",
            message: "Email atau password salah"
          }
        });
      }

      const tokens = await createSession(
        {
          id: user.id,
          email: user.email
        },
        request
      );

      await database.query(
        `
          INSERT INTO login_history (
            user_id,
            email_attempted,
            ip_address,
            user_agent,
            login_status
          )
          VALUES ($1, $2, $3, $4, 'success')
        `,
        [
          user.id,
          email,
          metadata.ipAddress,
          metadata.userAgent
        ]
      );

      return {
        success: true,
        data: {
          user: {
            id: user.id,
            email: user.email
          },
          ...tokens
        }
      };
    }
  );

  // REFRESH TOKEN ROTATION WITH REUSE DETECTION
  app.post<{ Body: RefreshBody }>(
    `${prefix}/refresh`,
    {
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const refreshToken = String(
        request.body?.refreshToken ?? ""
      );

      if (!/^[a-f0-9]{96}$/i.test(refreshToken)) {
        return unauthorized(
          reply,
          "INVALID_REFRESH_TOKEN",
          "Refresh token tidak valid"
        );
      }

      const tokenHash = hashToken(refreshToken);
      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const sessionResult =
          await client.query<RefreshSessionRow>(
            `
              SELECT
                s.id AS session_id,
                u.id,
                u.email
              FROM auth_sessions s
              INNER JOIN users u ON u.id = s.user_id
              WHERE s.refresh_token_hash = $1
                AND s.revoked_at IS NULL
                AND s.expires_at > NOW()
                AND u.is_active = TRUE
              FOR UPDATE OF s
            `,
            [tokenHash]
          );

        const session = sessionResult.rows[0];

        if (!session) {
          const historyResult =
            await client.query<RefreshHistoryRow>(
              `
                SELECT session_id
                FROM auth_refresh_tokens
                WHERE token_hash = $1
                  AND consumed_at IS NOT NULL
                  AND expires_at > NOW()
                LIMIT 1
              `,
              [tokenHash]
            );

          const historicalToken = historyResult.rows[0];

          if (historicalToken) {
            await client.query(
              `
                UPDATE auth_sessions
                SET
                  revoked_at = NOW(),
                  revoke_reason = 'refresh_token_reuse'
                WHERE id = $1
                  AND revoked_at IS NULL
              `,
              [historicalToken.session_id]
            );

            await client.query("COMMIT");

            return unauthorized(
              reply,
              "REFRESH_TOKEN_REUSE_DETECTED",
              "Penggunaan ulang refresh token terdeteksi. Sesi telah dicabut."
            );
          }

          await client.query("ROLLBACK");

          return unauthorized(
            reply,
            "INVALID_REFRESH_TOKEN",
            "Sesi tidak valid atau sudah berakhir"
          );
        }

        const newRefreshToken = randomBytes(48).toString("hex");
        const newRefreshHash = hashToken(newRefreshToken);

        const expiresAt = new Date(
          Date.now() +
          parseDuration(env.JWT_REFRESH_TTL) * 1000
        );

        const consumedResult = await client.query(
          `
            UPDATE auth_refresh_tokens
            SET consumed_at = NOW()
            WHERE session_id = $1
              AND token_hash = $2
              AND consumed_at IS NULL
          `,
          [
            session.session_id,
            tokenHash
          ]
        );

        if (consumedResult.rowCount !== 1) {
          throw new Error(
            "Refresh token history is inconsistent"
          );
        }

        await client.query(
          `
            UPDATE auth_sessions
            SET
              refresh_token_hash = $1,
              expires_at = $2,
              last_used_at = NOW()
            WHERE id = $3
          `,
          [
            newRefreshHash,
            expiresAt,
            session.session_id
          ]
        );

        await client.query(
          `
            INSERT INTO auth_refresh_tokens (
              session_id,
              token_hash,
              expires_at
            )
            VALUES ($1, $2, $3)
          `,
          [
            session.session_id,
            newRefreshHash,
            expiresAt
          ]
        );

        await client.query("COMMIT");

        const accessToken = await createAccessToken(
          {
            id: session.id,
            email: session.email
          },
          session.session_id
        );

        return {
          success: true,
          data: {
            accessToken,
            refreshToken: newRefreshToken,
            tokenType: "Bearer",
            expiresIn: parseDuration(env.JWT_ACCESS_TTL),
            refreshExpiresAt: expiresAt.toISOString()
          }
        };
      } catch (error) {
        await client.query("ROLLBACK").catch(() => undefined);
        throw error;
      } finally {
        client.release();
      }
    }
  );

  // LOGOUT
  app.post(
    `${prefix}/logout`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const sessionId = request.authSessionId;
      const userId = request.authUser?.id;

      if (!sessionId || !userId) {
        return unauthorized(
          reply,
          "INVALID_SESSION",
          "Sesi tidak valid"
        );
      }

      await database.query(
        `
          UPDATE auth_sessions
          SET
            revoked_at = NOW(),
            revoke_reason = 'user_logout'
          WHERE id = $1
            AND user_id = $2
            AND revoked_at IS NULL
        `,
        [
          sessionId,
          userId
        ]
      );

      return {
        success: true,
        message: "Logout berhasil"
      };
    }
  );

  // CURRENT USER PROFILE
  app.get(
    `${prefix}/me`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;

      if (!userId) {
        return unauthorized(
          reply,
          "INVALID_SESSION",
          "Sesi tidak valid"
        );
      }

      const result = await database.query(
        `
          SELECT
            id,
            email,
            display_name,
            created_at,
            updated_at
          FROM users
          WHERE id = $1
            AND is_active = TRUE
        `,
        [userId]
      );

      const user = result.rows[0];

      if (!user) {
        return reply.code(404).send({
          success: false,
          error: {
            code: "USER_NOT_FOUND",
            message: "Pengguna tidak ditemukan"
          }
        });
      }

      return {
        success: true,
        data: {
          user
        }
      };
    }
  );
}
