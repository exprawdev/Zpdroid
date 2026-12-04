
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions
} from "fastify";

import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";

import { env } from "./config/env.js";

export interface AppOptions {
  logger?: FastifyServerOptions["logger"];
}

export async function buildApp(
  options: AppOptions = {}
): Promise<FastifyInstance> {
  const app = Fastify({
    logger:
      options.logger ??
      {
        level: env.LOG_LEVEL,
        redact: [
          "req.headers.authorization",
          "req.headers.cookie",
          "password",
          "token",
          "refreshToken",
          "accessToken",
          "secret"
        ]
      },
    trustProxy: false,
    bodyLimit: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024
  });

  await app.register(helmet);

  await app.register(cors, {
    origin: env.CORS_ORIGIN.split(",").map((origin) => origin.trim()),
    credentials: true
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute"
  });

  app.get("/health", async () => ({
    success: true,
    service: env.APP_NAME,
    version: env.APP_VERSION,
    status: "healthy"
  }));

  app.get(`${env.API_PREFIX}/health`, async () => ({
    success: true,
    service: env.APP_NAME,
    version: env.APP_VERSION,
    status: "healthy",
    environment: env.NODE_ENV
  }));

  app.setNotFoundHandler(async (request, reply) => {
    return reply.code(404).send({
      success: false,
      error: {
        code: "ROUTE_NOT_FOUND",
        message: "Endpoint tidak ditemukan"
      },
      path: request.url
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
        code: statusCode >= 500 ? "INTERNAL_SERVER_ERROR" : "REQUEST_ERROR",
        message:
          statusCode >= 500
            ? "Terjadi kesalahan pada server"
            : error.message
      }
    });
  });

  return app;
}
