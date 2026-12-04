
import { database } from "../../config/database.js";

export interface GeofenceLocation {
  deviceId: string;
  userId: string;
  latitude: number;
  longitude: number;
  accuracyMeters?: number | null;
  recordedAt: Date;
}

export interface CreatedGeofenceEvent {
  id: string;
  geofence_id: string;
  device_id: string;
  event_type: "enter" | "exit";
  latitude: number;
  longitude: number;
  occurred_at: Date;
  created_at: Date;
}

export interface GeofenceEventResult {
  processed: boolean;
  total: number;
  events: CreatedGeofenceEvent[];
}

export async function processGeofenceLocation(
  location: GeofenceLocation
): Promise<GeofenceEventResult> {
  const {
    deviceId,
    userId,
    latitude,
    longitude,
    recordedAt
  } = location;

  const accuracyMeters = location.accuracyMeters ?? 0;

  if (
    !deviceId ||
    !userId ||
    !Number.isFinite(latitude) ||
    latitude < -90 ||
    latitude > 90 ||
    !Number.isFinite(longitude) ||
    longitude < -180 ||
    longitude > 180 ||
    !Number.isFinite(accuracyMeters) ||
    accuracyMeters < 0 ||
    accuracyMeters > 100000 ||
    !(recordedAt instanceof Date) ||
    Number.isNaN(recordedAt.getTime())
  ) {
    throw new Error("Invalid geofence location data");
  }

  const result = await database.query<CreatedGeofenceEvent>(
    `
      WITH device_lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(
          hashtextextended($1::text, 0)
        )
      ),

      active_geofences AS (
        SELECT
          g.id AS geofence_id,
          g.radius_meters,

          (
            6371000.0 * 2.0 * ASIN(
              SQRT(
                LEAST(
                  1.0,
                  GREATEST(
                    0.0,
                    POWER(
                      SIN(
                        RADIANS($4::double precision - g.latitude) / 2.0
                      ),
                      2
                    )
                    +
                    COS(RADIANS(g.latitude))
                    *
                    COS(RADIANS($4::double precision))
                    *
                    POWER(
                      SIN(
                        RADIANS($5::double precision - g.longitude) / 2.0
                      ),
                      2
                    )
                  )
                )
              )
            )
          ) AS distance_meters

        FROM geofences g

        CROSS JOIN device_lock

        WHERE g.user_id = $2
          AND g.is_active = TRUE
      ),

      geofence_states AS (
        SELECT
          a.geofence_id,
          a.distance_meters,
          a.radius_meters,

          LEAST(
            a.radius_meters * 0.25,
            GREATEST(5.0, $7::double precision)
          ) AS hysteresis_meters,

          previous_event.event_type AS previous_event_type,
          previous_event.occurred_at AS previous_occurred_at

        FROM active_geofences a

        LEFT JOIN LATERAL (
          SELECT
            e.event_type,
            e.occurred_at

          FROM geofence_events e

          WHERE e.geofence_id = a.geofence_id
            AND e.device_id = $1

          ORDER BY
            e.occurred_at DESC,
            e.created_at DESC

          LIMIT 1
        ) previous_event ON TRUE
      ),

      transitions AS (
        SELECT
          geofence_id,

          CASE
            WHEN previous_event_type IS NULL
              AND distance_meters <= radius_meters - hysteresis_meters
              THEN 'enter'

            WHEN previous_event_type = 'exit'
              AND distance_meters <= radius_meters - hysteresis_meters
              THEN 'enter'

            WHEN previous_event_type = 'enter'
              AND distance_meters > radius_meters + hysteresis_meters
              THEN 'exit'

            ELSE NULL
          END AS event_type

        FROM geofence_states

        WHERE
          (
            previous_occurred_at IS NULL
            OR $6::timestamptz > previous_occurred_at
          )
          AND $7::double precision <= radius_meters * 0.5
      ),

      inserted_events AS (
        INSERT INTO geofence_events (
          geofence_id,
          device_id,
          event_type,
          latitude,
          longitude,
          occurred_at
        )

        SELECT
          t.geofence_id,
          $1,
          t.event_type,
          $4,
          $5,
          $6

        FROM transitions t

        WHERE t.event_type IS NOT NULL

        RETURNING
          id,
          geofence_id,
          device_id,
          event_type,
          latitude,
          longitude,
          occurred_at,
          created_at
      )

      SELECT *
      FROM inserted_events

      ORDER BY occurred_at DESC
    `,
    [
      deviceId,
      userId,
      recordedAt,
      latitude,
      longitude,
      recordedAt,
      accuracyMeters
    ]
  );

  return {
    processed: true,
    total: result.rows.length,
    events: result.rows
  };
}
