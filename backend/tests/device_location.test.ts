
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

const {
  queryMock,
  geofenceMock
} = vi.hoisted(() => ({
  queryMock: vi.fn(),
  geofenceMock: vi.fn()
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

vi.mock("../src/modules/devices/device_authentication.js", () => ({
  authenticateDevice: vi.fn(
    async (request: FastifyRequest) => {
      (
        request as FastifyRequest & {
          authDevice?: {
            id: string;
            userId: string;
            credentialId: string;
          };
        }
      ).authDevice = {
        id: "device-001",
        userId: "user-001",
        credentialId: "credential-001"
      };
    }
  )
}));

vi.mock("../src/modules/devices/geofence_event_engine.js", () => ({
  processGeofenceLocation: geofenceMock
}));

import {
  registerDeviceLocationRoutes
} from "../src/modules/devices/device_location.js";

describe("Device Location Routes", () => {
  let app: ReturnType<typeof Fastify>;

  let recordedAt: Date;

  const locationBody = {
    latitude: -6.2,
    longitude: 106.816666,
    accuracy: 12,
    altitude: 15,
    speed: 2,
    heading: 90
  };

  beforeEach(async () => {
    queryMock.mockReset();
    geofenceMock.mockReset();

    recordedAt = new Date(Date.now() - 60_000);

    queryMock.mockResolvedValue({
      rows: [
        {
          id: "location-001",
          recorded_at: recordedAt,
          received_at: recordedAt
        }
      ]
    });

    geofenceMock.mockResolvedValue({
      processed: true,
      total: 0,
      events: []
    });

    app = Fastify({
      logger: false
    });

    await registerDeviceLocationRoutes(app);
    await app.ready();
  });

  afterEach(async () => {
    await app.close();
  });

  const createPayload = (
    overrides: Record<string, unknown> = {}
  ) => ({
    ...locationBody,
    recordedAt: recordedAt.toISOString(),
    ...overrides
  });

  it("stores a valid device location", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/device/location",
      payload: createPayload()
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.locationId).toBe("location-001");
    expect(body.data.accuracy).toBe(12);

    expect(queryMock).toHaveBeenCalledOnce();
  });

  it("stores GPS accuracy in the database", async () => {
    await app.inject({
      method: "POST",
      url: "/api/v1/device/location",
      payload: createPayload()
    });

    expect(queryMock).toHaveBeenCalledOnce();

    const parameters = queryMock.mock.calls[0][1];

    expect(parameters[4]).toBe(12);
  });

  it("passes GPS accuracy to the geofence engine", async () => {
    await app.inject({
      method: "POST",
      url: "/api/v1/device/location",
      payload: createPayload()
    });

    expect(geofenceMock).toHaveBeenCalledOnce();

    expect(geofenceMock).toHaveBeenCalledWith(
      expect.objectContaining({
        deviceId: "device-001",
        userId: "user-001",
        latitude: locationBody.latitude,
        longitude: locationBody.longitude,
        accuracyMeters: 12
      })
    );
  });

  it("rejects invalid GPS accuracy", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/device/location",
      payload: createPayload({
        accuracy: -1
      })
    });

    expect(response.statusCode).toBe(400);

    expect(queryMock).not.toHaveBeenCalled();
    expect(geofenceMock).not.toHaveBeenCalled();
  });

  it("rejects invalid latitude", async () => {
    const response = await app.inject({
      method: "POST",
      url: "/api/v1/device/location",
      payload: createPayload({
        latitude: 91
      })
    });

    expect(response.statusCode).toBe(400);

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("keeps the saved location when geofence processing fails", async () => {
    geofenceMock.mockRejectedValue(
      new Error("Geofence database unavailable")
    );

    const response = await app.inject({
      method: "POST",
      url: "/api/v1/device/location",
      payload: createPayload()
    });

    expect(response.statusCode).toBe(200);

    const body = response.json();

    expect(body.success).toBe(true);
    expect(body.data.geofence.processing).toBe("failed");
    expect(body.data.geofence.eventsCreated).toBe(0);

    expect(queryMock).toHaveBeenCalledOnce();
    expect(geofenceMock).toHaveBeenCalledOnce();
  });
});
