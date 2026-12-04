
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

const { queryMock } = vi.hoisted(() => ({
  queryMock: vi.fn()
}));

vi.mock("../src/config/database.js", () => ({
  database: {
    query: queryMock
  }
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

process.env.NODE_ENV = "test";
process.env.DATABASE_PASSWORD = "test_database_password";
process.env.JWT_SECRET =
  "test_only_secret_key_for_zpdroid_backend_123456789";

import {
  registerGeofenceRoutes
} from "../src/modules/devices/geofences.js";

const GEOFENCE_ID =
  "22222222-2222-4222-8222-222222222222";

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

const EVENT_ID =
  "33333333-3333-4333-8333-333333333333";

describe("Geofence Event History Pagination", () => {
  const app = Fastify({
    logger: false
  });

  beforeAll(async () => {
    await registerGeofenceRoutes(app);
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    queryMock.mockReset();
  });

  function mockGeofenceOwnership() {
    queryMock.mockResolvedValueOnce({
      rows: [
        {
          id: GEOFENCE_ID
        }
      ]
    });
  }

  function createEvent(
    id: string,
    timestamp: string
  ) {
    return {
      id,
      geofence_id: GEOFENCE_ID,
      device_id: "device-001",
      event_type: "enter" as const,
      latitude: -6.2,
      longitude: 106.816666,
      occurred_at: new Date(timestamp),
      created_at: new Date(timestamp),
      cursor_occurred_at: timestamp
    };
  }

  it("uses 100 records as the default page size", async () => {
    mockGeofenceOwnership();

    queryMock.mockResolvedValueOnce({
      rows: []
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/geofences/${GEOFENCE_ID}/events`
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.limit).toBe(100);
    expect(body.data.total).toBe(0);
    expect(body.data.hasMore).toBe(false);
    expect(body.data.nextCursor).toBeNull();
    expect(body.data.maximumHistoryRecords).toBe(10000);
  });

  it("accepts the maximum page size of 500", async () => {
    mockGeofenceOwnership();

    queryMock.mockResolvedValueOnce({
      rows: []
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/geofences/${GEOFENCE_ID}/events?limit=500`
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.limit).toBe(500);
  });

  it("rejects page sizes above 500", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/geofences/${GEOFENCE_ID}/events?limit=501`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_LIMIT");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects invalid page sizes", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/geofences/${GEOFENCE_ID}/events?limit=abc`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_LIMIT");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("preserves microsecond precision in the next cursor", async () => {
    const timestamp =
      "2026-12-05T10:20:30.123456Z";

    mockGeofenceOwnership();

    queryMock.mockResolvedValueOnce({
      rows: [
        createEvent(EVENT_ID, timestamp),
        createEvent(
          "44444444-4444-4444-8444-444444444444",
          "2026-12-05T10:20:29.123456Z"
        )
      ]
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/geofences/${GEOFENCE_ID}/events?limit=1`
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.data.hasMore).toBe(true);
    expect(body.data.nextCursor).toBe(
      `${timestamp},${EVENT_ID}`
    );

    expect(body.data.events).toHaveLength(1);
    expect(
      body.data.events[0].cursor_occurred_at
    ).toBeUndefined();
  });

  it("passes the exact microsecond cursor to PostgreSQL", async () => {
    const timestamp =
      "2026-12-05T10:20:30.123456Z";

    mockGeofenceOwnership();

    queryMock.mockResolvedValueOnce({
      rows: []
    });

    const response = await app.inject({
      method: "GET",
      url:
        `/api/v1/geofences/${GEOFENCE_ID}/events` +
        `?limit=100&cursor=${timestamp}%2C${EVENT_ID}`
    });

    expect(response.statusCode).toBe(200);

    const [sql, parameters] = queryMock.mock.calls[1];

    expect(sql).toContain("cursor_occurred_at");
    expect(sql).toContain(
      "(occurred_at, id) <"
    );

    expect(parameters[3]).toBe(timestamp);
    expect(parameters[4]).toBe(EVENT_ID);
    expect(parameters[5]).toBe(101);
  });

  it("rejects cursors without six-digit microseconds", async () => {
    const response = await app.inject({
      method: "GET",
      url:
        `/api/v1/geofences/${GEOFENCE_ID}/events` +
        `?cursor=2026-12-05T10:20:30.123Z%2C${EVENT_ID}`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_CURSOR");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects invalid cursor identifiers", async () => {
    const response = await app.inject({
      method: "GET",
      url:
        `/api/v1/geofences/${GEOFENCE_ID}/events` +
        "?cursor=2026-12-05T10:20:30.123456Z,invalid"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_CURSOR");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects invalid geofence identifiers", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/geofences/invalid/events"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_GEOFENCE_ID");
    expect(queryMock).not.toHaveBeenCalled();
  });

  it("returns 404 when the geofence does not belong to the user", async () => {
    queryMock.mockResolvedValueOnce({
      rows: []
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/geofences/${GEOFENCE_ID}/events`
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("GEOFENCE_NOT_FOUND");
    expect(queryMock).toHaveBeenCalledOnce();
  });
});
