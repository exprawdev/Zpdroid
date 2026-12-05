
import type { FastifyInstance } from "fastify";

import { env } from "../../config/env.js";
import { authenticate } from "../authentication/authentication.js";

import {
  updateDumpSettings,
  type DumpSettings
} from "./dump_service.js";

import {
  getGlobalDumpSettings
} from "./dump_global_settings.js";

interface DumpSettingsBody {
  enabled?: unknown;
  maxSizeMb?: unknown;
  retentionDays?: unknown;
  autoUpload?: unknown;
}

function errorResponse(
  code: string,
  message: string
) {
  return {
    success: false,
    error: {
      code,
      message
    }
  };
}

function validateSettingsBody(
  body: DumpSettingsBody
): DumpSettings | null {
  const allowedKeys = [
    "enabled",
    "maxSizeMb",
    "retentionDays",
    "autoUpload"
  ];

  const keys = Object.keys(body);

  if (
    keys.length !== allowedKeys.length ||
    keys.some((key) => !allowedKeys.includes(key))
  ) {
    return null;
  }

  if (
    typeof body.enabled !== "boolean" ||
    typeof body.autoUpload !== "boolean" ||
    typeof body.maxSizeMb !== "number" ||
    !Number.isInteger(body.maxSizeMb) ||
    body.maxSizeMb < 1 ||
    body.maxSizeMb > 500 ||
    typeof body.retentionDays !== "number" ||
    !Number.isInteger(body.retentionDays) ||
    body.retentionDays < 1 ||
    body.retentionDays > 365
  ) {
    return null;
  }

  return {
    enabled: body.enabled,
    autoUpload: body.autoUpload,
    maxSizeMb: body.maxSizeMb,
    retentionDays: body.retentionDays
  };
}

export async function registerDumpGlobalSettingsRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/dump`;

  // GET GLOBAL DUMP SETTINGS
  app.get(
    `${prefix}/settings`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      const settings = await getGlobalDumpSettings(userId);

      return {
        success: true,
        data: {
          settings
        }
      };
    }
  );

  // UPDATE GLOBAL DUMP SETTINGS
  app.put<{
    Body: DumpSettingsBody;
  }>(
    `${prefix}/settings`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      const settings = validateSettingsBody(
        request.body ?? {}
      );

      if (!settings) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DUMP_SETTINGS",
            "Pengaturan DUMP tidak valid. Isi enabled, autoUpload, maxSizeMb (1-500), dan retentionDays (1-365)"
          )
        );
      }

      const saved = await updateDumpSettings(
        userId,
        null,
        settings
      );

      return {
        success: true,
        message: "Pengaturan DUMP global berhasil diperbarui",
        data: {
          settings: saved
        }
      };
    }
  );
}
