
import {
  createHash,
  randomBytes,
  randomInt
} from "node:crypto";

import type {
  FastifyInstance
} from "fastify";

import {
  authenticate
} from "../authentication/authentication.js";

import {
  database
} from "../../config/database.js";

import {
  env
} from "../../config/env.js";

interface CreatePairingBody {
  deviceName: string;
}

interface ClaimPairingBody {
  code: string;
  deviceName: string;
  appVersion?: string;
}

interface PairingParams {
  pairingId: string;
}

interface PairingSessionRow {
  id: string;
  user_id: string;
  device_id: string | null;
  status: string;
  expires_at: Date;
  created_at: Date;
  approved_at: Date | null;
}

interface DeviceRow {
  id: string;
  device_name: string;
  platform: string;
  app_version: string | null;
  is_paired: boolean;
  is_online: boolean;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const PAIRING_CODE_LENGTH = 8;
const PAIRING_EXPIRY_MINUTES = 5;

function hashCode(value: string): string {
  return createHash("sha256")
    .update(value)
    .digest("hex");
}

function generatePairingCode(): string {
  return randomInt(0, 100_000_000)
    .toString()
    .padStart(PAIRING_CODE_LENGTH, "0");
}

function generateDeviceCode(): string {
  return randomBytes(32).toString("hex");
}

function generateClaimToken(): string {
  return randomBytes(32).toString("hex");
}

function validateDeviceName(
  value: unknown
): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const name = value.trim();

  if (name.length < 2 || name.length > 120) {
    return null;
  }

  return name;
}

function errorResponse(
  code: string,
  message: string
) {
  return {
    success: false,
    error: {
      code,
      message
    }
  };
}

export async function registerPairingRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/pairing`;

  // =====================================================
  // CREATE PAIRING SESSION
  // ZPDROID: membuat kode pairing sementara
  // =====================================================

  app.post<{ Body: CreatePairingBody }>(
    `${prefix}/sessions`,
    {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const userId = request.authUser?.id;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      const deviceName = validateDeviceName(
        request.body?.deviceName
      );

      if (!deviceName) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_NAME",
            "Nama perangkat harus berisi 2 sampai 120 karakter"
          )
        );
      }

      const code = generatePairingCode();
      const codeHash = hashCode(code);

      const result =
        await database.query<PairingSessionRow>(
          `
            INSERT INTO pairing_sessions (
              user_id,
              code_hash,
              status,
              expires_at
            )
            VALUES (
              $1,
              $2,
              'pending',
              NOW() + INTERVAL '${PAIRING_EXPIRY_MINUTES} minutes'
            )
            RETURNING
              id,
              user_id,
              device_id,
              status,
              expires_at,
              created_at,
              approved_at
          `,
          [
            userId,
            codeHash
          ]
        );

      const session = result.rows[0];

      if (!session) {
        throw new Error(
          "Failed to create pairing session"
        );
      }

      await database.query(
        `
          INSERT INTO activity_logs (
            user_id,
            event_type,
            description,
            metadata
          )
          VALUES (
            $1,
            'pairing.created',
            'Kode pairing baru dibuat',
            $2::jsonb
          )
        `,
        [
          userId,
          JSON.stringify({
            pairingSessionId: session.id,
            deviceName
          })
        ]
      );

      return reply.code(201).send({
        success: true,
        data: {
          pairingSessionId: session.id,
          pairingCode: code,
          deviceName,
          status: session.status,
          expiresAt: session.expires_at,
          expiresInSeconds:
            PAIRING_EXPIRY_MINUTES * 60
        }
      });
    }
  );

  // =====================================================
  // CLAIM PAIRING CODE
  // ZCDROID: meminta pairing menggunakan kode
  // Claim token hanya dikirim satu kali kepada Child.
  // =====================================================

  app.post<{ Body: ClaimPairingBody }>(
    `${prefix}/claim`,
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const code = String(
        request.body?.code ?? ""
      ).trim();

      const deviceName = validateDeviceName(
        request.body?.deviceName
      );

      const appVersion =
        typeof request.body?.appVersion === "string"
          ? request.body.appVersion.trim()
          : null;

      if (
        !new RegExp(
          `^[0-9]{${PAIRING_CODE_LENGTH}}$`
        ).test(code)
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_PAIRING_CODE",
            "Kode pairing harus terdiri dari 8 angka"
          )
        );
      }

      if (!deviceName) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_NAME",
            "Nama perangkat harus berisi 2 sampai 120 karakter"
          )
        );
      }

      if (
        appVersion !== null &&
        appVersion.length > 40
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_APP_VERSION",
            "Versi aplikasi maksimal 40 karakter"
          )
        );
      }

      const claimToken = generateClaimToken();
      const claimTokenHash = hashCode(claimToken);

      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const sessionResult =
          await client.query<PairingSessionRow>(
            `
              SELECT
                id,
                user_id,
                device_id,
                status,
                expires_at,
                created_at,
                approved_at
              FROM pairing_sessions
              WHERE code_hash = $1
              ORDER BY created_at DESC
              LIMIT 1
              FOR UPDATE
            `,
            [hashCode(code)]
          );

        const session = sessionResult.rows[0];

        if (!session) {
          await client.query("ROLLBACK");

          return reply.code(404).send(
            errorResponse(
              "PAIRING_CODE_NOT_FOUND",
              "Kode pairing tidak ditemukan"
            )
          );
        }

        if (session.status !== "pending") {
          await client.query("ROLLBACK");

          return reply.code(409).send(
            errorResponse(
              "PAIRING_SESSION_NOT_AVAILABLE",
              "Sesi pairing tidak tersedia"
            )
          );
        }

        if (
          session.expires_at.getTime() <= Date.now()
        ) {
          await client.query(
            `
              UPDATE pairing_sessions
              SET status = 'expired'
              WHERE id = $1
                AND status = 'pending'
            `,
            [session.id]
          );

          await client.query("COMMIT");

          return reply.code(410).send(
            errorResponse(
              "PAIRING_CODE_EXPIRED",
              "Kode pairing sudah kedaluwarsa"
            )
          );
        }

        if (session.device_id) {
          await client.query("ROLLBACK");

          return reply.code(409).send(
            errorResponse(
              "PAIRING_ALREADY_CLAIMED",
              "Kode pairing sudah digunakan"
            )
          );
        }

        const deviceResult =
          await client.query<DeviceRow>(
            `
              INSERT INTO devices (
                user_id,
                device_name,
                device_code,
                platform,
                app_version,
                is_paired,
                is_online
              )
              VALUES (
                $1,
                $2,
                $3,
                'android',
                $4,
                FALSE,
                FALSE
              )
              RETURNING
                id,
                device_name,
                platform,
                app_version,
                is_paired,
                is_online
            `,
            [
              session.user_id,
              deviceName,
              generateDeviceCode(),
              appVersion || null
            ]
          );

        const device = deviceResult.rows[0];

        if (!device) {
          throw new Error(
            "Failed to create pairing device"
          );
        }

        await client.query(
          `
            UPDATE pairing_sessions
            SET claim_token_hash = $1
            WHERE id = $2
              AND status = 'pending'
              AND device_id IS NULL
          `,
          [
            claimTokenHash,
            session.id
          ]
        );

        await client.query(
          `
            UPDATE pairing_sessions
            SET device_id = $1
            WHERE id = $2
              AND status = 'pending'
              AND device_id IS NULL
          `,
          [
            device.id,
            session.id
          ]
        );

        await client.query(
          `
            INSERT INTO security_audit_logs (
              user_id,
              device_id,
              event_type,
              event_status,
              description
            )
            VALUES (
              $1,
              $2,
              'device.pairing_requested',
              'success',
              'Perangkat meminta persetujuan pairing'
            )
          `,
          [
            session.user_id,
            device.id
          ]
        );

        await client.query(
          `
            INSERT INTO activity_logs (
              user_id,
              device_id,
              event_type,
              description,
              metadata
            )
            VALUES (
              $1,
              $2,
              'device.pairing_requested',
              'Perangkat meminta persetujuan pairing',
              $3::jsonb
            )
          `,
          [
            session.user_id,
            device.id,
            JSON.stringify({
              pairingSessionId: session.id,
              appVersion
            })
          ]
        );

        await client.query("COMMIT");

        return reply.code(202).send({
          success: true,
          message:
            "Permintaan pairing berhasil dikirim. Menunggu persetujuan pemilik akun.",
          data: {
            pairingSessionId: session.id,
            claimToken,
            device: {
              id: device.id,
              deviceName: device.device_name,
              platform: device.platform,
              appVersion: device.app_version
            },
            status: "pending"
          }
        });
      } catch (error) {
        await client.query("ROLLBACK").catch(
          () => undefined
        );

        throw error;
      } finally {
        client.release();
      }
    }
  );

  // =====================================================
  // GET PAIRING SESSION
  // ZPDROID: melihat status permintaan pairing
  // =====================================================

  app.get<{ Params: PairingParams }>(
    `${prefix}/sessions/:pairingId`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { pairingId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(pairingId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_PAIRING_ID",
            "ID pairing tidak valid"
          )
        );
      }

      const result =
        await database.query<
          PairingSessionRow & {
            device_name: string | null;
          }
        >(
          `
            SELECT
              p.id,
              p.user_id,
              p.device_id,
              p.status,
              p.expires_at,
              p.created_at,
              p.approved_at,
              d.device_name
            FROM pairing_sessions p
            LEFT JOIN devices d
              ON d.id = p.device_id
            WHERE p.id = $1
              AND p.user_id = $2
            LIMIT 1
          `,
          [
            pairingId,
            userId
          ]
        );

      const session = result.rows[0];

      if (!session) {
        return reply.code(404).send(
          errorResponse(
            "PAIRING_SESSION_NOT_FOUND",
            "Sesi pairing tidak ditemukan"
          )
        );
      }

      if (
        session.status === "pending" &&
        session.expires_at.getTime() <= Date.now()
      ) {
        await database.query(
          `
            UPDATE pairing_sessions
            SET status = 'expired'
            WHERE id = $1
              AND user_id = $2
              AND status = 'pending'
          `,
          [
            pairingId,
            userId
          ]
        );

        session.status = "expired";
      }

      return {
        success: true,
        data: {
          pairingSessionId: session.id,
          status: session.status,
          device: session.device_id
            ? {
                id: session.device_id,
                deviceName: session.device_name
              }
            : null,
          expiresAt: session.expires_at,
          approvedAt: session.approved_at
        }
      };
    }
  );

  // =====================================================
  // APPROVE PAIRING
  // ZPDROID: persetujuan eksplisit pemilik akun
  // =====================================================

  app.post<{ Params: PairingParams }>(
    `${prefix}/sessions/:pairingId/approve`,
    {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 10,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { pairingId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(pairingId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_PAIRING_ID",
            "ID pairing tidak valid"
          )
        );
      }

      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const result =
          await client.query<PairingSessionRow>(
            `
              SELECT
                id,
                user_id,
                device_id,
                status,
                expires_at,
                created_at,
                approved_at
              FROM pairing_sessions
              WHERE id = $1
                AND user_id = $2
              FOR UPDATE
            `,
            [
              pairingId,
              userId
            ]
          );

        const session = result.rows[0];

        if (!session) {
          await client.query("ROLLBACK");

          return reply.code(404).send(
            errorResponse(
              "PAIRING_SESSION_NOT_FOUND",
              "Sesi pairing tidak ditemukan"
            )
          );
        }

        if (session.status !== "pending") {
          await client.query("ROLLBACK");

          return reply.code(409).send(
            errorResponse(
              "PAIRING_SESSION_NOT_PENDING",
              "Sesi pairing tidak lagi menunggu persetujuan"
            )
          );
        }

        if (
          session.expires_at.getTime() <= Date.now()
        ) {
          await client.query(
            `
              UPDATE pairing_sessions
              SET status = 'expired'
              WHERE id = $1
            `,
            [pairingId]
          );

          await client.query("COMMIT");

          return reply.code(410).send(
            errorResponse(
              "PAIRING_SESSION_EXPIRED",
              "Sesi pairing sudah kedaluwarsa"
            )
          );
        }

        if (!session.device_id) {
          await client.query("ROLLBACK");

          return reply.code(409).send(
            errorResponse(
              "PAIRING_NOT_CLAIMED",
              "Belum ada perangkat yang meminta pairing"
            )
          );
        }

        const deviceResult =
          await client.query<DeviceRow>(
            `
              UPDATE devices
              SET
                is_paired = TRUE,
                updated_at = NOW()
              WHERE id = $1
                AND user_id = $2
              RETURNING
                id,
                device_name,
                platform,
                app_version,
                is_paired,
                is_online
            `,
            [
              session.device_id,
              userId
            ]
          );

        const device = deviceResult.rows[0];

        if (!device) {
          throw new Error(
            "Pairing device could not be found"
          );
        }

        await client.query(
          `
            UPDATE pairing_sessions
            SET
              status = 'approved',
              approved_at = NOW()
            WHERE id = $1
              AND user_id = $2
          `,
          [
            pairingId,
            userId
          ]
        );

        await client.query(
          `
            INSERT INTO security_audit_logs (
              user_id,
              device_id,
              event_type,
              event_status,
              description
            )
            VALUES (
              $1,
              $2,
              'device.pairing_approved',
              'success',
              'Pemilik akun menyetujui pairing perangkat'
            )
          `,
          [
            userId,
            device.id
          ]
        );

        await client.query(
          `
            INSERT INTO activity_logs (
              user_id,
              device_id,
              event_type,
              description
            )
            VALUES (
              $1,
              $2,
              'device.pairing_approved',
              'Perangkat berhasil dipasangkan'
            )
          `,
          [
            userId,
            device.id
          ]
        );

        await client.query("COMMIT");

        return {
          success: true,
          message: "Pairing berhasil disetujui",
          data: {
            pairingSessionId: pairingId,
            status: "approved",
            device: {
              id: device.id,
              deviceName: device.device_name,
              platform: device.platform,
              appVersion: device.app_version,
              isPaired: device.is_paired
            }
          }
        };
      } catch (error) {
        await client.query("ROLLBACK").catch(
          () => undefined
        );

        throw error;
      } finally {
        client.release();
      }
    }
  );

  // =====================================================
  // CANCEL PAIRING
  // ZPDROID: membatalkan sesi pairing
  // =====================================================

  app.post<{ Params: PairingParams }>(
    `${prefix}/sessions/:pairingId/cancel`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { pairingId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(pairingId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_PAIRING_ID",
            "ID pairing tidak valid"
          )
        );
      }

      const result = await database.query(
        `
          UPDATE pairing_sessions
          SET status = 'cancelled'
          WHERE id = $1
            AND user_id = $2
            AND status = 'pending'
          RETURNING id
        `,
        [
          pairingId,
          userId
        ]
      );

      if (result.rowCount !== 1) {
        return reply.code(404).send(
          errorResponse(
            "PAIRING_SESSION_NOT_FOUND",
            "Sesi pairing tidak ditemukan atau sudah selesai"
          )
        );
      }

      await database.query(
        `
          INSERT INTO activity_logs (
            user_id,
            event_type,
            description,
            metadata
          )
          VALUES (
            $1,
            'pairing.cancelled',
            'Sesi pairing dibatalkan',
            $2::jsonb
          )
        `,
        [
          userId,
          JSON.stringify({
            pairingSessionId: pairingId
          })
        ]
      );

      return {
        success: true,
        message: "Sesi pairing berhasil dibatalkan"
      };
    }
  );

  // =====================================================
  // EXCHANGE CLAIM TOKEN FOR DEVICE CREDENTIAL
  // ZCDROID: mengambil kredensial setelah disetujui
  // Kredensial hanya dapat diterbitkan satu kali.
  // =====================================================

  app.post<{
    Body: {
      claimToken: string;
    };
  }>(
    `${prefix}/credential`,
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const claimToken = request.body?.claimToken;

      if (
        typeof claimToken !== "string" ||
        !/^[a-f0-9]{64}$/i.test(claimToken)
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_CLAIM_TOKEN",
            "Token klaim tidak valid"
          )
        );
      }

      const claimTokenHash = hashCode(claimToken);
      const deviceCredential = generateDeviceCode();
      const credentialHash = hashCode(deviceCredential);

      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const result =
          await client.query<{
            id: string;
            user_id: string;
            device_id: string | null;
            status: string;
            expires_at: Date;
            credential_issued_at: Date | null;
          }>(
            `
              SELECT
                id,
                user_id,
                device_id,
                status,
                expires_at,
                credential_issued_at
              FROM pairing_sessions
              WHERE claim_token_hash = $1
              FOR UPDATE
            `,
            [claimTokenHash]
          );

        const session = result.rows[0];

        if (!session) {
          await client.query("ROLLBACK");

          return reply.code(401).send(
            errorResponse(
              "CLAIM_TOKEN_NOT_FOUND",
              "Token klaim tidak ditemukan"
            )
          );
        }

        if (session.status !== "approved") {
          await client.query("ROLLBACK");

          return reply.code(403).send(
            errorResponse(
              "PAIRING_NOT_APPROVED",
              "Pemilik akun belum menyetujui pairing"
            )
          );
        }

        if (
          session.expires_at.getTime() <= Date.now()
        ) {
          await client.query("ROLLBACK");

          return reply.code(410).send(
            errorResponse(
              "CLAIM_TOKEN_EXPIRED",
              "Token klaim sudah kedaluwarsa"
            )
          );
        }

        if (
          !session.device_id ||
          session.credential_issued_at
        ) {
          await client.query("ROLLBACK");

          return reply.code(409).send(
            errorResponse(
              "CREDENTIAL_ALREADY_ISSUED",
              "Kredensial sudah diterbitkan atau sesi tidak valid"
            )
          );
        }

        const deviceResult = await client.query(
          `
            SELECT id
            FROM devices
            WHERE id = $1
              AND user_id = $2
              AND is_paired = TRUE
            FOR UPDATE
          `,
          [
            session.device_id,
            session.user_id
          ]
        );

        if (deviceResult.rowCount !== 1) {
          await client.query("ROLLBACK");

          return reply.code(403).send(
            errorResponse(
              "DEVICE_NOT_APPROVED",
              "Perangkat belum disetujui"
            )
          );
        }

        await client.query(
          `
            INSERT INTO device_credentials (
              device_id,
              credential_hash
            )
            VALUES ($1, $2)
          `,
          [
            session.device_id,
            credentialHash
          ]
        );

        const updateResult = await client.query(
          `
            UPDATE pairing_sessions
            SET credential_issued_at = NOW()
            WHERE id = $1
              AND credential_issued_at IS NULL
          `,
          [session.id]
        );

        if (updateResult.rowCount !== 1) {
          throw new Error(
            "Device credential issuance state changed unexpectedly"
          );
        }

        await client.query(
          `
            INSERT INTO security_audit_logs (
              user_id,
              device_id,
              event_type,
              event_status,
              description
            )
            VALUES (
              $1,
              $2,
              'device.credential_issued',
              'success',
              'Kredensial autentikasi perangkat diterbitkan'
            )
          `,
          [
            session.user_id,
            session.device_id
          ]
        );

        await client.query("COMMIT");

        return reply.code(200).send({
          success: true,
          data: {
            deviceId: session.device_id,
            deviceCredential,
            credentialType: "Bearer"
          }
        });
      } catch (error) {
        await client.query("ROLLBACK").catch(
          () => undefined
        );

        throw error;
      } finally {
        client.release();
      }
    }
  );
}
