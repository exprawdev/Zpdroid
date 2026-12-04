
import Fastify, {
  type FastifyInstance
} from "fastify";

import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";

export interface AppOptions {
  logger?: boolean;
}

export async function buildApp(
  options: AppOptions = {}
): Promise<FastifyInstance> {
  const apiPrefix = process.env.API_PREFIX ?? "/api/v1";

  const allowedOrigins = (
    process.env.CORS_ORIGIN ?? "http://localhost:8080"
  )
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  const app = Fastify({
    logger: options.logger ?? true,
    trustProxy: false,
    requestIdHeader: "x-request-id",
    bodyLimit: 1024 * 1024,
    disableRequestLogging: false
  });

  await app.register(helmet);

  await app.register(cors, {
    origin: allowedOrigins,
    credentials: true,
    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE"
    ]
  });

  await app.register(rateLimit, {
    max: 100,
    timeWindow: "1 minute"
  });

  app.get("/health", async () => ({
    success: true,
    application: "ZPDROID",
    status: "healthy",
    timestamp: new Date().toISOString()
  }));

  app.get(`${apiPrefix}/health`, async () => ({
    success: true,
    application: "ZPDROID",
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
    request.log.error(
      { err: error },
      "Request processing failed"
    );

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

  return app;
}
