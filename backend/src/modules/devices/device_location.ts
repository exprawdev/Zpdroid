
import type { FastifyInstance } from "fastify";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

import {
  authenticateDevice
} from "./device_authentication.js";

import {
  processGeofenceLocation
} from "./geofence_event_engine.js";

interface LocationBody {
  latitude: number;
  longitude: number;
  accuracy?: number | null;
  altitude?: number | null;
  speed?: number | null;
  heading?: number | null;
  recordedAt?: string | null;
}

interface SavedLocation {
  id: string;
  recorded_at: Date;
  received_at: Date;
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

function isOptionalNumber(
  value: unknown,
  min: number,
  max: number
): boolean {
  return (
    value === undefined ||
    value === null ||
    (
      typeof value === "number" &&
      Number.isFinite(value) &&
      value >= min &&
      value <= max
    )
  );
}

export async function registerDeviceLocationRoutes(
  app: FastifyInstance
): Promise<void> {
  app.post<{ Body: LocationBody }>(
    `${env.API_PREFIX}/device/location`,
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

      const body = request.body;

      if (
        !body ||
        typeof body.latitude !== "number" ||
        !Number.isFinite(body.latitude) ||
        body.latitude < -90 ||
        body.latitude > 90 ||
        typeof body.longitude !== "number" ||
        !Number.isFinite(body.longitude) ||
        body.longitude < -180 ||
        body.longitude > 180 ||
        !isOptionalNumber(body.accuracy, 0, 100000) ||
        !isOptionalNumber(body.altitude, -1000, 100000) ||
        !isOptionalNumber(body.speed, 0, 1000) ||
        !isOptionalNumber(body.heading, 0, 360) ||
        (
          body.recordedAt !== undefined &&
          body.recordedAt !== null &&
          typeof body.recordedAt !== "string"
        )
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_LOCATION_DATA",
            "Koordinat atau data lokasi tidak valid"
          )
        );
      }

      let recordedAt: Date;

      if (body.recordedAt) {
        recordedAt = new Date(body.recordedAt);

        if (
          Number.isNaN(recordedAt.getTime()) ||
          recordedAt.getTime() > Date.now() + 5 * 60 * 1000
        ) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_LOCATION_TIMESTAMP",
              "Waktu pengambilan lokasi tidak valid"
            )
          );
        }
      } else {
        recordedAt = new Date();
      }

      const result = await database.query<SavedLocation>(
        `
          INSERT INTO device_locations (
            device_id,
            latitude,
            longitude,
            accuracy,
            altitude,
            speed,
            heading,
            recorded_at,
            received_at
          )
          SELECT
            d.id,
            $3,
            $4,
            $5,
            $6,
            $7,
            $8,
            $9,
            NOW()
          FROM devices d
          WHERE d.id = $1
            AND d.user_id = $2
            AND d.is_paired = TRUE
          RETURNING
            id,
            recorded_at,
            received_at
        `,
        [
          device.id,
          device.userId,
          body.latitude,
          body.longitude,
          body.accuracy ?? null,
          body.altitude ?? null,
          body.speed ?? null,
          body.heading ?? null,
          recordedAt
        ]
      );

      const location = result.rows[0];

      if (!location) {
        return reply.code(401).send(
          errorResponse(
            "DEVICE_NOT_PAIRED",
            "Perangkat tidak lagi terhubung dengan akun"
          )
        );
      }

      let geofenceProcessing:
        | "completed"
        | "failed" = "completed";

      let geofenceEvents = 0;

      try {
        const eventResult = await processGeofenceLocation({
          deviceId: device.id,
          userId: device.userId,
          latitude: body.latitude,
          longitude: body.longitude,
          accuracyMeters: body.accuracy ?? null,
          recordedAt: location.recorded_at
        });

        geofenceEvents = eventResult.total;
      } catch (error) {
        geofenceProcessing = "failed";

        request.log.error(
          {
            err: error,
            deviceId: device.id,
            locationId: location.id
          },
          "Geofence event processing failed"
        );
      }

      return {
        success: true,
        message: "Lokasi perangkat berhasil diterima",
        data: {
          locationId: location.id,
          deviceId: device.id,
          latitude: body.latitude,
          longitude: body.longitude,
          accuracy: body.accuracy ?? null,
          recordedAt: location.recorded_at,
          receivedAt: location.received_at,
          geofence: {
            processing: geofenceProcessing,
            eventsCreated: geofenceEvents
          }
        }
      };
    }
  );
}
