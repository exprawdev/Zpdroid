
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
  startDumpRetentionScheduler,
  type DumpRetentionScheduler
} from "./modules/dump/dump_retention_scheduler.js";

async function startServer(): Promise<void> {
  let app: Awaited<ReturnType<typeof buildApp>> | undefined;
  let retentionScheduler:
    | DumpRetentionScheduler
    | undefined;

  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    app?.log.info(
      { signal },
      "ZPDROID backend shutting down"
    );

    try {
      await retentionScheduler?.stop();
      retentionScheduler = undefined;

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

    retentionScheduler = startDumpRetentionScheduler(
      app.log
    );
  } catch (error) {
    console.error("Unable to start ZPDROID backend:", error);

    try {
      await retentionScheduler?.stop();
      retentionScheduler = undefined;
    } catch (stopError) {
      console.error(
        "DUMP retention scheduler shutdown failed:",
        stopError
      );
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
