
import { randomBytes } from "node:crypto";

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

interface DeviceParams {
  deviceId: string;
}

interface CreateDeviceBody {
  deviceName: string;
  appVersion?: string;
}

interface UpdateDeviceBody {
  deviceName: string;
}

interface DeviceRow {
  id: string;
  device_name: string;
  platform: string;
  app_version: string | null;
  is_paired: boolean;
  is_online: boolean;
  last_seen_at: Date | null;
  created_at: Date;
  updated_at: Date;
  battery_level?: number | null;
  charging?: boolean | null;
  network_type?: string | null;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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

function validateDeviceName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const name = value.trim();

  if (name.length < 2 || name.length > 120) {
    return null;
  }

  return name;
}

async function writeDeviceAudit(
  userId: string,
  deviceId: string,
  eventType: string,
  description: string
): Promise<void> {
  await database.query(
    `
      INSERT INTO security_audit_logs (
        user_id,
        device_id,
        event_type,
        event_status,
        description
      )
      VALUES ($1, $2, $3, 'success', $4)
    `,
    [
      userId,
      deviceId,
      eventType,
      description
    ]
  );
}

export async function registerDeviceRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/devices`;

  // CREATE DEVICE
  app.post<{ Body: CreateDeviceBody }>(
    prefix,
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

      const appVersion =
        typeof request.body?.appVersion === "string"
          ? request.body.appVersion.trim()
          : null;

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

      const deviceCode = randomBytes(32).toString("hex");

      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const result = await client.query<DeviceRow>(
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
            VALUES ($1, $2, $3, 'android', $4, FALSE, FALSE)
            RETURNING
              id,
              device_name,
              platform,
              app_version,
              is_paired,
              is_online,
              last_seen_at,
              created_at,
              updated_at
          `,
          [
            userId,
            deviceName,
            deviceCode,
            appVersion || null
          ]
        );

        const device = result.rows[0];

        if (!device) {
          throw new Error("Device creation failed");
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
              'device.created',
              'success',
              'Perangkat baru didaftarkan'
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
              'device.created',
              'Perangkat baru ditambahkan'
            )
          `,
          [
            userId,
            device.id
          ]
        );

        await client.query("COMMIT");

        return reply.code(201).send({
          success: true,
          data: {
            device
          }
        });
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      } finally {
        client.release();
      }
    }
  );

  // LIST USER DEVICES
  app.get(
    prefix,
    {
      preHandler: authenticate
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

      const result = await database.query<DeviceRow>(
        `
          SELECT
            d.id,
            d.device_name,
            d.platform,
            d.app_version,
            d.is_paired,
            d.is_online,
            d.last_seen_at,
            d.created_at,
            d.updated_at,
            s.battery_level,
            s.charging,
            s.network_type
          FROM devices d
          LEFT JOIN device_status s
            ON s.device_id = d.id
          WHERE d.user_id = $1
          ORDER BY d.created_at DESC
        `,
        [userId]
      );

      return {
        success: true,
        data: {
          devices: result.rows,
          total: result.rowCount ?? 0
        }
      };
    }
  );

  // GET DEVICE DETAILS
  app.get<{ Params: DeviceParams }>(
    `${prefix}/:deviceId`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { deviceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(deviceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
          )
        );
      }

      const result = await database.query<DeviceRow>(
        `
          SELECT
            d.id,
            d.device_name,
            d.platform,
            d.app_version,
            d.is_paired,
            d.is_online,
            d.last_seen_at,
            d.created_at,
            d.updated_at,
            s.battery_level,
            s.charging,
            s.network_type
          FROM devices d
          LEFT JOIN device_status s
            ON s.device_id = d.id
          WHERE d.id = $1
            AND d.user_id = $2
          LIMIT 1
        `,
        [
          deviceId,
          userId
        ]
      );

      const device = result.rows[0];

      if (!device) {
        return reply.code(404).send(
          errorResponse(
            "DEVICE_NOT_FOUND",
            "Perangkat tidak ditemukan"
          )
        );
      }

      return {
        success: true,
        data: {
          device
        }
      };
    }
  );

  // UPDATE DEVICE NAME
  app.patch<{
    Params: DeviceParams;
    Body: UpdateDeviceBody;
  }>(
    `${prefix}/:deviceId`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { deviceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(deviceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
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

      const result = await database.query<DeviceRow>(
        `
          UPDATE devices
          SET
            device_name = $1,
            updated_at = NOW()
          WHERE id = $2
            AND user_id = $3
          RETURNING
            id,
            device_name,
            platform,
            app_version,
            is_paired,
            is_online,
            last_seen_at,
            created_at,
            updated_at
        `,
        [
          deviceName,
          deviceId,
          userId
        ]
      );

      const device = result.rows[0];

      if (!device) {
        return reply.code(404).send(
          errorResponse(
            "DEVICE_NOT_FOUND",
            "Perangkat tidak ditemukan"
          )
        );
      }

      await writeDeviceAudit(
        userId,
        deviceId,
        "device.renamed",
        "Nama perangkat diperbarui"
      );

      return {
        success: true,
        data: {
          device
        }
      };
    }
  );

  // UNPAIR DEVICE
  app.post<{ Params: DeviceParams }>(
    `${prefix}/:deviceId/unpair`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { deviceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(deviceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
          )
        );
      }

      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const result = await client.query<DeviceRow>(
          `
            UPDATE devices
            SET
              is_paired = FALSE,
              is_online = FALSE,
              device_code = $1,
              updated_at = NOW()
            WHERE id = $2
              AND user_id = $3
            RETURNING
              id,
              device_name,
              platform,
              app_version,
              is_paired,
              is_online,
              last_seen_at,
              created_at,
              updated_at
          `,
          [
            randomBytes(32).toString("hex"),
            deviceId,
            userId
          ]
        );

        const device = result.rows[0];

        if (!device) {
          await client.query("ROLLBACK");

          return reply.code(404).send(
            errorResponse(
              "DEVICE_NOT_FOUND",
              "Perangkat tidak ditemukan"
            )
          );
        }

        // REVOKE DEVICE CREDENTIALS
        await client.query(
          `
            UPDATE device_credentials
            SET
              revoked_at = NOW(),
              revoked_reason = 'device_unpaired',
              updated_at = NOW()
            WHERE device_id = $1
              AND revoked_at IS NULL
          `,
          [deviceId]
        );

        // DISCONNECT DEVICE CONNECTIONS
        await client.query(
          `
            UPDATE device_connections
            SET
              connection_status = 'disconnected',
              disconnected_at = NOW(),
              disconnect_reason = 'device_unpaired'
            WHERE device_id = $1
              AND connection_status = 'connected'
          `,
          [deviceId]
        );

        // SECURITY AUDIT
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
              'device.unpaired',
              'success',
              'Perangkat dilepas dari akun'
            )
          `,
          [
            userId,
            deviceId
          ]
        );

        // ACTIVITY LOG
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
              'device.unpaired',
              'Perangkat dilepas dari akun'
            )
          `,
          [
            userId,
            deviceId
          ]
        );

        await client.query("COMMIT");

        return {
          success: true,
          message: "Perangkat berhasil dilepas",
          data: {
            device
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
}
