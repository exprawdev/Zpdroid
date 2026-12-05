
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

const { queryMock } = vi.hoisted(() => ({
  queryMock: vi.fn()
}));

vi.mock("../src/config/database.js", () => ({
  database: {
    query: queryMock
  }
}));

process.env.NODE_ENV = "test";
process.env.DUMP_ENABLED = "true";
process.env.DUMP_MAX_SIZE_MB = "25";
process.env.DUMP_RETENTION_DAYS = "30";

const { env } = await import("../src/config/env.js");

const {
  getGlobalDumpSettings
} = await import("../src/modules/dump/dump_global_settings.js");

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

describe("Global DUMP Settings", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  it("returns safe defaults when no global settings exist", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [],
      rowCount: 0
    });

    const settings = await getGlobalDumpSettings(USER_ID);

    expect(settings).toEqual({
      enabled: env.DUMP_ENABLED,
      maxSizeMb: Math.min(25, env.DUMP_MAX_SIZE_MB),
      retentionDays: env.DUMP_RETENTION_DAYS,
      autoUpload: false
    });

    expect(queryMock).toHaveBeenCalledOnce();
    expect(queryMock.mock.calls[0][1]).toEqual([USER_ID]);
  });

  it("reads saved global settings and enforces server limits", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          enabled: true,
          max_size_mb: 100,
          retention_days: 60,
          auto_upload: true
        }
      ],
      rowCount: 1
    });

    const settings = await getGlobalDumpSettings(USER_ID);

    expect(settings).toEqual({
      enabled: env.DUMP_ENABLED,
      maxSizeMb: Math.min(100, env.DUMP_MAX_SIZE_MB),
      retentionDays: Math.min(60, env.DUMP_RETENTION_DAYS),
      autoUpload: true
    });
  });

  it("keeps DUMP disabled when the server disables it", async () => {
    process.env.DUMP_ENABLED = "false";
    vi.resetModules();

    try {
      const { getGlobalDumpSettings: getSettings } =
        await import("../src/modules/dump/dump_global_settings.js");

      queryMock.mockResolvedValueOnce({
        rows: [
          {
            enabled: true,
            max_size_mb: 10,
            retention_days: 7,
            auto_upload: false
          }
        ],
        rowCount: 1
      });

      const settings = await getSettings(USER_ID);

      expect(settings.enabled).toBe(false);
    } finally {
      process.env.DUMP_ENABLED = "true";
      vi.resetModules();
    }
  });

  it("rejects an invalid user ID without querying the database", async () => {
    await expect(
      getGlobalDumpSettings("invalid-user-id")
    ).rejects.toThrow("Invalid user ID");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("only queries global settings for the requested user", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [],
      rowCount: 0
    });

    await getGlobalDumpSettings(USER_ID);

    const [sql, values] = queryMock.mock.calls[0];

    expect(sql).toContain("WHERE user_id = $1");
    expect(sql).toContain("AND device_id IS NULL");
    expect(values).toEqual([USER_ID]);
  });
});
