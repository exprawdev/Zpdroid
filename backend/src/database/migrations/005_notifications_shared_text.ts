
export const notificationsSharedTextSchema = {
  id: "005_notifications_shared_text",

  up: `
    -- NOTIFICATIONS
    CREATE TABLE IF NOT EXISTS notifications (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      device_id UUID
        REFERENCES devices(id) ON DELETE CASCADE,

      title VARCHAR(180) NOT NULL,
      message TEXT NOT NULL,

      notification_type VARCHAR(50) NOT NULL DEFAULT 'general'
        CHECK (
          notification_type IN (
            'general',
            'device_online',
            'device_offline',
            'location',
            'geofence',
            'camera',
            'audio',
            'screen',
            'dump',
            'security'
          )
        ),

      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

      is_read BOOLEAN NOT NULL DEFAULT FALSE,
      read_at TIMESTAMPTZ,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_notifications_user
      ON notifications(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_notifications_unread
      ON notifications(user_id, is_read, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_notifications_device
      ON notifications(device_id, created_at DESC);


    -- SHARED TEXT
    CREATE TABLE IF NOT EXISTS shared_texts (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      content TEXT NOT NULL
        CHECK (length(content) BETWEEN 1 AND 10000),

      delivery_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (
          delivery_status IN (
            'pending',
            'delivered',
            'read',
            'failed',
            'cancelled'
          )
        ),

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      delivered_at TIMESTAMPTZ,
      read_at TIMESTAMPTZ
    );

    CREATE INDEX IF NOT EXISTS idx_shared_texts_device
      ON shared_texts(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_shared_texts_user
      ON shared_texts(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_shared_texts_status
      ON shared_texts(delivery_status, created_at DESC);


    -- USER SETTINGS
    CREATE TABLE IF NOT EXISTS user_settings (
      user_id UUID PRIMARY KEY
        REFERENCES users(id) ON DELETE CASCADE,

      language VARCHAR(10) NOT NULL DEFAULT 'id',
      timezone VARCHAR(80) NOT NULL DEFAULT 'Asia/Jakarta',

      theme VARCHAR(20) NOT NULL DEFAULT 'dark'
        CHECK (theme IN ('dark', 'light', 'system')),

      push_notifications BOOLEAN NOT NULL DEFAULT TRUE,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );


    -- DEVICE NOTIFICATION SETTINGS
    CREATE TABLE IF NOT EXISTS device_notification_settings (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID NOT NULL UNIQUE
        REFERENCES devices(id) ON DELETE CASCADE,

      notify_online BOOLEAN NOT NULL DEFAULT TRUE,
      notify_offline BOOLEAN NOT NULL DEFAULT TRUE,
      notify_geofence BOOLEAN NOT NULL DEFAULT TRUE,
      notify_battery BOOLEAN NOT NULL DEFAULT TRUE,

      battery_alert_threshold SMALLINT NOT NULL DEFAULT 20
        CHECK (battery_alert_threshold BETWEEN 1 AND 100),

      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `,

  down: `
    DROP TABLE IF EXISTS device_notification_settings;
    DROP TABLE IF EXISTS user_settings;
    DROP TABLE IF EXISTS shared_texts;
    DROP TABLE IF EXISTS notifications;
  `
};
