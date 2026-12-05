
import { createHash } from "node:crypto";
import Fastify from "fastify";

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
  getDumpReportMock,
  recordDumpDownloadMock,
  readDumpFileMock
} = vi.hoisted(() => ({
  envMock: {
    API_PREFIX: "/api/v1",
    DUMP_ENABLED: true,
    DUMP_MAX_SIZE_MB: 25,
    DUMP_RETENTION_DAYS: 30,
    DUMP_STORAGE_PATH: "./private/dumps"
  },
  getDumpReportMock: vi.fn(),
  recordDumpDownloadMock: vi.fn(),
  readDumpFileMock: vi.fn()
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
  createDumpReport: vi.fn(),
  getDumpReport: getDumpReportMock,
  getDumpSettings: vi.fn(),
  listDumpReports: vi.fn(),
  ownsDumpDevice: vi.fn(),
  recordDumpDownload: recordDumpDownloadMock,
  updateDumpReportStatus: vi.fn(),
  updateDumpSettings: vi.fn()
}));

vi.mock("../src/modules/dump/dump_storage.js", () => ({
  storeDumpFile: vi.fn(),
  readDumpFile: readDumpFileMock,
  deleteDumpFile: vi.fn()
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

const CONTENT = Buffer.from("verified diagnostic dump");

const HASH = createHash("sha256")
  .update(CONTENT)
  .digest("hex");

function createReport(overrides: Record<string, unknown> = {}) {
  return {
    id: REPORT_ID,
    user_id: USER_ID,
    device_id: DEVICE_ID,
    report_name: "Diagnostic report",
    report_type: "diagnostic",
    file_name: "diagnostic.txt",
    storage_path: `${USER_ID}/${DEVICE_ID}/${REPORT_ID}.dump`,
    mime_type: "text/plain",
    file_size_bytes: String(CONTENT.length),
    hash_algorithm: "sha256",
    file_hash: HASH,
    status: "verified",
    metadata: {},
    error_message: null,
    uploaded_at: new Date(),
    verified_at: new Date(),
    expires_at: null,
    created_at: new Date(),
    updated_at: new Date(),
    ...overrides
  };
}

describe("DUMP download endpoint", () => {
  const app = Fastify({
    logger: false
  });

  beforeAll(async () => {
    await registerDumpRoutes(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    envMock.DUMP_ENABLED = true;

    getDumpReportMock.mockReset();
    recordDumpDownloadMock.mockReset();
    readDumpFileMock.mockReset();

    getDumpReportMock.mockResolvedValue(
      createReport()
    );

    readDumpFileMock.mockResolvedValue({
      content: CONTENT,
      fileSizeBytes: CONTENT.length,
      fileHash: HASH,
      hashAlgorithm: "sha256"
    });

    recordDumpDownloadMock.mockResolvedValue(true);
  });

  it("downloads a verified report with matching SHA-256", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/dump/reports/${REPORT_ID}/download`
    });

    expect(response.statusCode).toBe(200);
    expect(response.rawPayload).toEqual(CONTENT);

    expect(response.headers["content-type"]).toBe(
      "text/plain"
    );

    expect(response.headers["cache-control"]).toBe(
      "no-store"
    );

    expect(response.headers["x-content-type-options"]).toBe(
      "nosniff"
    );

    expect(response.headers["content-disposition"]).toContain(
      "diagnostic.txt"
    );

    expect(readDumpFileMock).toHaveBeenCalledOnce();

    expect(recordDumpDownloadMock).toHaveBeenCalledWith(
      USER_ID,
      REPORT_ID
    );
  });

  it("rejects reports that are not verified", async () => {
    getDumpReportMock.mockResolvedValue(
      createReport({
        status: "uploaded"
      })
    );

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/dump/reports/${REPORT_ID}/download`
    });

    expect(response.statusCode).toBe(409);
    expect(response.json().error.code).toBe(
      "DUMP_REPORT_NOT_VERIFIED"
    );

    expect(readDumpFileMock).not.toHaveBeenCalled();
    expect(recordDumpDownloadMock).not.toHaveBeenCalled();
  });

  it("rejects files whose SHA-256 does not match the report", async () => {
    readDumpFileMock.mockResolvedValue({
      content: CONTENT,
      fileSizeBytes: CONTENT.length,
      fileHash: "f".repeat(64),
      hashAlgorithm: "sha256"
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/dump/reports/${REPORT_ID}/download`
    });

    expect(response.statusCode).toBe(500);
    expect(response.json().error.code).toBe(
      "DUMP_FILE_INTEGRITY_FAILED"
    );

    expect(recordDumpDownloadMock).not.toHaveBeenCalled();
  });

  it("rejects expired reports", async () => {
    getDumpReportMock.mockResolvedValue(
      createReport({
        expires_at: new Date(Date.now() - 60_000)
      })
    );

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/dump/reports/${REPORT_ID}/download`
    });

    expect(response.statusCode).toBe(410);
    expect(response.json().error.code).toBe(
      "DUMP_REPORT_EXPIRED"
    );

    expect(readDumpFileMock).not.toHaveBeenCalled();
    expect(recordDumpDownloadMock).not.toHaveBeenCalled();
  });

  it("rejects downloads when DUMP is globally disabled", async () => {
    envMock.DUMP_ENABLED = false;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/dump/reports/${REPORT_ID}/download`
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe(
      "DUMP_DISABLED"
    );

    expect(getDumpReportMock).not.toHaveBeenCalled();
    expect(readDumpFileMock).not.toHaveBeenCalled();
  });
});
