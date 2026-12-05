
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

const {
  databaseQueryMock,
  databaseConnectMock,
  clientQueryMock,
  clientReleaseMock,
  deleteDumpFileMock
} = vi.hoisted(() => ({
  databaseQueryMock: vi.fn(),
  databaseConnectMock: vi.fn(),
  clientQueryMock: vi.fn(),
  clientReleaseMock: vi.fn(),
  deleteDumpFileMock: vi.fn()
}));

vi.mock("../src/config/database.js", () => ({
  database: {
    query: databaseQueryMock,
    connect: databaseConnectMock
  }
}));

vi.mock("../src/modules/dump/dump_storage.js", () => ({
  deleteDumpFile: deleteDumpFileMock
}));

import {
  cleanupExpiredDumpReports
} from "../src/modules/dump/dump_retention.js";

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

const DEVICE_ID =
  "22222222-2222-4222-8222-222222222222";

const REPORT_ID =
  "33333333-3333-4333-8333-333333333333";

const REPORT = {
  id: REPORT_ID,
  user_id: USER_ID,
  device_id: DEVICE_ID
};

function setupSuccessfulTransaction(): void {
  clientQueryMock
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({
      rows: [REPORT]
    })
    .mockResolvedValueOnce({
      rowCount: 1,
      rows: [{ id: REPORT_ID }]
    })
    .mockResolvedValueOnce({})
    .mockResolvedValueOnce({});
}

describe("DUMP retention cleanup", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    databaseQueryMock.mockResolvedValue({
      rows: [REPORT]
    });

    databaseConnectMock.mockResolvedValue({
      query: clientQueryMock,
      release: clientReleaseMock
    });

    deleteDumpFileMock.mockResolvedValue(true);

    setupSuccessfulTransaction();
  });

  it("deletes expired files and records an expiration event", async () => {
    const result = await cleanupExpiredDumpReports();

    expect(result).toEqual({
      scanned: 1,
      deleted: 1,
      failed: 0,
      skipped: 0
    });

    expect(databaseQueryMock).toHaveBeenCalledOnce();

    expect(databaseQueryMock).toHaveBeenCalledWith(
      expect.stringContaining("expires_at <= NOW()"),
      [100]
    );

    expect(deleteDumpFileMock).toHaveBeenCalledWith({
      userId: USER_ID,
      deviceId: DEVICE_ID,
      reportId: REPORT_ID
    });

    expect(clientQueryMock).toHaveBeenCalledWith(
      "BEGIN"
    );

    expect(clientQueryMock).toHaveBeenCalledWith(
      "COMMIT"
    );

    expect(
      clientQueryMock.mock.calls.some(
        call =>
          typeof call[0] === "string" &&
          call[0].includes("INSERT INTO dump_events")
      )
    ).toBe(true);

    expect(clientReleaseMock).toHaveBeenCalledOnce();
  });

  it("skips reports that are no longer eligible for deletion", async () => {
    clientQueryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: []
      })
      .mockResolvedValueOnce({});

    const result = await cleanupExpiredDumpReports();

    expect(result).toEqual({
      scanned: 1,
      deleted: 0,
      failed: 0,
      skipped: 1
    });

    expect(deleteDumpFileMock).not.toHaveBeenCalled();

    expect(clientQueryMock).toHaveBeenCalledWith(
      "ROLLBACK"
    );

    expect(clientReleaseMock).toHaveBeenCalledOnce();
  });

  it("rolls back and counts a failed file deletion", async () => {
    deleteDumpFileMock.mockRejectedValue(
      new Error("Filesystem deletion failed")
    );

    clientQueryMock
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [REPORT]
      })
      .mockResolvedValueOnce({});

    const result = await cleanupExpiredDumpReports();

    expect(result).toEqual({
      scanned: 1,
      deleted: 0,
      failed: 1,
      skipped: 0
    });

    expect(clientQueryMock).toHaveBeenCalledWith(
      "ROLLBACK"
    );

    expect(
      clientQueryMock.mock.calls.some(
        call =>
          typeof call[0] === "string" &&
          call[0].includes("UPDATE dump_reports")
      )
    ).toBe(false);

    expect(clientReleaseMock).toHaveBeenCalledOnce();
  });

  it("continues when the expired file is already missing", async () => {
    deleteDumpFileMock.mockResolvedValue(false);

    const result = await cleanupExpiredDumpReports();

    expect(result).toEqual({
      scanned: 1,
      deleted: 1,
      failed: 0,
      skipped: 0
    });

    expect(clientQueryMock).toHaveBeenCalledWith(
      "COMMIT"
    );
  });

  it("uses the requested batch size", async () => {
    await cleanupExpiredDumpReports(25);

    expect(databaseQueryMock).toHaveBeenCalledWith(
      expect.stringContaining("LIMIT $1"),
      [25]
    );
  });

  it("rejects a batch size that is not an integer", async () => {
    await expect(
      cleanupExpiredDumpReports(1.5)
    ).rejects.toThrow(
      "DUMP retention batch size must be an integer"
    );

    expect(databaseQueryMock).not.toHaveBeenCalled();
  });

  it("rejects a batch size outside the allowed range", async () => {
    await expect(
      cleanupExpiredDumpReports(1001)
    ).rejects.toThrow(
      "DUMP retention batch size must be between 1 and 1000"
    );

    expect(databaseQueryMock).not.toHaveBeenCalled();
  });
});
