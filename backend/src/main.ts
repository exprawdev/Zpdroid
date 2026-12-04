
import "dotenv/config";

import { buildApp } from "./app.js";
import { env } from "./config/env.js";

async function startServer(): Promise<void> {
  const app = await buildApp();

  let shuttingDown = false;

  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;

    app.log.info({ signal }, "ZPDROID backend shutting down");

    try {
      await app.close();
      app.log.info("ZPDROID backend stopped");
      process.exitCode = 0;
    } catch (error) {
      app.log.error({ err: error }, "Backend shutdown failed");
      process.exitCode = 1;
    }
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  try {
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
        apiPrefix: env.API_PREFIX
      },
      "ZPDROID backend is running"
    );
  } catch (error) {
    app.log.error({ err: error }, "Unable to start ZPDROID backend");
    await app.close();
    process.exitCode = 1;
  }
}

void startServer().catch((error: unknown) => {
  console.error("Fatal backend startup error:", error);
  process.exitCode = 1;
});
