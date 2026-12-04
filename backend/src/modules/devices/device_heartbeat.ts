
import type { FastifyInstance } from "fastify";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

import {
  authenticateDevice
} from "./device_authentication.js";

interface HeartbeatBody {
  batteryLevel?: number | null;
  isCharging?: boolean | null;
  networkType?: string | null;
  appVersion?: string | null;
  osVersion?: string | null;
  signalStrength?: number | null;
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

function validateOptionalString(
  value: unknown,
  maxLength: number
): boolean {
  return (
    value === undefined ||
    value === null ||
    (
      typeof value === "string" &&
      value.trim().length <= maxLength
    )
  );
}

function validateOptionalInteger(
  value: unknown,
  min: number,
  max: number
): boolean {
  return (
    value === undefined ||
    value === null ||
    (
      Number.isInteger(value) &&
      typeof value === "number" &&
      value >= min &&
      value <= max
    )
  );
}

export async function registerDeviceHeartbeatRoutes(
  app: FastifyInstance
): Promise<void> {
  app.post<{ Body: HeartbeatBody }>(
    `${env.API_PREFIX}/device/heartbeat`,
    {
      preHandler: authenticateDevice,
      config: {
        rateLimit: {
          max: 60,
          timeWindow: "1 minute"
        }
      }
    },
    async (request, reply) => {
      const device = request.authDevice;

      if (!device) {
        return reply.code(401).send(
          errorResponse(
            "DEVICE_AUTHENTICATION_REQUIRED",
            "Autentikasi perangkat diperlukan"
          )
        );
      }

      const body = request.body ?? {};

      if (
        !validateOptionalInteger(
          body.batteryLevel,
          0,
          100
        ) ||
        !validateOptionalInteger(
          body.signalStrength,
          -200,
          0
        ) ||
        !validateOptionalString(
          body.networkType,
          30
        ) ||
        !validateOptionalString(
          body.appVersion,
          40
        ) ||
        !validateOptionalString(
          body.osVersion,
          80
        ) ||
        (
          body.isCharging !== undefined &&
          body.isCharging !== null &&
          typeof body.isCharging !== "boolean"
        )
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_HEARTBEAT_DATA",
            "Data heartbeat tidak valid"
          )
        );
      }

      const batteryLevel =
        body.batteryLevel ?? null;

      const isCharging =
        body.isCharging ?? null;

      const networkType =
        body.networkType?.trim() || null;

      const appVersion =
        body.appVersion?.trim() || null;

      const osVersion =
        body.osVersion?.trim() || null;

      const signalStrength =
        body.signalStrength ?? null;

      const client = await database.connect();

      try {
        await client.query("BEGIN");

        const deviceResult = await client.query(
          `
            UPDATE devices
            SET
              is_online = TRUE,
              last_seen_at = NOW(),
              app_version = COALESCE($1, app_version),
              updated_at = NOW()
            WHERE id = $2
              AND user_id = $3
              AND is_paired = TRUE
          `,
          [
            appVersion,
            device.id,
            device.userId
          ]
        );

        if (deviceResult.rowCount !== 1) {
          await client.query("ROLLBACK");

          return reply.code(401).send(
            errorResponse(
              "DEVICE_NOT_PAIRED",
              "Perangkat tidak lagi terhubung dengan akun"
            )
          );
        }

        await client.query(
          `
            INSERT INTO device_status (
              device_id,
              battery_level,
              charging,
              network_type,
              app_version,
              last_updated_at
            )
            VALUES ($1, $2, $3, $4, $5, NOW())
            ON CONFLICT (device_id)
            DO UPDATE SET
              battery_level = COALESCE(
                EXCLUDED.battery_level,
                device_status.battery_level
              ),
              charging = COALESCE(
                EXCLUDED.charging,
                device_status.charging
              ),
              network_type = COALESCE(
                EXCLUDED.network_type,
                device_status.network_type
              ),
              app_version = COALESCE(
                EXCLUDED.app_version,
                device_status.app_version
              ),
              last_updated_at = NOW()
          `,
          [
            device.id,
            batteryLevel,
            isCharging,
            networkType,
            appVersion
          ]
        );

        await client.query(
          `
            INSERT INTO device_heartbeats (
              device_id,
              battery_level,
              network_type,
              signal_strength,
              app_version,
              os_version,
              is_charging,
              is_online,
              reported_at
            )
            VALUES (
              $1, $2, $3, $4, $5,
              $6, $7, TRUE, NOW()
            )
          `,
          [
            device.id,
            batteryLevel,
            networkType,
            signalStrength,
            appVersion,
            osVersion,
            isCharging
          ]
        );

        await client.query("COMMIT");

        return {
          success: true,
          message: "Heartbeat berhasil diterima",
          data: {
            deviceId: device.id,
            isOnline: true,
            receivedAt: new Date().toISOString()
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
