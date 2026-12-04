
export const deviceConnectionsSchema = {
  id: "009_device_connections",

  up: `
    -- ACTIVE DEVICE CONNECTIONS
    CREATE TABLE IF NOT EXISTS device_connections (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      connection_id VARCHAR(150) NOT NULL UNIQUE,

      connection_type VARCHAR(20) NOT NULL DEFAULT 'websocket'
        CHECK (
          connection_type IN (
            'websocket',
            'http',
            'background'
          )
        ),

      connection_status VARCHAR(20) NOT NULL DEFAULT 'connected'
        CHECK (
          connection_status IN (
            'connected',
            'disconnected',
            'reconnecting',
            'expired'
          )
        ),

      server_node VARCHAR(120),

      ip_address INET,
      user_agent TEXT,

      connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      disconnected_at TIMESTAMPTZ,

      disconnect_reason VARCHAR(120),

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_device_connections_device
      ON device_connections(device_id, connected_at DESC);

    CREATE INDEX IF NOT EXISTS idx_device_connections_status
      ON device_connections(connection_status, last_heartbeat_at);

    CREATE INDEX IF NOT EXISTS idx_device_connections_heartbeat
      ON device_connections(last_heartbeat_at);


    -- CONNECTION HISTORY
    CREATE TABLE IF NOT EXISTS device_connection_history (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      connection_id VARCHAR(150),

      event_type VARCHAR(30) NOT NULL
        CHECK (
          event_type IN (
            'connected',
            'disconnected',
            'heartbeat',
            'reconnected',
            'timeout',
            'rejected'
          )
        ),

      ip_address INET,
      event_details JSONB NOT NULL DEFAULT '{}'::jsonb,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_connection_history_device
      ON device_connection_history(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_connection_history_event
      ON device_connection_history(event_type, created_at DESC);


    -- DEVICE HEARTBEAT METRICS
    CREATE TABLE IF NOT EXISTS device_heartbeats (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      battery_level SMALLINT
        CHECK (
          battery_level IS NULL
          OR battery_level BETWEEN 0 AND 100
        ),

      network_type VARCHAR(30),
      signal_strength SMALLINT,

      app_version VARCHAR(40),
      os_version VARCHAR(80),

      is_charging BOOLEAN,
      is_online BOOLEAN NOT NULL DEFAULT TRUE,

      reported_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_device_heartbeats_device
      ON device_heartbeats(device_id, reported_at DESC);


    -- REALTIME EVENT DELIVERY
    CREATE TABLE IF NOT EXISTS realtime_events (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      device_id UUID
        REFERENCES devices(id) ON DELETE CASCADE,

      user_id UUID
        REFERENCES users(id) ON DELETE CASCADE,

      event_type VARCHAR(80) NOT NULL,

      payload JSONB NOT NULL DEFAULT '{}'::jsonb,

      delivery_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (
          delivery_status IN (
            'pending',
            'delivered',
            'failed',
            'expired'
          )
        ),

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      delivered_at TIMESTAMPTZ,
      expires_at TIMESTAMPTZ NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_realtime_events_device
      ON realtime_events(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_realtime_events_pending
      ON realtime_events(delivery_status, expires_at)
      WHERE delivery_status = 'pending';

    CREATE INDEX IF NOT EXISTS idx_realtime_events_user
      ON realtime_events(user_id, created_at DESC);
  `,

  down: `
    DROP TABLE IF EXISTS realtime_events;
    DROP TABLE IF EXISTS device_heartbeats;
    DROP TABLE IF EXISTS device_connection_history;
    DROP TABLE IF EXISTS device_connections;
  `
};
