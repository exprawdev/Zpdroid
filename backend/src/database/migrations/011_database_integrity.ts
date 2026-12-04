
export const databaseIntegritySchema = {
  id: "011_database_integrity",

  up: `
    -- =====================================================
    -- 1. DEVICE OWNERSHIP INTEGRITY
    -- =====================================================

    ALTER TABLE devices
      ADD CONSTRAINT uq_devices_id_user_id
      UNIQUE (id, user_id);


    -- =====================================================
    -- 2. USER-DEVICE OWNERSHIP
    -- Each record must reference a device owned by its user.
    -- =====================================================

    ALTER TABLE pairing_sessions
      ADD CONSTRAINT fk_pairing_sessions_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE camera_sessions
      ADD CONSTRAINT fk_camera_sessions_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE audio_sessions
      ADD CONSTRAINT fk_audio_sessions_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE screen_sessions
      ADD CONSTRAINT fk_screen_sessions_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE media_sessions
      ADD CONSTRAINT fk_media_sessions_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE dump_reports
      ADD CONSTRAINT fk_dump_reports_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE dump_settings
      ADD CONSTRAINT fk_dump_settings_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE notifications
      ADD CONSTRAINT fk_notifications_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE shared_texts
      ADD CONSTRAINT fk_shared_texts_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE device_consents
      ADD CONSTRAINT fk_device_consents_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE device_commands
      ADD CONSTRAINT fk_device_commands_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE media_files
      ADD CONSTRAINT fk_media_files_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;

    ALTER TABLE hls_streams
      ADD CONSTRAINT fk_hls_streams_device_owner
      FOREIGN KEY (device_id, user_id)
      REFERENCES devices(id, user_id)
      ON DELETE CASCADE;


    -- =====================================================
    -- 3. MEDIA SESSION INTEGRITY
    -- =====================================================

    ALTER TABLE media_sessions
      ADD CONSTRAINT uq_media_sessions_type_session_device
      UNIQUE (media_type, session_id, device_id);

    ALTER TABLE media_consents
      ADD CONSTRAINT fk_media_consents_session_device
      FOREIGN KEY (media_type, session_id, device_id)
      REFERENCES media_sessions(media_type, session_id, device_id)
      ON DELETE CASCADE;


    -- =====================================================
    -- 4. MEDIA SESSION DEVICE INTEGRITY FOR HLS
    -- A stream can only reference a session belonging
    -- to the same device.
    -- =====================================================

    ALTER TABLE media_sessions
      ADD CONSTRAINT uq_media_sessions_id_device
      UNIQUE (id, device_id);

    ALTER TABLE hls_streams
      ADD CONSTRAINT fk_hls_streams_media_session_device
      FOREIGN KEY (media_session_id, device_id)
      REFERENCES media_sessions(id, device_id)
      ON DELETE SET NULL (media_session_id);


    -- =====================================================
    -- 5. COMMAND EVENT DEVICE INTEGRITY
    -- Command events must belong to the same device
    -- as their parent command.
    -- =====================================================

    ALTER TABLE device_commands
      ADD CONSTRAINT uq_device_commands_id_device
      UNIQUE (id, device_id);

    ALTER TABLE device_command_events
      ADD CONSTRAINT fk_command_events_command_device
      FOREIGN KEY (command_id, device_id)
      REFERENCES device_commands(id, device_id)
      ON DELETE CASCADE;


    -- =====================================================
    -- 6. COMMAND APPROVAL CONSENT INTEGRITY
    -- A consent record must belong to the device
    -- associated with the approved command.
    -- =====================================================

    ALTER TABLE device_consents
      ADD CONSTRAINT uq_device_consents_id_device
      UNIQUE (id, device_id);

    ALTER TABLE device_command_approvals
      ADD COLUMN device_id UUID;

    UPDATE device_command_approvals AS approval
    SET device_id = command.device_id
    FROM device_commands AS command
    WHERE approval.command_id = command.id;

    ALTER TABLE device_command_approvals
      ALTER COLUMN device_id SET NOT NULL;

    ALTER TABLE device_command_approvals
      ADD CONSTRAINT fk_command_approvals_command_device
      FOREIGN KEY (command_id, device_id)
      REFERENCES device_commands(id, device_id)
      ON DELETE CASCADE;

    ALTER TABLE device_command_approvals
      ADD CONSTRAINT fk_command_approvals_consent_device
      FOREIGN KEY (consent_id, device_id)
      REFERENCES device_consents(id, device_id)
      ON DELETE SET NULL (consent_id);

    CREATE INDEX IF NOT EXISTS idx_command_approvals_device
      ON device_command_approvals(device_id);


    -- =====================================================
    -- 7. INTEGRITY INDEXES
    -- =====================================================

    CREATE INDEX IF NOT EXISTS idx_media_consents_session_device
      ON media_consents(media_type, session_id, device_id);

    CREATE INDEX IF NOT EXISTS idx_hls_streams_session_device
      ON hls_streams(media_session_id, device_id);

    CREATE INDEX IF NOT EXISTS idx_device_commands_device_owner
      ON device_commands(device_id, user_id);

    CREATE INDEX IF NOT EXISTS idx_device_consents_device_owner
      ON device_consents(device_id, user_id);
  `,

  down: `
    -- Remove command approval relationships
    DROP INDEX IF EXISTS idx_command_approvals_device;

    ALTER TABLE device_command_approvals
      DROP CONSTRAINT IF EXISTS fk_command_approvals_consent_device;

    ALTER TABLE device_command_approvals
      DROP CONSTRAINT IF EXISTS fk_command_approvals_command_device;

    ALTER TABLE device_command_approvals
      DROP COLUMN IF EXISTS device_id;

    ALTER TABLE device_consents
      DROP CONSTRAINT IF EXISTS uq_device_consents_id_device;


    -- Remove command event relationships
    ALTER TABLE device_command_events
      DROP CONSTRAINT IF EXISTS fk_command_events_command_device;

    ALTER TABLE device_commands
      DROP CONSTRAINT IF EXISTS uq_device_commands_id_device;


    -- Remove HLS session relationships
    ALTER TABLE hls_streams
      DROP CONSTRAINT IF EXISTS fk_hls_streams_media_session_device;

    ALTER TABLE media_sessions
      DROP CONSTRAINT IF EXISTS uq_media_sessions_id_device;


    -- Remove media consent relationships
    ALTER TABLE media_consents
      DROP CONSTRAINT IF EXISTS fk_media_consents_session_device;

    ALTER TABLE media_sessions
      DROP CONSTRAINT IF EXISTS uq_media_sessions_type_session_device;


    -- Remove integrity indexes
    DROP INDEX IF EXISTS idx_media_consents_session_device;
    DROP INDEX IF EXISTS idx_hls_streams_session_device;
    DROP INDEX IF EXISTS idx_device_commands_device_owner;
    DROP INDEX IF EXISTS idx_device_consents_device_owner;


    -- Remove ownership constraints
    ALTER TABLE hls_streams
      DROP CONSTRAINT IF EXISTS fk_hls_streams_device_owner;

    ALTER TABLE media_files
      DROP CONSTRAINT IF EXISTS fk_media_files_device_owner;

    ALTER TABLE device_commands
      DROP CONSTRAINT IF EXISTS fk_device_commands_device_owner;

    ALTER TABLE device_consents
      DROP CONSTRAINT IF EXISTS fk_device_consents_device_owner;

    ALTER TABLE shared_texts
      DROP CONSTRAINT IF EXISTS fk_shared_texts_device_owner;

    ALTER TABLE notifications
      DROP CONSTRAINT IF EXISTS fk_notifications_device_owner;

    ALTER TABLE dump_settings
      DROP CONSTRAINT IF EXISTS fk_dump_settings_device_owner;

    ALTER TABLE dump_reports
      DROP CONSTRAINT IF EXISTS fk_dump_reports_device_owner;

    ALTER TABLE media_sessions
      DROP CONSTRAINT IF EXISTS fk_media_sessions_device_owner;

    ALTER TABLE screen_sessions
      DROP CONSTRAINT IF EXISTS fk_screen_sessions_device_owner;

    ALTER TABLE audio_sessions
      DROP CONSTRAINT IF EXISTS fk_audio_sessions_device_owner;

    ALTER TABLE camera_sessions
      DROP CONSTRAINT IF EXISTS fk_camera_sessions_device_owner;

    ALTER TABLE pairing_sessions
      DROP CONSTRAINT IF EXISTS fk_pairing_sessions_device_owner;


    -- Remove device ownership unique constraint
    ALTER TABLE devices
      DROP CONSTRAINT IF EXISTS uq_devices_id_user_id;
  `
};
