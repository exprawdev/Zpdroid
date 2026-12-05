
import Fastify, {
  type FastifyInstance,
  type FastifyServerOptions
} from "fastify";

import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import multipart from "@fastify/multipart";

import { env } from "./config/env.js";
import { checkDatabase } from "./config/database.js";
import { checkRedis } from "./config/redis.js";

import {
  registerAuthenticationRoutes
} from "./modules/authentication/authentication.js";

import {
  registerDeviceRoutes
} from "./modules/devices/devices.js";

import {
  registerDeviceHeartbeatRoutes
} from "./modules/devices/device_heartbeat.js";

import {
  registerDeviceLocationRoutes
} from "./modules/devices/device_location.js";

import {
  registerDeviceLocationQueryRoutes
} from "./modules/devices/device_location_query.js";

import {
  registerGeofenceRoutes
} from "./modules/devices/geofences.js";

import {
  registerPairingRoutes
} from "./modules/pairing/pairing.js";

import {
  registerDumpRoutes
} from "./modules/dump/dump_routes.js";

import {
  registerDumpGlobalSettingsRoutes
} from "./modules/dump/dump_global_settings_routes.js";

import {
  registerHlsRoutes
} from "./modules/media/hls_routes.js";

export interface AppOptions {
  logger?: FastifyServerOptions["logger"];
}

interface ErrorWithStatus extends Error {
  statusCode?: number;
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
    origin: env.CORS_ORIGIN.split(",").map(
      (origin) => origin.trim()
    ),
    credentials: true
  });

  await app.register(rateLimit, {
    max: env.RATE_LIMIT_MAX,
    timeWindow: env.RATE_LIMIT_TIME_WINDOW_MS
  });

  // MULTIPART UPLOAD
  const dumpMaximumBytes =
    Math.floor(
      Math.min(
        25,
        env.DUMP_MAX_SIZE_MB,
        env.MAX_UPLOAD_SIZE_MB
      ) * 1024 * 1024
    );

  await app.register(multipart, {
    limits: {
      fileSize: dumpMaximumBytes,
      files: 1,
      fields: 0,
      parts: 1,
      headerPairs: 100
    },
    throwFileSizeLimit: true
  });

  app.get("/health", async () => ({
    success: true,
    service: env.APP_NAME,
    version: env.APP_VERSION,
    status: "healthy",
    timestamp: new Date().toISOString()
  }));

  app.get(`${env.API_PREFIX}/health`, async () => ({
    success: true,
    service: env.APP_NAME,
    version: env.APP_VERSION,
    status: "healthy",
    environment: env.NODE_ENV,
    timestamp: new Date().toISOString()
  }));

  app.get(
    `${env.API_PREFIX}/health/ready`,
    async (_request, reply) => {
      const [database, redis] = await Promise.all([
        checkDatabase(),
        checkRedis()
      ]);

      if (!database || !redis) {
        return reply.code(503).send({
          success: false,
          service: env.APP_NAME,
          status: "not_ready",
          dependencies: {
            database: database
              ? "connected"
              : "disconnected",
            redis: redis
              ? "connected"
              : "disconnected"
          },
          timestamp: new Date().toISOString()
        });
      }

      return {
        success: true,
        service: env.APP_NAME,
        status: "ready",
        dependencies: {
          database: "connected",
          redis: "connected"
        },
        timestamp: new Date().toISOString()
      };
    }
  );

  // AUTHENTICATION
  await registerAuthenticationRoutes(app);

  // DEVICE MANAGEMENT
  await registerDeviceRoutes(app);

  // DEVICE HEARTBEAT
  await registerDeviceHeartbeatRoutes(app);

  // DEVICE LOCATION INGESTION
  await registerDeviceLocationRoutes(app);

  // PARENT DEVICE LOCATION QUERIES
  await registerDeviceLocationQueryRoutes(app);

  // GEOFENCE MANAGEMENT
  await registerGeofenceRoutes(app);

  // DEVICE PAIRING
  await registerPairingRoutes(app);

  // DUMP DIAGNOSTIC API
  await registerDumpRoutes(app);

  // GLOBAL DUMP SETTINGS API
  await registerDumpGlobalSettingsRoutes(app);

  // HLS MEDIA STREAMING
  await registerHlsRoutes(app);

  app.setNotFoundHandler(async (_request, reply) => {
    return reply.code(404).send({
      success: false,
      error: {
        code: "ROUTE_NOT_FOUND",
        message: "Endpoint tidak ditemukan"
      }
    });
  });

  app.setErrorHandler((error, request, reply) => {
    const typedError = error as ErrorWithStatus;

    request.log.error(
      { err: error },
      "Request failed"
    );

    const statusCode =
      typeof typedError.statusCode === "number" &&
      typedError.statusCode >= 400 &&
      typedError.statusCode <= 599
        ? typedError.statusCode
        : 500;

    return reply.code(statusCode).send({
      success: false,
      error: {
        code:
          statusCode >= 500
            ? "INTERNAL_SERVER_ERROR"
            : "REQUEST_ERROR",
        message:
          statusCode >= 500
            ? "Terjadi kesalahan pada server"
            : typedError.message || "Permintaan tidak valid"
      }
    });
  });

  return app;
}
