
export const locationGeofenceSchema = {
  id: "002_location_geofence",

  up: `
    CREATE TABLE IF NOT EXISTS device_locations (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      device_id UUID NOT NULL REFERENCES devices(id) ON DELETE CASCADE,

      latitude DOUBLE PRECISION NOT NULL
        CHECK (latitude BETWEEN -90 AND 90),

      longitude DOUBLE PRECISION NOT NULL
        CHECK (longitude BETWEEN -180 AND 180),

      accuracy DOUBLE PRECISION,
      altitude DOUBLE PRECISION,
      speed DOUBLE PRECISION,
      heading DOUBLE PRECISION,

      recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_locations_device_time
      ON device_locations(device_id, recorded_at DESC);

    CREATE TABLE IF NOT EXISTS geofences (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,

      name VARCHAR(120) NOT NULL,

      latitude DOUBLE PRECISION NOT NULL
        CHECK (latitude BETWEEN -90 AND 90),

      longitude DOUBLE PRECISION NOT NULL
        CHECK (longitude BETWEEN -180 AND 180),

      radius_meters INTEGER NOT NULL
        CHECK (radius_meters BETWEEN 10 AND 100000),

      is_active BOOLEAN NOT NULL DEFAULT TRUE,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_geofences_user_active
      ON geofences(user_id, is_active);

    CREATE TABLE IF NOT EXISTS geofence_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      geofence_id UUID NOT NULL
        REFERENCES geofences(id) ON DELETE CASCADE,

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      event_type VARCHAR(20) NOT NULL
        CHECK (event_type IN ('enter', 'exit')),

      latitude DOUBLE PRECISION NOT NULL,
      longitude DOUBLE PRECISION NOT NULL,

      occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_geofence_events_device
      ON geofence_events(device_id, occurred_at DESC);

    CREATE INDEX IF NOT EXISTS idx_geofence_events_geofence
      ON geofence_events(geofence_id, occurred_at DESC);
  `,

  down: `
    DROP TABLE IF EXISTS geofence_events;
    DROP TABLE IF EXISTS geofences;
    DROP TABLE IF EXISTS device_locations;
  `
};
