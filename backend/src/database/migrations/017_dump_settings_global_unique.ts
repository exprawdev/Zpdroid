
export const dumpSettingsGlobalUniqueSchema = {
  id: "017_dump_settings_global_unique",

  up: `
    -- Keep the most recently updated global settings row
    -- for each user before enforcing uniqueness.
    WITH ranked_global_settings AS (
      SELECT
        id,
        ROW_NUMBER() OVER (
          PARTITION BY user_id
          ORDER BY updated_at DESC, id DESC
        ) AS row_number
      FROM dump_settings
      WHERE device_id IS NULL
    )
    DELETE FROM dump_settings AS settings
    USING ranked_global_settings AS ranked
    WHERE settings.id = ranked.id
      AND ranked.row_number > 1;

    -- PostgreSQL UNIQUE(user_id, device_id) allows
    -- multiple NULL device_id values. This index closes that gap.
    CREATE UNIQUE INDEX IF NOT EXISTS
      idx_dump_settings_global_user
      ON dump_settings(user_id)
      WHERE device_id IS NULL;
  `,

  down: `
    DROP INDEX IF EXISTS
      idx_dump_settings_global_user;
  `
};
