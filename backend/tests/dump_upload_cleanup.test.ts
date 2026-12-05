
import Fastify from "fastify";
import multipart from "@fastify/multipart";

import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

const {
  envMock,
  getDumpSettingsMock,
  ownsDumpDeviceMock,
  storeDumpFileMock,
  readDumpFileMock,
  deleteDumpFileMock,
  createDumpReportMock,
  updateDumpReportStatusMock
} = vi.hoisted(() => ({
  envMock: {
    API_PREFIX: "/api/v1",
    DUMP_ENABLED: true,
    DUMP_MAX_SIZE_MB: 25,
    DUMP_RETENTION_DAYS: 30,
    DUMP_STORAGE_PATH: "./private/dumps"
  },
  getDumpSettingsMock: vi.fn(),
  ownsDumpDeviceMock: vi.fn(),
  storeDumpFileMock: vi.fn(),
  readDumpFileMock: vi.fn(),
  deleteDumpFileMock: vi.fn(),
  createDumpReportMock: vi.fn(),
  updateDumpReportStatusMock: vi.fn()
}));

vi.mock("../src/config/env.js", () => ({
  env: envMock
}));

vi.mock("../src/modules/authentication/authentication.js", () => ({
  authenticate: async (
    request: {
      authUser?: {
        id: string;
        email: string;
      };
    }
  ) => {
    request.authUser = {
      id: USER_ID,
      email: "test@example.com"
    };
  }
}));

vi.mock("../src/modules/dump/dump_service.js", () => ({
  createDumpReport: createDumpReportMock,
  getDumpReport: vi.fn(),
  getDumpSettings: getDumpSettingsMock,
  listDumpReports: vi.fn(),
  ownsDumpDevice: ownsDumpDeviceMock,
  recordDumpDownload: vi.fn(),
  updateDumpReportStatus: updateDumpReportStatusMock,
  updateDumpSettings: vi.fn()
}));

vi.mock("../src/modules/dump/dump_storage.js", () => ({
  storeDumpFile: storeDumpFileMock,
  readDumpFile: readDumpFileMock,
  deleteDumpFile: deleteDumpFileMock
}));

import {
  registerDumpRoutes
} from "../src/modules/dump/dump_routes.js";

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

const DEVICE_ID =
  "22222222-2222-4222-8222-222222222222";

const REPORT_ID =
  "33333333-3333-4333-8333-333333333333";

const CONTENT = Buffer.from(
  '{"diagnostic":"test"}'
);

const FILE_HASH =
  "a".repeat(64);

const REPORT = {
  id: REPORT_ID,
  user_id: USER_ID,
  device_id: DEVICE_ID,
  report_name: "diagnostic",
  report_type: "diagnostic" as const,
  file_name: "diagnostic.json",
  storage_path: `${USER_ID}/${DEVICE_ID}/${REPORT_ID}.dump`,
  mime_type: "application/json",
  file_size_bytes: String(CONTENT.length),
  hash_algorithm: "sha256",
  file_hash: FILE_HASH,
  status: "pending" as const,
  metadata: {},
  error_message: null,
  uploaded_at: new Date(),
  verified_at: null,
  expires_at: null,
  created_at: new Date(),
  updated_at: new Date()
};

function createMultipartPayload(): {
  payload: string;
  headers: Record<string, string>;
} {
  const boundary = "dump-cleanup-test-boundary";

  const payload = [
    `--${boundary}`,
    'Content-Disposition: form-data; name="file"; filename="diagnostic.json"',
    "Content-Type: application/json",
    "",
    CONTENT.toString("utf8"),
    `--${boundary}--`,
    ""
  ].join("\r\n");

  return {
    payload,
    headers: {
      "content-type": `multipart/form-data; boundary=${boundary}`
    }
  };
}

describe("DUMP upload cleanup", () => {
  const app = Fastify({
    logger: false
  });

  beforeAll(async () => {
    await app.register(multipart, {
      limits: {
        fileSize: 25 * 1024 * 1024,
        files: 1
      }
    });

    await registerDumpRoutes(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    vi.clearAllMocks();

    envMock.DUMP_ENABLED = true;

    getDumpSettingsMock.mockResolvedValue({
      enabled: true,
      maxSizeMb: 25,
      retentionDays: 30,
      autoUpload: false
    });

    ownsDumpDeviceMock.mockResolvedValue(true);

    storeDumpFileMock.mockResolvedValue({
      storagePath: REPORT.storage_path,
      fileSizeBytes: CONTENT.length,
      fileHash: FILE_HASH,
      hashAlgorithm: "sha256"
    });

    readDumpFileMock.mockResolvedValue({
      content: CONTENT,
      fileSizeBytes: CONTENT.length,
      fileHash: FILE_HASH,
      hashAlgorithm: "sha256"
    });

    deleteDumpFileMock.mockResolvedValue(true);

    createDumpReportMock.mockResolvedValue({
      ...REPORT
    });

    updateDumpReportStatusMock.mockResolvedValue({
      ...REPORT,
      status: "uploaded"
    });
  });

  it("deletes the stored file when report creation fails", async () => {
    createDumpReportMock.mockRejectedValue(
      new Error("Database insert failed")
    );

    const multipartPayload = createMultipartPayload();

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/dump/devices/${DEVICE_ID}/reports`,
      payload: multipartPayload.payload,
      headers: multipartPayload.headers
    });

    expect(response.statusCode).toBe(500);

    expect(response.json().error.code).toBe(
      "DUMP_REPORT_CREATION_FAILED"
    );

    expect(storeDumpFileMock).toHaveBeenCalledOnce();
    expect(createDumpReportMock).toHaveBeenCalledOnce();

    expect(deleteDumpFileMock).toHaveBeenCalledWith({
      userId: USER_ID,
      deviceId: DEVICE_ID,
      reportId: expect.any(String)
    });

    expect(updateDumpReportStatusMock).not.toHaveBeenCalled();
  });

  it("attempts to mark the report failed and deletes the file when upload status update fails", async () => {
    updateDumpReportStatusMock
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(null);

    const multipartPayload = createMultipartPayload();

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/dump/devices/${DEVICE_ID}/reports`,
      payload: multipartPayload.payload,
      headers: multipartPayload.headers
    });

    expect(response.statusCode).toBe(500);

    expect(response.json().error.code).toBe(
      "DUMP_STATUS_UPDATE_FAILED"
    );

    expect(updateDumpReportStatusMock).toHaveBeenCalledTimes(2);

    expect(updateDumpReportStatusMock).toHaveBeenNthCalledWith(
      2,
      USER_ID,
      REPORT_ID,
      "failed",
      {
        errorMessage:
          "DUMP upload status or verification update failed"
      }
    );

    expect(deleteDumpFileMock).toHaveBeenCalledWith({
      userId: USER_ID,
      deviceId: DEVICE_ID,
      reportId: expect.any(String)
    });
  });

  it("attempts cleanup when verification status update throws an error", async () => {
    updateDumpReportStatusMock
      .mockResolvedValueOnce({
        ...REPORT,
        status: "uploaded"
      })
      .mockRejectedValueOnce(
        new Error("Verification update failed")
      )
      .mockResolvedValueOnce(null);

    const multipartPayload = createMultipartPayload();

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/dump/devices/${DEVICE_ID}/reports`,
      payload: multipartPayload.payload,
      headers: multipartPayload.headers
    });

    expect(response.statusCode).toBe(500);

    expect(response.json().error.code).toBe(
      "DUMP_STATUS_UPDATE_FAILED"
    );

    expect(updateDumpReportStatusMock).toHaveBeenCalledTimes(3);

    expect(updateDumpReportStatusMock).toHaveBeenNthCalledWith(
      3,
      USER_ID,
      REPORT_ID,
      "failed",
      {
        errorMessage:
          "DUMP upload status or verification update failed"
      }
    );

    expect(deleteDumpFileMock).toHaveBeenCalledWith({
      userId: USER_ID,
      deviceId: DEVICE_ID,
      reportId: expect.any(String)
    });
  });
});
