
import {
  cleanupExpiredDumpReports
} from "./dump_retention.js";

const DEFAULT_INTERVAL_MS =
  6 * 60 * 60 * 1000;

export interface DumpRetentionLogger {
  info: (
    data: unknown,
    message: string
  ) => void;

  error: (
    data: unknown,
    message: string
  ) => void;
}

export interface DumpRetentionScheduler {
  stop: () => Promise<void>;
}

export function startDumpRetentionScheduler(
  logger: DumpRetentionLogger,
  intervalMs = DEFAULT_INTERVAL_MS
): DumpRetentionScheduler {
  if (
    !Number.isFinite(intervalMs) ||
    intervalMs <= 0
  ) {
    throw new Error(
      "DUMP retention interval must be a positive number"
    );
  }

  let stopped = false;
  let activeTask: Promise<void> | undefined;

  const runCleanup = (): Promise<void> => {
    if (stopped || activeTask) {
      return activeTask ?? Promise.resolve();
    }

    activeTask = cleanupExpiredDumpReports()
      .then((result) => {
        logger.info(
          result,
          "DUMP retention cleanup completed"
        );
      })
      .catch((error: unknown) => {
        logger.error(
          { err: error },
          "DUMP retention cleanup failed"
        );
      })
      .finally(() => {
        activeTask = undefined;
      });

    return activeTask;
  };

  void runCleanup();

  const timer = setInterval(() => {
    void runCleanup();
  }, intervalMs);

  timer.unref();

  return {
    async stop(): Promise<void> {
      if (stopped) {
        if (activeTask) {
          await activeTask;
        }
        return;
      }

      stopped = true;
      clearInterval(timer);

      if (activeTask) {
        await activeTask;
      }
    }
  };
}
