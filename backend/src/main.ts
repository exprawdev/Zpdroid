
import "dotenv/config";

import Fastify from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";

const APP_NAME = process.env.APP_NAME ?? "ZPDROID";
const APP_VERSION = process.env.APP_VERSION ?? "1.0.0";
const API_PREFIX = process.env.API_PREFIX ?? "/api/v1";

const HOST = process.env.HOST ?? "0.0.0.0";
const PORT = Number(process.env.PORT ?? 3000);

if (!Number.isInteger(PORT) || PORT < 1 || PORT > 65535) {
  throw new Error("Invalid PORT configuration");
}

const allowedOrigins = (
  process.env.CORS_ORIGIN ?? "http://localhost:8080"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? "info",
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      "*.password",
      "*.token",
      "*.secret"
    ]
  },
  trustProxy: false,
  requestIdHeader: "x-request-id",
  disableRequestLogging: false
});

async function registerPlugins(): Promise<void> {
  await app.register(helmet);

  await app.register(cors, {
    origin: allowedOrigins,
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"]
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute"
  });
}

function registerRoutes(): void {
  app.get("/health", async () => ({
    success: true,
    application: APP_NAME,
    version: APP_VERSION,
    status: "healthy",
    timestamp: new Date().toISOString()
  }));

  app.get(`${API_PREFIX}/health`, async () => ({
    success: true,
    application: APP_NAME,
    version: APP_VERSION,
    status: "healthy",
    timestamp: new Date().toISOString()
  }));

  app.setNotFoundHandler(async (request, reply) => {
    return reply.code(404).send({
      success: false,
      error: {
        code: "ROUTE_NOT_FOUND",
        message: "Endpoint tidak ditemukan"
      },
      requestId: request.id
    });
  });

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, "Request failed");

    const statusCode =
      error.statusCode && error.statusCode >= 400
        ? error.statusCode
        : 500;

    return reply.code(statusCode).send({
      success: false,
      error: {
        code: statusCode === 500
          ? "INTERNAL_SERVER_ERROR"
          : "REQUEST_ERROR",
        message: statusCode === 500
          ? "Terjadi kesalahan pada server"
          : error.message
      },
      requestId: request.id
    });
  });
}

async function startServer(): Promise<void> {
  try {
    await registerPlugins();
    registerRoutes();

    await app.listen({
      host: HOST,
      port: PORT
    });

    app.log.info(
      `${APP_NAME} API started on ${HOST}:${PORT}`
    );
  } catch (error) {
    app.log.error(error, "Failed to start ZPDROID backend");
    process.exitCode = 1;
    await app.close();
  }
}

async function shutdown(signal: string): Promise<void> {
  app.log.info(`Received ${signal}. Shutting down...`);

  try {
    await app.close();
    process.exitCode = 0;
  } catch (error) {
    app.log.error(error, "Shutdown failed");
    process.exitCode = 1;
  }
}

process.once("SIGINT", () => {
  void shutdown("SIGINT");
});

process.once("SIGTERM", () => {
  void shutdown("SIGTERM");
});

void startServer();
