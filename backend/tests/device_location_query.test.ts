
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

import Fastify from "fastify";
import type { FastifyRequest } from "fastify";

const { queryMock } = vi.hoisted(() => ({
  queryMock: vi.fn()
}));

vi.mock("../src/config/database.js", () => ({
  database: {
    query: queryMock
  }
}));

vi.mock("../src/config/env.js", () => ({
  env: {
    API_PREFIX: "/api/v1"
  }
}));

vi.mock("../src/modules/authentication/authentication.js", () => ({
  authenticate: vi.fn(async (request: FastifyRequest) => {
    (
      request as FastifyRequest & {
        authUser?: { id: string };
      }
    ).authUser = {
      id: "user-001"
    };
  })
}));

import {
  registerDeviceLocationQueryRoutes
} from "../src/modules/devices/device_location_query.js";

describe("Device Location Query Routes", () => {
  let app: ReturnType<typeof Fastify>;

  const deviceId = "123e4567-e89b-42d3-a456-426614174000";
  const locationId = "123e4567-e89b-42d3-a456-426614174001";
  const secondLocationId = "123e4567-e89b-42d3-a456-426614174002";

  const cursorTimestamp = "2026-12-05T10:20:30.123456Z";

  const location = {
    id: locationId,
    device_id: deviceId,
    latitude: -6.2,
    longitude: 106.816666,
    accuracy: 12,
    altitude: 15,
    speed: 2,
    heading: 90,
    recorded_at: new Date(cursorTimestamp),
    received_at: new Date(),
    cursor_recorded_at: cursorTimestamp
  };

  beforeEach(async () => {
    queryMock.mockReset();

    app = Fastify({
      logger: false
    });

    await registerDeviceLocationQueryRoutes(app);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  it("returns the latest device location", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [location]
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/location`
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.deviceId).toBe(deviceId);
    expect(body.data.location.id).toBe(locationId);
    expect(body.data.location.accuracy).toBe(12);

    expect(queryMock).toHaveBeenCalledOnce();
  });

  it("returns null when a paired device has no location", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: []
      })
      .mockResolvedValueOnce({
        rows: [{ id: deviceId }]
      });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/location`
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.location).toBeNull();

    expect(queryMock).toHaveBeenCalledTimes(2);
  });

  it("rejects an invalid device ID", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/api/v1/devices/invalid-id/location"
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_DEVICE_ID");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("does not expose a device that is not owned by the user", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: []
      })
      .mockResolvedValueOnce({
        rows: []
      });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/location`
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("DEVICE_NOT_FOUND");
  });

  it("returns device location history with default page size 100", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ id: deviceId }]
      })
      .mockResolvedValueOnce({
        rows: [location]
      });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations`
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.deviceId).toBe(deviceId);
    expect(body.data.locations).toHaveLength(1);
    expect(body.data.total).toBe(1);
    expect(body.data.limit).toBe(100);
    expect(body.data.maximumHistoryRecords).toBe(10000);
    expect(body.data.hasMore).toBe(false);
    expect(body.data.nextCursor).toBeNull();

    const parameters = queryMock.mock.calls[1][1];

    expect(parameters[1]).toBeNull();
    expect(parameters[2]).toBeNull();
    expect(parameters[3]).toBe(101);
  });

  it("supports a custom page size", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ id: deviceId }]
      })
      .mockResolvedValueOnce({
        rows: [location]
      });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?limit=50`
    });

    expect(response.statusCode).toBe(200);
    expect(response.json().data.limit).toBe(50);

    const parameters = queryMock.mock.calls[1][1];

    expect(parameters[3]).toBe(51);
  });

  it("rejects a page size greater than 500", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?limit=501`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_LIMIT");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects zero and negative page sizes", async () => {
    for (const limit of ["0", "-1"]) {
      const response = await app.inject({
        method: "GET",
        url: `/api/v1/devices/${deviceId}/locations?limit=${limit}`
      });

      expect(response.statusCode).toBe(400);
      expect(response.json().error.code).toBe("INVALID_LIMIT");
    }

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects non-numeric page sizes", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?limit=invalid`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_LIMIT");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("returns a next cursor with exact microsecond precision", async () => {
    const secondLocation = {
      ...location,
      id: secondLocationId,
      recorded_at: new Date("2026-12-05T10:20:29.999999Z"),
      cursor_recorded_at: "2026-12-05T10:20:29.999999Z"
    };

    queryMock
      .mockResolvedValueOnce({
        rows: [{ id: deviceId }]
      })
      .mockResolvedValueOnce({
        rows: [location, secondLocation]
      });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?limit=1`
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.data.locations).toHaveLength(1);
    expect(body.data.hasMore).toBe(true);
    expect(body.data.nextCursor).toBe(
      `${cursorTimestamp},${locationId}`
    );
  });

  it("passes exact microsecond timestamp to PostgreSQL", async () => {
    queryMock
      .mockResolvedValueOnce({
        rows: [{ id: deviceId }]
      })
      .mockResolvedValueOnce({
        rows: []
      });

    const cursor = `${cursorTimestamp},${locationId}`;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?cursor=${encodeURIComponent(cursor)}`
    });

    expect(response.statusCode).toBe(200);

    const parameters = queryMock.mock.calls[1][1];

    expect(parameters[1]).toBe(cursorTimestamp);
    expect(parameters[2]).toBe(locationId);
    expect(parameters[3]).toBe(101);
  });

  it("rejects a cursor without six microsecond digits", async () => {
    const cursor = `2026-12-05T10:20:30.123Z,${locationId}`;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?cursor=${encodeURIComponent(cursor)}`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_CURSOR");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid calendar timestamp in cursor", async () => {
    const cursor = `2026-02-30T10:20:30.123456Z,${locationId}`;

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?cursor=${encodeURIComponent(cursor)}`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_CURSOR");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid cursor", async () => {
    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations?cursor=invalid`
    });

    expect(response.statusCode).toBe(400);
    expect(response.json().error.code).toBe("INVALID_CURSOR");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("does not return history for an inaccessible device", async () => {
    queryMock.mockResolvedValueOnce({
      rows: []
    });

    const response = await app.inject({
      method: "GET",
      url: `/api/v1/devices/${deviceId}/locations`
    });

    expect(response.statusCode).toBe(404);
    expect(response.json().error.code).toBe("DEVICE_NOT_FOUND");

    expect(queryMock).toHaveBeenCalledOnce();
  });
});
