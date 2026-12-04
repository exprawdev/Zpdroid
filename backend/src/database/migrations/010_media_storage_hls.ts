
export const mediaStorageHlsSchema = {
  id: "010_media_storage_hls",

  up: `
    -- MEDIA FILES
    CREATE TABLE IF NOT EXISTS media_files (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      media_type VARCHAR(30) NOT NULL
        CHECK (
          media_type IN (
            'image',
            'video',
            'audio',
            'recording',
            'thumbnail',
            'diagnostic'
          )
        ),

      original_filename VARCHAR(255),
      storage_filename VARCHAR(255) NOT NULL,
      storage_path TEXT NOT NULL,

      mime_type VARCHAR(120),
      file_size BIGINT NOT NULL DEFAULT 0
        CHECK (file_size >= 0),

      file_hash CHAR(64),

      processing_status VARCHAR(20) NOT NULL DEFAULT 'pending'
        CHECK (
          processing_status IN (
            'pending',
            'processing',
            'ready',
            'failed',
            'deleted'
          )
        ),

      duration_seconds NUMERIC(12,3),
      width INTEGER,
      height INTEGER,

      metadata JSONB NOT NULL DEFAULT '{}'::jsonb,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      expires_at TIMESTAMPTZ,
      deleted_at TIMESTAMPTZ
    );

    CREATE INDEX IF NOT EXISTS idx_media_files_user
      ON media_files(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_media_files_device
      ON media_files(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_media_files_type
      ON media_files(media_type, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_media_files_status
      ON media_files(processing_status, created_at DESC);


    -- HLS STREAMS
    CREATE TABLE IF NOT EXISTS hls_streams (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      user_id UUID NOT NULL
        REFERENCES users(id) ON DELETE CASCADE,

      device_id UUID NOT NULL
        REFERENCES devices(id) ON DELETE CASCADE,

      media_session_id UUID
        REFERENCES media_sessions(id) ON DELETE SET NULL,

      source_media_id UUID
        REFERENCES media_files(id) ON DELETE SET NULL,

      stream_type VARCHAR(20) NOT NULL
        CHECK (
          stream_type IN (
            'camera',
            'screen',
            'audio',
            'video'
          )
        ),

      stream_status VARCHAR(20) NOT NULL DEFAULT 'initializing'
        CHECK (
          stream_status IN (
            'initializing',
            'active',
            'paused',
            'ended',
            'failed',
            'expired'
          )
        ),

      playlist_path TEXT,
      stream_directory TEXT,

      segment_duration_seconds SMALLINT NOT NULL DEFAULT 4
        CHECK (segment_duration_seconds BETWEEN 1 AND 20),

      playlist_window SMALLINT NOT NULL DEFAULT 6
        CHECK (playlist_window BETWEEN 2 AND 30),

      started_at TIMESTAMPTZ,
      ended_at TIMESTAMPTZ,

      expires_at TIMESTAMPTZ NOT NULL,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_hls_streams_device
      ON hls_streams(device_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_hls_streams_user
      ON hls_streams(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_hls_streams_status
      ON hls_streams(stream_status, expires_at);


    -- HLS SEGMENTS
    CREATE TABLE IF NOT EXISTS hls_segments (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      stream_id UUID NOT NULL
        REFERENCES hls_streams(id) ON DELETE CASCADE,

      segment_number BIGINT NOT NULL
        CHECK (segment_number >= 0),

      segment_filename VARCHAR(255) NOT NULL,
      storage_path TEXT NOT NULL,

      duration_seconds NUMERIC(8,3) NOT NULL
        CHECK (duration_seconds > 0),

      file_size BIGINT NOT NULL DEFAULT 0
        CHECK (file_size >= 0),

      file_hash CHAR(64),

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

      UNIQUE(stream_id, segment_number)
    );

    CREATE INDEX IF NOT EXISTS idx_hls_segments_stream
      ON hls_segments(stream_id, segment_number);


    -- MEDIA ACCESS AUDIT
    CREATE TABLE IF NOT EXISTS media_access_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

      media_file_id UUID
        REFERENCES media_files(id) ON DELETE SET NULL,

      stream_id UUID
        REFERENCES hls_streams(id) ON DELETE SET NULL,

      user_id UUID
        REFERENCES users(id) ON DELETE SET NULL,

      access_type VARCHAR(20) NOT NULL
        CHECK (
          access_type IN (
            'view',
            'download',
            'stream',
            'delete',
            'export'
          )
        ),

      access_status VARCHAR(20) NOT NULL DEFAULT 'success'
        CHECK (
          access_status IN (
            'success',
            'failed',
            'denied'
          )
        ),

      ip_address INET,
      details JSONB NOT NULL DEFAULT '{}'::jsonb,

      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );

    CREATE INDEX IF NOT EXISTS idx_media_access_user
      ON media_access_logs(user_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_media_access_file
      ON media_access_logs(media_file_id, created_at DESC);

    CREATE INDEX IF NOT EXISTS idx_media_access_stream
      ON media_access_logs(stream_id, created_at DESC);
  `,

  down: `
    DROP TABLE IF EXISTS media_access_logs;
    DROP TABLE IF EXISTS hls_segments;
    DROP TABLE IF EXISTS hls_streams;
    DROP TABLE IF EXISTS media_files;
  `
};
