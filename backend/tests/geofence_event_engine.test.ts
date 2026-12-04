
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
  processGeofenceLocation
} from "../src/modules/devices/geofence_event_engine.js";

describe("Geofence Event Engine", () => {
  const location = {
    deviceId: "device-001",
    userId: "user-001",
    latitude: -6.2,
    longitude: 106.816666,
    recordedAt: new Date("2026-12-04T10:00:00.000Z")
  };

  beforeEach(() => {
    queryMock.mockReset();
  });

  it("creates an enter event returned by the database", async () => {
    const event = {
      id: "event-001",
      geofence_id: "geofence-001",
      device_id: location.deviceId,
      event_type: "enter",
      latitude: location.latitude,
      longitude: location.longitude,
      occurred_at: location.recordedAt,
      created_at: location.recordedAt
    };

    queryMock.mockResolvedValue({ rows: [event] });

    const result = await processGeofenceLocation(location);

    expect(result).toEqual({
      processed: true,
      total: 1,
      events: [event]
    });

    expect(queryMock).toHaveBeenCalledOnce();

    const [sql, parameters] = queryMock.mock.calls[0];

    expect(sql).toContain("previous_event_type = 'exit'");
    expect(sql).toContain("THEN 'enter'");
    expect(sql).toContain("hysteresis_meters");

    expect(parameters).toEqual([
      location.deviceId,
      location.userId,
      location.recordedAt,
      location.latitude,
      location.longitude,
      location.recordedAt,
      0
    ]);
  });

  it("supports an exit transition after a previous enter event", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    await processGeofenceLocation({
      ...location,
      latitude: -6.25
    });

    const [sql] = queryMock.mock.calls[0];

    expect(sql).toContain("previous_event_type = 'enter'");
    expect(sql).toContain(
      "distance_meters > radius_meters + hysteresis_meters"
    );
    expect(sql).toContain("THEN 'exit'");
  });

  it("ignores locations older than the previous geofence event", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    await processGeofenceLocation({
      ...location,
      recordedAt: new Date("2026-12-04T09:00:00.000Z")
    });

    const [sql] = queryMock.mock.calls[0];

    expect(sql).toContain(
      "$6::timestamptz > previous_occurred_at"
    );
  });

  it("passes the supplied GPS accuracy to the query", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    await processGeofenceLocation({
      ...location,
      accuracyMeters: 12
    });

    const [, parameters] = queryMock.mock.calls[0];

    expect(parameters[6]).toBe(12);
  });

  it("rejects invalid GPS accuracy without querying the database", async () => {
    await expect(
      processGeofenceLocation({
        ...location,
        accuracyMeters: -1
      })
    ).rejects.toThrow("Invalid geofence location data");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("returns an empty event list when no transition occurs", async () => {
    queryMock.mockResolvedValue({ rows: [] });

    const result = await processGeofenceLocation(location);

    expect(result).toEqual({
      processed: true,
      total: 0,
      events: []
    });
  });

  it("rejects invalid latitude without querying the database", async () => {
    await expect(
      processGeofenceLocation({
        ...location,
        latitude: 91
      })
    ).rejects.toThrow("Invalid geofence location data");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects invalid longitude without querying the database", async () => {
    await expect(
      processGeofenceLocation({
        ...location,
        longitude: 181
      })
    ).rejects.toThrow("Invalid geofence location data");

    expect(queryMock).not.toHaveBeenCalled();
  });

  it("rejects an invalid timestamp without querying the database", async () => {
    await expect(
      processGeofenceLocation({
        ...location,
        recordedAt: new Date("invalid")
      })
    ).rejects.toThrow("Invalid geofence location data");

    expect(queryMock).not.toHaveBeenCalled();
  });
});
