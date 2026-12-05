
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

const { cleanupMock } = vi.hoisted(() => ({
  cleanupMock: vi.fn()
}));

vi.mock(
  "../src/modules/dump/dump_retention.js",
  () => ({
    cleanupExpiredDumpReports: cleanupMock
  })
);

import {
  startDumpRetentionScheduler
} from "../src/modules/dump/dump_retention_scheduler.js";

describe("DUMP retention scheduler", () => {
  const logger = {
    info: vi.fn(),
    error: vi.fn()
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();

    cleanupMock.mockResolvedValue({
      deleted: 1,
      skipped: 0,
      failed: 0
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("runs cleanup immediately when started", async () => {
    const scheduler = startDumpRetentionScheduler(
      logger,
      1000
    );

    expect(cleanupMock).toHaveBeenCalledOnce();

    await scheduler.stop();

    expect(logger.info).toHaveBeenCalledWith(
      {
        deleted: 1,
        skipped: 0,
        failed: 0
      },
      "DUMP retention cleanup completed"
    );
  });

  it("runs cleanup again after the configured interval", async () => {
    const scheduler = startDumpRetentionScheduler(
      logger,
      1000
    );

    await vi.advanceTimersByTimeAsync(1000);

    expect(cleanupMock).toHaveBeenCalledTimes(2);

    await scheduler.stop();
  });

  it("does not start overlapping cleanup tasks", async () => {
    let resolveCleanup!: (value: {
      deleted: number;
      skipped: number;
      failed: number;
    }) => void;

    cleanupMock.mockReturnValue(
      new Promise((resolve) => {
        resolveCleanup = resolve;
      })
    );

    const scheduler = startDumpRetentionScheduler(
      logger,
      1000
    );

    await vi.advanceTimersByTimeAsync(3000);

    expect(cleanupMock).toHaveBeenCalledOnce();

    resolveCleanup({
      deleted: 1,
      skipped: 0,
      failed: 0
    });

    await scheduler.stop();

    expect(logger.info).toHaveBeenCalledOnce();
  });

  it("waits for an active cleanup before stopping", async () => {
    let resolveCleanup!: (value: {
      deleted: number;
      skipped: number;
      failed: number;
    }) => void;

    cleanupMock.mockReturnValue(
      new Promise((resolve) => {
        resolveCleanup = resolve;
      })
    );

    const scheduler = startDumpRetentionScheduler(
      logger,
      1000
    );

    let stopped = false;

    const stopPromise = scheduler.stop().then(() => {
      stopped = true;
    });

    await Promise.resolve();

    expect(stopped).toBe(false);

    resolveCleanup({
      deleted: 1,
      skipped: 0,
      failed: 0
    });

    await stopPromise;

    expect(stopped).toBe(true);
  });

  it("logs cleanup errors without crashing the scheduler", async () => {
    const cleanupError = new Error(
      "Database connection failed"
    );

    cleanupMock.mockRejectedValue(cleanupError);

    const scheduler = startDumpRetentionScheduler(
      logger,
      1000
    );

    await scheduler.stop();

    expect(logger.error).toHaveBeenCalledWith(
      {
        err: cleanupError
      },
      "DUMP retention cleanup failed"
    );
  });

  it("rejects an invalid cleanup interval", () => {
    expect(() => {
      startDumpRetentionScheduler(logger, 0);
    }).toThrow(
      "DUMP retention interval must be a positive number"
    );

    expect(() => {
      startDumpRetentionScheduler(logger, -1000);
    }).toThrow(
      "DUMP retention interval must be a positive number"
    );

    expect(() => {
      startDumpRetentionScheduler(logger, Number.NaN);
    }).toThrow(
      "DUMP retention interval must be a positive number"
    );

    expect(cleanupMock).not.toHaveBeenCalled();
  });
});
