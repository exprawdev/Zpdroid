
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

import {
  getDumpSettings,
  listDumpReports,
  ownsDumpDevice,
  updateDumpSettings
} from "../src/modules/dump/dump_service.js";

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

const DEVICE_ID =
  "22222222-2222-4222-8222-222222222222";

describe("DUMP Service", () => {
  beforeEach(() => {
    queryMock.mockReset();
  });

  describe("ownsDumpDevice", () => {
    it("rejects invalid IDs without querying the database", async () => {
      const result = await ownsDumpDevice(
        USER_ID,
        "invalid-device-id"
      );

      expect(result).toBe(false);
      expect(queryMock).not.toHaveBeenCalled();
    });

    it("returns true when the device belongs to the user", async () => {
      queryMock.mockResolvedValueOnce({
        rows: [{ id: DEVICE_ID }],
        rowCount: 1
      });

      const result = await ownsDumpDevice(
        USER_ID,
        DEVICE_ID
      );

      expect(result).toBe(true);
      expect(queryMock).toHaveBeenCalledOnce();

      expect(queryMock.mock.calls[0][1]).toEqual([
        DEVICE_ID,
        USER_ID
      ]);
    });

    it("returns false when the device does not belong to the user", async () => {
      queryMock.mockResolvedValueOnce({
        rows: [],
        rowCount: 0
      });

      const result = await ownsDumpDevice(
        USER_ID,
        DEVICE_ID
      );

      expect(result).toBe(false);
      expect(queryMock).toHaveBeenCalledOnce();
    });
  });

  describe("getDumpSettings", () => {
    it("returns safe default settings when no record exists", async () => {
      queryMock.mockResolvedValueOnce({
        rows: [],
        rowCount: 0
      });

      const settings = await getDumpSettings(
        USER_ID,
        DEVICE_ID
      );

      expect(settings).toEqual({
        enabled: true,
        maxSizeMb: 25,
        retentionDays: 30,
        autoUpload: false
      });

      expect(queryMock).toHaveBeenCalledOnce();
    });

    it("returns saved settings within server-enforced limits", async () => {
      queryMock.mockResolvedValueOnce({
        rows: [
          {
            enabled: false,
            max_size_mb: 100,
            retention_days: 60,
            auto_upload: true
          }
        ],
        rowCount: 1
      });

      const settings = await getDumpSettings(
        USER_ID,
        DEVICE_ID
      );

      expect(settings).toEqual({
        enabled: false,
        maxSizeMb: 25,
        retentionDays: 30,
        autoUpload: true
      });
    });

    it("rejects invalid user or device IDs", async () => {
      await expect(
        getDumpSettings("invalid-user", DEVICE_ID)
      ).rejects.toThrow("Invalid user or device ID");

      await expect(
        getDumpSettings(USER_ID, "invalid-device")
      ).rejects.toThrow("Invalid user or device ID");

      expect(queryMock).not.toHaveBeenCalled();
    });
  });

  describe("updateDumpSettings", () => {
    const validSettings = {
      enabled: true,
      maxSizeMb: 50,
      retentionDays: 30,
      autoUpload: false
    };

    it("rejects a maximum size below the allowed range", async () => {
      await expect(
        updateDumpSettings(
          USER_ID,
          DEVICE_ID,
          {
            ...validSettings,
            maxSizeMb: 0
          }
        )
      ).rejects.toThrow(
        "Maximum DUMP size must be between 1 and 500 MB"
      );

      expect(queryMock).not.toHaveBeenCalled();
    });

    it("rejects a maximum size above the allowed range", async () => {
      await expect(
        updateDumpSettings(
          USER_ID,
          DEVICE_ID,
          {
            ...validSettings,
            maxSizeMb: 501
          }
        )
      ).rejects.toThrow(
        "Maximum DUMP size must be between 1 and 500 MB"
      );

      expect(queryMock).not.toHaveBeenCalled();
    });

    it("rejects retention outside the allowed range", async () => {
      await expect(
        updateDumpSettings(
          USER_ID,
          DEVICE_ID,
          {
            ...validSettings,
            retentionDays: 366
          }
        )
      ).rejects.toThrow(
        "Retention must be between 1 and 365 days"
      );

      expect(queryMock).not.toHaveBeenCalled();
    });

    it("does not update settings for a device owned by another user", async () => {
      queryMock.mockResolvedValueOnce({
        rows: [],
        rowCount: 0
      });

      await expect(
        updateDumpSettings(
          USER_ID,
          DEVICE_ID,
          validSettings
        )
      ).rejects.toThrow("Device not found");

      expect(queryMock).toHaveBeenCalledOnce();
    });

    it("saves device settings and returns server-enforced limits", async () => {
      queryMock
        .mockResolvedValueOnce({
          rows: [{ id: DEVICE_ID }],
          rowCount: 1
        })
        .mockResolvedValueOnce({
          rows: [
            {
              enabled: true,
              max_size_mb: 50,
              retention_days: 30,
              auto_upload: false
            }
          ],
          rowCount: 1
        });

      const settings = await updateDumpSettings(
        USER_ID,
        DEVICE_ID,
        validSettings
      );

      expect(settings).toEqual({
        enabled: true,
        maxSizeMb: 25,
        retentionDays: 30,
        autoUpload: false
      });

      expect(queryMock).toHaveBeenCalledTimes(2);

      expect(queryMock.mock.calls[0][1]).toEqual([
        DEVICE_ID,
        USER_ID
      ]);

      expect(queryMock.mock.calls[1][1]).toEqual([
        USER_ID,
        DEVICE_ID,
        true,
        50,
        30,
        false
      ]);
    });

    it("upserts global settings using the partial unique index", async () => {
      queryMock.mockResolvedValueOnce({
        rows: [
          {
            enabled: true,
            max_size_mb: 50,
            retention_days: 30,
            auto_upload: false
          }
        ],
        rowCount: 1
      });

      const settings = await updateDumpSettings(
        USER_ID,
        null,
        validSettings
      );

      expect(settings).toEqual({
        enabled: true,
        maxSizeMb: 25,
        retentionDays: 30,
        autoUpload: false
      });

      expect(queryMock).toHaveBeenCalledOnce();

      const [sql, values] = queryMock.mock.calls[0];

      expect(sql).toContain(
        "ON CONFLICT (user_id) WHERE device_id IS NULL"
      );

      expect(sql).not.toContain(
        "ON CONFLICT (user_id, device_id)"
      );

      expect(values).toEqual([
        USER_ID,
        true,
        50,
        30,
        false
      ]);
    });
  });

  describe("listDumpReports", () => {
    it("returns reports and total count", async () => {
      const report = {
        id: "33333333-3333-4333-8333-333333333333",
        user_id: USER_ID,
        device_id: DEVICE_ID,
        report_name: "Diagnostic report",
        report_type: "diagnostic",
        file_name: "diagnostic.json",
        storage_path: "private/diagnostic.json",
        mime_type: "application/json",
        file_size_bytes: "128",
        hash_algorithm: "sha256",
        file_hash: "a".repeat(64),
        status: "uploaded",
        metadata: {},
        error_message: null,
        uploaded_at: new Date(),
        verified_at: null,
        expires_at: null,
        created_at: new Date(),
        updated_at: new Date()
      };

      queryMock
        .mockResolvedValueOnce({
          rows: [report],
          rowCount: 1
        })
        .mockResolvedValueOnce({
          rows: [{ total: "12" }],
          rowCount: 1
        });

      const result = await listDumpReports(
        USER_ID,
        {
          deviceId: DEVICE_ID,
          limit: 10,
          offset: 5
        }
      );

      expect(result.reports).toHaveLength(1);
      expect(result.reports[0].id).toBe(report.id);
      expect(result.total).toBe(12);

      expect(queryMock).toHaveBeenCalledTimes(2);

      expect(queryMock.mock.calls[0][1]).toEqual([
        USER_ID,
        DEVICE_ID,
        10,
        5
      ]);

      expect(queryMock.mock.calls[1][1]).toEqual([
        USER_ID,
        DEVICE_ID
      ]);
    });

    it("uses default pagination values", async () => {
      queryMock
        .mockResolvedValueOnce({
          rows: [],
          rowCount: 0
        })
        .mockResolvedValueOnce({
          rows: [{ total: "0" }],
          rowCount: 1
        });

      const result = await listDumpReports(USER_ID);

      expect(result).toEqual({
        reports: [],
        total: 0
      });

      expect(queryMock.mock.calls[0][1]).toEqual([
        USER_ID,
        null,
        50,
        0
      ]);
    });

    it("rejects an invalid user ID", async () => {
      await expect(
        listDumpReports("invalid-user")
      ).rejects.toThrow("Invalid user ID");

      expect(queryMock).not.toHaveBeenCalled();
    });

    it("rejects an invalid device ID", async () => {
      await expect(
        listDumpReports(
          USER_ID,
          {
            deviceId: "invalid-device"
          }
        )
      ).rejects.toThrow("Invalid device ID");

      expect(queryMock).not.toHaveBeenCalled();
    });
  });
});
