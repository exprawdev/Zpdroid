
import {
  createHash,
  randomBytes,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";

import { promisify } from "node:util";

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

const scrypt = promisify(scryptCallback);
const jwtKey = new TextEncoder().encode(env.JWT_SECRET);

const PASSWORD_MIN_LENGTH = 10;
const PASSWORD_MAX_LENGTH = 128;

interface AuthUser {
  id: string;
  email: string;
}

interface AuthClaims {
  sub: string;
  email: string;
  sid: string;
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

interface AuthRequest extends FastifyRequest {
  authUser?: AuthUser;
  authSessionId?: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authUser?: AuthUser;
    authSessionId?: string;
  }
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

  const multiplier: Record<string, number> = {
    s: 1,
    m: 60,
    h: 3600,
    d: 86400
  };

  return amount * (multiplier[unit] ?? 1);
}

async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);

  const derivedKey = (await scrypt(
    password,
    salt,
    64,
    {
      N: 16384,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024
    }
  )) as Buffer;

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

    if (
      N !== 16384 ||
      r !== 8 ||
      p !== 1
    ) {
      return false;
    }

    const salt = Buffer.from(parts[4], "hex");
    const expected = Buffer.from(parts[5], "hex");

    if (salt.length !== 16 || expected.length !== 64) {
      return false;
    }

    const actual = (await scrypt(
      password,
      salt,
      64,
      {
        N,
        r,
        p,
        maxmem: 64 * 1024 * 1024
      }
    )) as Buffer;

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

async function createAccessToken(
  user: AuthUser,
  sessionId: string
): Promise<string> {
  return new SignJWT({
    email: user.email,
    sid: sessionId
  })
    .setProtectedHeader({ alg: "HS256" })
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

  const result = await database.query<{ id: string }>(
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

  const sessionId = result.rows[0].id;

  const accessToken = await createAccessToken(
    user,
    sessionId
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
  request: AuthRequest,
  reply: FastifyReply
): Promise<void> {
  const authorization = request.headers.authorization;

  if (!authorization?.startsWith("Bearer ")) {
    reply.code(401).send({
      success: false,
      error: {
        code: "AUTHENTICATION_REQUIRED",
        message: "Token autentikasi diperlukan"
      }
    });
    return;
  }

  const token = authorization.slice(7).trim();

  if (!token) {
    reply.code(401).send({
      success: false,
      error: {
        code: "INVALID_TOKEN",
        message: "Token tidak valid"
      }
    });
    return;
  }

  try {
    const { payload } = await jwtVerify(token, jwtKey, {
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
      algorithms: ["HS256"]
    });

    if (
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.sid !== "string"
    ) {
      throw new Error("Invalid token claims");
    }

    const session = await database.query(
      `
        SELECT id
        FROM auth_sessions
        WHERE id = $1
          AND user_id = $2
          AND revoked_at IS NULL
          AND expires_at > NOW()
      `,
      [payload.sid, payload.sub]
    );

    if (session.rowCount !== 1) {
      throw new Error("Session is no longer active");
    }

    const user = await database.query<AuthUser>(
      `
        SELECT id, email
        FROM users
        WHERE id = $1
          AND is_active = TRUE
      `,
      [payload.sub]
    );

    if (user.rowCount !== 1) {
      throw new Error("User is no longer active");
    }

    request.authUser = user.rows[0];
    request.authSessionId = payload.sid;
  } catch {
    reply.code(401).send({
      success: false,
      error: {
        code: "INVALID_OR_EXPIRED_TOKEN",
        message: "Sesi tidak valid atau sudah berakhir"
      }
    });
  }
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

        const refreshToken = randomBytes(48).toString("hex");
        const refreshTokenHash = hashToken(refreshToken);

        const expiresAt = new Date(
          Date.now() +
          parseDuration(env.JWT_REFRESH_TTL) * 1000
        );

        const metadata = getClientMetadata(request);

        const sessionResult = await client.query<{ id: string }>(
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
          sessionResult.rows[0].id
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

      const userResult = await database.query<
        AuthUser & { password_hash: string }
      >(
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

      const passwordValid = user
        ? await verifyPassword(password, user.password_hash)
        : false;

      if (!user || !passwordValid) {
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
            user?.id ?? null,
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

  // REFRESH TOKEN ROTATION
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
        return reply.code(401).send({
          success: false,
          error: {
            code: "INVALID_REFRESH_TOKEN",
            message: "Refresh token tidak valid"
          }
        });
      }

      const tokenHash = hashToken(refreshToken);
      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const sessionResult = await client.query<
          AuthUser & { session_id: string }
        >(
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
          await client.query("ROLLBACK");

          return reply.code(401).send({
            success: false,
            error: {
              code: "INVALID_REFRESH_TOKEN",
              message: "Sesi tidak valid atau sudah berakhir"
            }
          });
        }

        const newRefreshToken = randomBytes(48).toString("hex");
        const newRefreshHash = hashToken(newRefreshToken);

        const expiresAt = new Date(
          Date.now() +
          parseDuration(env.JWT_REFRESH_TTL) * 1000
        );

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
        await client.query("ROLLBACK");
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
      const authRequest = request as AuthRequest;

      if (!authRequest.authSessionId) {
        return reply.code(401).send({
          success: false,
          error: {
            code: "INVALID_SESSION",
            message: "Sesi tidak valid"
          }
        });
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
          authRequest.authSessionId,
          authRequest.authUser?.id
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
      const authRequest = request as AuthRequest;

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
        [authRequest.authUser?.id]
      );

      if (result.rowCount !== 1) {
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
          user: result.rows[0]
        }
      };
    }
  );
}
