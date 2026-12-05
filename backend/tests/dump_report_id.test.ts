
import {
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

const {
  databaseQueryMock,
  clientQueryMock,
  connectMock,
  releaseMock
} = vi.hoisted(() => ({
  databaseQueryMock: vi.fn(),
  clientQueryMock: vi.fn(),
  connectMock: vi.fn(),
  releaseMock: vi.fn()
}));

vi.mock("../src/config/database.js", () => ({
  database: {
    query: databaseQueryMock,
    connect: connectMock
  }
}));

import {
  createDumpReport
} from "../src/modules/dump/dump_service.js";

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

const DEVICE_ID =
  "22222222-2222-4222-8222-222222222222";

const REPORT_ID =
  "33333333-3333-4333-8333-333333333333";

describe("DUMP report ID consistency", () => {
  beforeEach(() => {
    databaseQueryMock.mockReset();
    clientQueryMock.mockReset();
    connectMock.mockReset();
    releaseMock.mockReset();

    databaseQueryMock.mockResolvedValue({
      rows: [
        {
          enabled: true,
          max_size_mb: 25,
          retention_days: 30,
          auto_upload: false
        }
      ],
      rowCount: 1
    });

    clientQueryMock
      .mockResolvedValueOnce({
        rows: [],
        rowCount: 0
      })
      .mockResolvedValueOnce({
        rows: [{ id: DEVICE_ID }],
        rowCount: 1
      })
      .mockResolvedValueOnce({
        rows: [{ id: REPORT_ID }],
        rowCount: 1
      })
      .mockResolvedValueOnce({
        rows: [],
        rowCount: 1
      })
      .mockResolvedValueOnce({
        rows: [],
        rowCount: 0
      });

    connectMock.mockResolvedValue({
      query: clientQueryMock,
      release: releaseMock
    });
  });

  it("persists the supplied report ID in the database insert", async () => {
    const report = await createDumpReport({
      id: REPORT_ID,
      userId: USER_ID,
      deviceId: DEVICE_ID,
      reportName: "Diagnostic report",
      reportType: "diagnostic",
      fileName: "diagnostic.json",
      storagePath: `${USER_ID}/${DEVICE_ID}/${REPORT_ID}.dump`,
      mimeType: "application/json",
      fileSizeBytes: 128,
      fileHash: "a".repeat(64),
      metadata: {
        integrityVerified: true
      }
    });

    expect(report.id).toBe(REPORT_ID);

    const insertCall = clientQueryMock.mock.calls.find(
      ([sql]) =>
        typeof sql === "string" &&
        sql.includes("INSERT INTO dump_reports")
    );

    expect(insertCall).toBeDefined();
    expect(insertCall?.[1][0]).toBe(REPORT_ID);

    expect(clientQueryMock).toHaveBeenCalledTimes(5);
    expect(releaseMock).toHaveBeenCalledOnce();
  });

  it("rejects an invalid supplied report ID before database access", async () => {
    await expect(
      createDumpReport({
        id: "invalid-report-id",
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportName: "Diagnostic report",
        reportType: "diagnostic",
        fileName: "diagnostic.json",
        storagePath: "diagnostic.dump",
        mimeType: "application/json",
        fileSizeBytes: 128,
        fileHash: "a".repeat(64)
      })
    ).rejects.toThrow("Invalid DUMP report ID");

    expect(databaseQueryMock).not.toHaveBeenCalled();
    expect(connectMock).not.toHaveBeenCalled();
  });
});
