
export const deviceLocationPaginationIndexSchema = {
  id: "016_device_location_pagination_index",

  up: `
    DROP INDEX IF EXISTS idx_locations_device_time;

    CREATE INDEX IF NOT EXISTS
      idx_locations_device_cursor
      ON device_locations (
        device_id,
        recorded_at DESC,
        id DESC
      );
  `,

  down: `
    DROP INDEX IF EXISTS
      idx_locations_device_cursor;

    CREATE INDEX IF NOT EXISTS
      idx_locations_device_time
      ON device_locations (
        device_id,
        recorded_at DESC
      );
  `
};
