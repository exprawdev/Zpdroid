
import type { FastifyInstance } from "fastify";

import { database } from "../../config/database.js";
import { env } from "../../config/env.js";

import {
  authenticate
} from "../authentication/authentication.js";

interface GeofenceParams {
  geofenceId: string;
}

interface GeofenceCreateBody {
  name: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
}

interface GeofenceUpdateBody {
  name?: string;
  latitude?: number;
  longitude?: number;
  radiusMeters?: number;
  isActive?: boolean;
}

interface EventQuery {
  limit?: string;
  cursor?: string;
}

interface GeofenceRow {
  id: string;
  user_id: string;
  name: string;
  latitude: number;
  longitude: number;
  radius_meters: number;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

interface GeofenceEventRow {
  id: string;
  geofence_id: string;
  device_id: string;
  event_type: "enter" | "exit";
  latitude: number;
  longitude: number;
  occurred_at: Date;
  created_at: Date;
  cursor_occurred_at: string;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MAX_EVENT_HISTORY = 10000;
const DEFAULT_EVENT_PAGE_SIZE = 100;
const MAX_EVENT_PAGE_SIZE = 500;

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

function validateName(value: unknown): string | null {
  if (typeof value !== "string") {
    return null;
  }

  const name = value.trim();

  if (name.length < 2 || name.length > 120) {
    return null;
  }

  return name;
}

function validateLatitude(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= -90 &&
    value <= 90
  );
}

function validateLongitude(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isFinite(value) &&
    value >= -180 &&
    value <= 180
  );
}

function validateRadius(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isInteger(value) &&
    value >= 10 &&
    value <= 100000
  );
}

export async function registerGeofenceRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/geofences`;

  // CREATE GEOFENCE
  app.post<{
    Body: GeofenceCreateBody;
  }>(
    prefix,
    {
      preHandler: authenticate,
      config: {
        rateLimit: {
          max: 20,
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

      const name = validateName(request.body?.name);
      const latitude = request.body?.latitude;
      const longitude = request.body?.longitude;
      const radiusMeters = request.body?.radiusMeters;

      if (!name) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_GEOFENCE_NAME",
            "Nama geofence harus berisi 2 sampai 120 karakter"
          )
        );
      }

      if (!validateLatitude(latitude)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_LATITUDE",
            "Latitude harus berada antara -90 sampai 90"
          )
        );
      }

      if (!validateLongitude(longitude)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_LONGITUDE",
            "Longitude harus berada antara -180 sampai 180"
          )
        );
      }

      if (!validateRadius(radiusMeters)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_RADIUS",
            "Radius harus berupa bilangan bulat antara 10 sampai 100000 meter"
          )
        );
      }

      const result = await database.query<GeofenceRow>(
        `
          INSERT INTO geofences (
            user_id,
            name,
            latitude,
            longitude,
            radius_meters,
            is_active
          )
          VALUES ($1, $2, $3, $4, $5, TRUE)
          RETURNING
            id,
            user_id,
            name,
            latitude,
            longitude,
            radius_meters,
            is_active,
            created_at,
            updated_at
        `,
        [
          userId,
          name,
          latitude,
          longitude,
          radiusMeters
        ]
      );

      const geofence = result.rows[0];

      if (!geofence) {
        throw new Error("Geofence creation failed");
      }

      return reply.code(201).send({
        success: true,
        data: {
          geofence
        }
      });
    }
  );

  // LIST USER GEOFENCES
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

      const result = await database.query<GeofenceRow>(
        `
          SELECT
            id,
            user_id,
            name,
            latitude,
            longitude,
            radius_meters,
            is_active,
            created_at,
            updated_at
          FROM geofences
          WHERE user_id = $1
          ORDER BY created_at DESC
        `,
        [userId]
      );

      return {
        success: true,
        data: {
          geofences: result.rows,
          total: result.rows.length
        }
      };
    }
  );

  // UPDATE GEOFENCE
  app.patch<{
    Params: GeofenceParams;
    Body: GeofenceUpdateBody;
  }>(
    `${prefix}/:geofenceId`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { geofenceId } = request.params;
      const body = request.body ?? {};

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(geofenceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_GEOFENCE_ID",
            "ID geofence tidak valid"
          )
        );
      }

      if (
        Object.keys(body).length === 0 ||
        Object.keys(body).some(
          (key) => ![
            "name",
            "latitude",
            "longitude",
            "radiusMeters",
            "isActive"
          ].includes(key)
        )
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_UPDATE_BODY",
            "Data perubahan geofence tidak valid"
          )
        );
      }

      let name: string | null = null;
      let latitude: number | null = null;
      let longitude: number | null = null;
      let radiusMeters: number | null = null;
      let isActive: boolean | null = null;

      if (body.name !== undefined) {
        name = validateName(body.name);

        if (!name) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_GEOFENCE_NAME",
              "Nama geofence harus berisi 2 sampai 120 karakter"
            )
          );
        }
      }

      if (body.latitude !== undefined) {
        if (!validateLatitude(body.latitude)) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_LATITUDE",
              "Latitude harus berada antara -90 sampai 90"
            )
          );
        }

        latitude = body.latitude;
      }

      if (body.longitude !== undefined) {
        if (!validateLongitude(body.longitude)) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_LONGITUDE",
              "Longitude harus berada antara -180 sampai 180"
            )
          );
        }

        longitude = body.longitude;
      }

      if (body.radiusMeters !== undefined) {
        if (!validateRadius(body.radiusMeters)) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_RADIUS",
              "Radius harus berupa bilangan bulat antara 10 sampai 100000 meter"
            )
          );
        }

        radiusMeters = body.radiusMeters;
      }

      if (body.isActive !== undefined) {
        if (typeof body.isActive !== "boolean") {
          return reply.code(400).send(
            errorResponse(
              "INVALID_ACTIVE_STATUS",
              "isActive harus berupa boolean"
            )
          );
        }

        isActive = body.isActive;
      }

      const result = await database.query<GeofenceRow>(
        `
          UPDATE geofences
          SET
            name = COALESCE($1, name),
            latitude = COALESCE($2, latitude),
            longitude = COALESCE($3, longitude),
            radius_meters = COALESCE($4, radius_meters),
            is_active = COALESCE($5, is_active),
            updated_at = NOW()
          WHERE id = $6
            AND user_id = $7
          RETURNING
            id,
            user_id,
            name,
            latitude,
            longitude,
            radius_meters,
            is_active,
            created_at,
            updated_at
        `,
        [
          name,
          latitude,
          longitude,
          radiusMeters,
          isActive,
          geofenceId,
          userId
        ]
      );

      const geofence = result.rows[0];

      if (!geofence) {
        return reply.code(404).send(
          errorResponse(
            "GEOFENCE_NOT_FOUND",
            "Geofence tidak ditemukan"
          )
        );
      }

      return {
        success: true,
        data: {
          geofence
        }
      };
    }
  );

  // DELETE GEOFENCE
  app.delete<{
    Params: GeofenceParams;
  }>(
    `${prefix}/:geofenceId`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { geofenceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(geofenceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_GEOFENCE_ID",
            "ID geofence tidak valid"
          )
        );
      }

      const result = await database.query<{ id: string }>(
        `
          DELETE FROM geofences
          WHERE id = $1
            AND user_id = $2
          RETURNING id
        `,
        [
          geofenceId,
          userId
        ]
      );

      if (!result.rows[0]) {
        return reply.code(404).send(
          errorResponse(
            "GEOFENCE_NOT_FOUND",
            "Geofence tidak ditemukan"
          )
        );
      }

      return {
        success: true,
        message: "Geofence berhasil dihapus",
        data: {
          geofenceId
        }
      };
    }
  );

  // GET GEOFENCE EVENT HISTORY
  app.get<{
    Params: GeofenceParams;
    Querystring: EventQuery;
  }>(
    `${prefix}/:geofenceId/events`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { geofenceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(geofenceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_GEOFENCE_ID",
            "ID geofence tidak valid"
          )
        );
      }

      const rawLimit = request.query.limit;
      const limit = rawLimit === undefined
        ? DEFAULT_EVENT_PAGE_SIZE
        : Number(rawLimit);

      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > MAX_EVENT_PAGE_SIZE
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_LIMIT",
            "Limit harus berupa angka antara 1 sampai 500"
          )
        );
      }

      let cursorDate: string | null = null;
      let cursorId: string | null = null;

      if (request.query.cursor !== undefined) {
        const cursorParts = request.query.cursor.split(",");

        if (
          cursorParts.length !== 2 ||
          !UUID_PATTERN.test(cursorParts[1] ?? "")
        ) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_CURSOR",
              "Cursor riwayat Geofence tidak valid"
            )
          );
        }

        const timestamp = cursorParts[0] ?? "";
        const timestampPattern =
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

        const parsedDate = new Date(
          timestamp.length >= 20
            ? `${timestamp.slice(0, 19)}Z`
            : ""
        );

        if (
          !timestampPattern.test(timestamp) ||
          Number.isNaN(parsedDate.getTime()) ||
          parsedDate.toISOString().slice(0, 19) !== timestamp.slice(0, 19)
        ) {
          return reply.code(400).send(
            errorResponse(
              "INVALID_CURSOR",
              "Cursor riwayat Geofence tidak valid"
            )
          );
        }

        cursorDate = timestamp;
        cursorId = cursorParts[1] ?? null;
      }

      const geofenceResult = await database.query<{ id: string }>(
        `
          SELECT id
          FROM geofences
          WHERE id = $1
            AND user_id = $2
          LIMIT 1
        `,
        [
          geofenceId,
          userId
        ]
      );

      if (!geofenceResult.rows[0]) {
        return reply.code(404).send(
          errorResponse(
            "GEOFENCE_NOT_FOUND",
            "Geofence tidak ditemukan"
          )
        );
      }

      const result = await database.query<GeofenceEventRow>(
        `
          WITH recent_events AS MATERIALIZED (
            SELECT
              e.id,
              e.geofence_id,
              e.device_id,
              e.event_type,
              e.latitude,
              e.longitude,
              e.occurred_at,
              e.created_at

            FROM geofence_events e

            INNER JOIN devices d
              ON d.id = e.device_id

            WHERE e.geofence_id = $1
              AND d.user_id = $2

            ORDER BY
              e.occurred_at DESC,
              e.id DESC

            LIMIT $3
          )

          SELECT
            id,
            geofence_id,
            device_id,
            event_type,
            latitude,
            longitude,
            occurred_at,
            created_at,
            to_char(
              occurred_at AT TIME ZONE 'UTC',
              'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
            ) AS cursor_occurred_at

          FROM recent_events

          WHERE
            $4::timestamptz IS NULL
            OR (occurred_at, id) < (
              $4::timestamptz,
              $5::uuid
            )

          ORDER BY
            occurred_at DESC,
            id DESC

          LIMIT $6
        `,
        [
          geofenceId,
          userId,
          MAX_EVENT_HISTORY,
          cursorDate,
          cursorId,
          limit + 1
        ]
      );

      const hasMore = result.rows.length > limit;
      const pageRows = result.rows.slice(0, limit);
      const lastEvent = pageRows[pageRows.length - 1];

      const events = pageRows.map(
        ({ cursor_occurred_at: _cursorOccurredAt, ...event }) => event
      );

      const nextCursor = hasMore && lastEvent
        ? `${lastEvent.cursor_occurred_at},${lastEvent.id}`
        : null;

      return {
        success: true,
        data: {
          geofenceId,
          events,
          total: events.length,
          limit,
          hasMore,
          nextCursor,
          maximumHistoryRecords: MAX_EVENT_HISTORY
        }
      };
    }
  );
}
