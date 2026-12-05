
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

const { queryMock, envMock } = vi.hoisted(() => ({
  queryMock: vi.fn(),
  envMock: {
    API_PREFIX: "/api/v1",
    DUMP_ENABLED: false,
    DUMP_MAX_SIZE_MB: 25,
    DUMP_RETENTION_DAYS: 30
  }
}));

vi.mock("../src/config/database.js", () => ({
  database: {
    query: queryMock
  }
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
      id: "11111111-1111-4111-8111-111111111111",
      email: "test@example.com"
    };
  }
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

describe("DUMP API Routes", () => {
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
    queryMock.mockReset();
    envMock.DUMP_ENABLED = false;
  });

  it("rejects an invalid device ID in the reports query", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/dump/reports?deviceId=invalid"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe(
      "INVALID_DEVICE_ID"
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects report page sizes above 100", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/dump/reports?limit=101"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe(
      "INVALID_LIMIT"
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects invalid report offsets", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/dump/reports?offset=-1"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe(
      "INVALID_OFFSET"
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid report identifier", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/dump/reports/invalid"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe(
      "INVALID_REPORT_ID"
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid device identifier in settings", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/dump/devices/invalid/settings"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe(
      "INVALID_DEVICE_ID"
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid device ID on the upload endpoint", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/dump/devices/invalid/reports"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe(
      "INVALID_DEVICE_ID"
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects uploads when DUMP is globally disabled", async () => {
    envMock.DUMP_ENABLED = false;

    const response = await app.inject({
      method: "POST",
      url: `/api/v1/dump/devices/${DEVICE_ID}/reports`
    });

    expect(response.statusCode).toBe(503);
    expect(response.json().error.code).toBe(
      "DUMP_DISABLED"
    );
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the device is not owned by the user", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [],
      rowCount: 0
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/dump/devices/${DEVICE_ID}/settings`
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe(
      "DEVICE_NOT_FOUND"
    );
    expect(queryMock).toHaveBeenCalledOnce();
  });

  it("rejects invalid settings without updating the database", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: DEVICE_ID
        }
      ],
      rowCount: 1
    });

    const response = await app.inject({
      method: "PUT",
      url: `/api/v1/dump/devices/${DEVICE_ID}/settings`,
      payload: {
        enabled: true,
        autoUpload: false,
        maxSizeMb: 999,
        retentionDays: 30
      }
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe(
      "INVALID_DUMP_SETTINGS"
    );

    expect(queryMock).toHaveBeenCalledOnce();
  });

  it("returns an empty report list with pagination metadata", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [],
        rowCount: 0
      })
      .mockResolvedValueOnce({
        rows: [
          {
            total: "0"
          }
        ],
        rowCount: 1
      });

    const response = await app.inject({
      method: "GET",
      url: "/api/v1/dump/reports"
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.reports).toEqual([]);
    expect(body.data.total).toBe(0);
    expect(body.data.limit).toBe(50);
    expect(body.data.offset).toBe(0);
    expect(body.data.hasMore).toBe(false);

    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  it("returns a report detail only through the authenticated route", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: REPORT_ID,
          user_id: USER_ID,
          device_id: DEVICE_ID,
          report_name: "Diagnostic report",
          report_type: "diagnostic",
          file_name: "diagnostic.json",
          mime_type: "application/json",
          file_size_bytes: "128",
          hash_algorithm: "sha256",
          file_hash: "a".repeat(64),
          status: "verified",
          metadata: {},
          error_message: null,
          uploaded_at: new Date(),
          verified_at: new Date(),
          expires_at: null,
          created_at: new Date(),
          updated_at: new Date()
        }
      ],
      rowCount: 1
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/dump/reports/${REPORT_ID}`
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.report.id).toBe(REPORT_ID);
    expect(body.data.report.reportType).toBe(
      "diagnostic"
    );

    expect(body.data.report.storagePath).toBeUndefined();
    expect(body.data.report.fileHash).toBeUndefined();
  });
});
