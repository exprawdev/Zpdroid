
import type { FastifyInstance } from "fastify";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

import {
  authenticate
} from "../authentication/authentication.js";

interface DeviceLocationParams {
  deviceId: string;
}

interface LocationQuery {
  limit?: string;
}

interface LocationRow {
  id: string;
  device_id: string;
  latitude: number;
  longitude: number;
  accuracy: number | null;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  recorded_at: Date;
  received_at: Date;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_LOCATION_HISTORY = 10000;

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

export async function registerDeviceLocationQueryRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/devices`;

  // GET LATEST DEVICE LOCATION
  app.get<{
    Params: DeviceLocationParams;
  }>(
    `${prefix}/:deviceId/location`,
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

      const result = await database.query<LocationRow>(
        `
          SELECT
            l.id,
            l.device_id,
            l.latitude,
            l.longitude,
            l.accuracy,
            l.altitude,
            l.speed,
            l.heading,
            l.recorded_at,
            l.received_at
          FROM device_locations l
          INNER JOIN devices d
            ON d.id = l.device_id
          WHERE d.id = $1
            AND d.user_id = $2
            AND d.is_paired = TRUE
          ORDER BY l.recorded_at DESC
          LIMIT 1
        `,
        [deviceId, userId]
      );

      const location = result.rows[0];

      if (!location) {
        const deviceResult = await database.query(
          `
            SELECT id
            FROM devices
            WHERE id = $1
              AND user_id = $2
              AND is_paired = TRUE
            LIMIT 1
          `,
          [deviceId, userId]
        );

        if (!deviceResult.rows[0]) {
          return reply.code(404).send(
            errorResponse(
              "DEVICE_NOT_FOUND",
              "Perangkat tidak ditemukan atau belum dipasangkan"
            )
          );
        }

        return {
          success: true,
          data: {
            deviceId,
            location: null
          }
        };
      }

      return {
        success: true,
        data: {
          deviceId,
          location
        }
      };
    }
  );

  // GET DEVICE LOCATION HISTORY
  app.get<{
    Params: DeviceLocationParams;
    Querystring: LocationQuery;
  }>(
    `${prefix}/:deviceId/locations`,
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

      const rawLimit = request.query.limit;
      const limit = rawLimit === undefined
        ? MAX_LOCATION_HISTORY
        : Number(rawLimit);

      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > MAX_LOCATION_HISTORY
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_LIMIT",
            "Limit harus berupa angka antara 1 sampai 10000"
          )
        );
      }

      const deviceResult = await database.query(
        `
          SELECT id
          FROM devices
          WHERE id = $1
            AND user_id = $2
            AND is_paired = TRUE
          LIMIT 1
        `,
        [deviceId, userId]
      );

      if (!deviceResult.rows[0]) {
        return reply.code(404).send(
          errorResponse(
            "DEVICE_NOT_FOUND",
            "Perangkat tidak ditemukan atau belum dipasangkan"
          )
        );
      }

      const result = await database.query<LocationRow>(
        `
          SELECT
            id,
            device_id,
            latitude,
            longitude,
            accuracy,
            altitude,
            speed,
            heading,
            recorded_at,
            received_at
          FROM device_locations
          WHERE device_id = $1
          ORDER BY recorded_at DESC
          LIMIT $2
        `,
        [deviceId, limit]
      );

      return {
        success: true,
        data: {
          deviceId,
          locations: result.rows,
          total: result.rows.length,
          limit
        }
      };
    }
  );
}
