
import "dotenv/config";

import { buildApp } from "./app.js";
import { env } from "./config/env.js";
import {
  connectDatabase,
  closeDatabase
} from "./config/database.js";
import {
  connectRedis,
  closeRedis
} from "./config/redis.js";
import {
  cleanupExpiredDumpReports
} from "./modules/dump/dump_retention.js";

const DUMP_RETENTION_INTERVAL_MS =
  6 * 60 * 60 * 1000;

async function startServer(): Promise<void> {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let shuttingDown = false;

  let retentionTimer:
    | ReturnType<typeof setInterval>
    | undefined;

  let retentionTask: Promise<void> | undefined;

  const runDumpRetention = (): Promise<void> => {
    if (shuttingDown || retentionTask) {
      return retentionTask ?? Promise.resolve();
    }

    retentionTask = cleanupExpiredDumpReports()
      .then((result) => {
        app?.log.info(
          result,
          "DUMP retention cleanup completed"
        );
      })
      .catch((error: unknown) => {
        app?.log.error(
          { err: error },
          "DUMP retention cleanup failed"
        );
      })
      .finally(() => {
        retentionTask = undefined;
      });

    return retentionTask;
  };

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    app?.log.info(
      { signal },
      "ZPDROID backend shutting down"
    );

    if (retentionTimer) {
      clearInterval(retentionTimer);
      retentionTimer = undefined;
    }

    try {
      if (retentionTask) {
        await retentionTask;
      }

      if (app) {
        await app.close();
      }

      await Promise.allSettled([
        closeDatabase(),
        closeRedis()
      ]);

      app?.log.info("ZPDROID backend stopped");
      process.exitCode = 0;
    } catch (error) {
      console.error("Backend shutdown failed:", error);
      process.exitCode = 1;
    }
  };

  process.once("SIGINT", () => void shutdown("SIGINT"));
  process.once("SIGTERM", () => void shutdown("SIGTERM"));

  try {
    await connectDatabase();
    console.info("PostgreSQL connected");

    await connectRedis();
    console.info("Redis connected");

    app = await buildApp();

    await app.listen({
      host: env.HOST,
      port: env.PORT
    });

    app.log.info(
      {
        app: env.APP_NAME,
        version: env.APP_VERSION,
        environment: env.NODE_ENV,
        host: env.HOST,
        port: env.PORT,
        apiPrefix: env.API_PREFIX,
        database: "connected",
        redis: "connected"
      },
      "ZPDROID backend is running"
    );

    await runDumpRetention();

    retentionTimer = setInterval(() => {
      void runDumpRetention();
    }, DUMP_RETENTION_INTERVAL_MS);

    retentionTimer.unref();
  } catch (error) {
    console.error("Unable to start ZPDROID backend:", error);

    if (retentionTimer) {
      clearInterval(retentionTimer);
    }

    if (retentionTask) {
      await retentionTask;
    }

    if (app) {
      await app.close().catch(() => undefined);
    }

    await Promise.allSettled([
      closeDatabase(),
      closeRedis()
    ]);

    process.exitCode = 1;
  }
}

void startServer().catch((error: unknown) => {
  console.error("Fatal startup error:", error);
  process.exitCode = 1;
});
