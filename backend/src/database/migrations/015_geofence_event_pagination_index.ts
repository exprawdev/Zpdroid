
export const geofenceEventPaginationIndexSchema = {
  id: "015_geofence_event_pagination_index",

  up: `
    DROP INDEX IF EXISTS idx_geofence_events_geofence;

    CREATE INDEX IF NOT EXISTS
      idx_geofence_events_geofence_cursor
      ON geofence_events (
        geofence_id,
        occurred_at DESC,
        id DESC
      );
  `,

  down: `
    DROP INDEX IF EXISTS
      idx_geofence_events_geofence_cursor;

    CREATE INDEX IF NOT EXISTS
      idx_geofence_events_geofence
      ON geofence_events (
        geofence_id,
        occurred_at DESC
      );
  `
};
