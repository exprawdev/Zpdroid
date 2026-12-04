
import type { FastifyInstance } from "fastify";

import { env } from "../../config/env.js";

import {
  authenticate
} from "../authentication/authentication.js";

import {
  getDumpReport,
  getDumpSettings,
  listDumpReports,
  ownsDumpDevice,
  updateDumpSettings,
  type DumpReportRow,
  type DumpSettings
} from "./dump_service.js";

interface DumpParams {
  reportId: string;
  deviceId: string;
}

interface DumpListQuery {
  deviceId?: string;
  limit?: string;
  offset?: string;
}

interface DumpSettingsBody {
  enabled?: unknown;
  maxSizeMb?: unknown;
  retentionDays?: unknown;
  autoUpload?: unknown;
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 100;
const MAX_OFFSET = 100000;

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

function serializeDumpReport(report: DumpReportRow) {
  return {
    id: report.id,
    deviceId: report.device_id,
    reportName: report.report_name,
    reportType: report.report_type,
    fileName: report.file_name,
    mimeType: report.mime_type,
    fileSizeBytes: Number(report.file_size_bytes),
    hashAlgorithm: report.hash_algorithm,
    status: report.status,
    metadata: report.metadata,
    errorMessage: report.error_message,
    uploadedAt: report.uploaded_at,
    verifiedAt: report.verified_at,
    expiresAt: report.expires_at,
    createdAt: report.created_at,
    updatedAt: report.updated_at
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

export async function registerDumpRoutes(
  app: FastifyInstance
): Promise<void> {
  const prefix = `${env.API_PREFIX}/dump`;

  // LIST DUMP REPORTS
  app.get<{
    Querystring: DumpListQuery;
  }>(
    `${prefix}/reports`,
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

      const deviceId = request.query.deviceId;

      if (
        deviceId !== undefined &&
        !UUID_PATTERN.test(deviceId)
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
          )
        );
      }

      if (deviceId) {
        const owned = await ownsDumpDevice(
          userId,
          deviceId
        );

        if (!owned) {
          return reply.code(404).send(
            errorResponse(
              "DEVICE_NOT_FOUND",
              "Perangkat tidak ditemukan"
            )
          );
        }
      }

      const limit = request.query.limit === undefined
        ? DEFAULT_PAGE_SIZE
        : Number(request.query.limit);

      const offset = request.query.offset === undefined
        ? 0
        : Number(request.query.offset);

      if (
        !Number.isInteger(limit) ||
        limit < 1 ||
        limit > MAX_PAGE_SIZE
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_LIMIT",
            "Limit harus berupa angka antara 1 sampai 100"
          )
        );
      }

      if (
        !Number.isInteger(offset) ||
        offset < 0 ||
        offset > MAX_OFFSET
      ) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_OFFSET",
            "Offset harus berupa angka antara 0 sampai 100000"
          )
        );
      }

      const result = await listDumpReports(
        userId,
        {
          deviceId,
          limit,
          offset
        }
      );

      return {
        success: true,
        data: {
          reports: result.reports.map(
            serializeDumpReport
          ),
          total: result.total,
          limit,
          offset,
          hasMore: offset + result.reports.length < result.total
        }
      };
    }
  );

  // GET DUMP REPORT DETAIL
  app.get<{
    Params: DumpParams;
  }>(
    `${prefix}/reports/:reportId`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { reportId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(reportId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_REPORT_ID",
            "ID laporan DUMP tidak valid"
          )
        );
      }

      const report = await getDumpReport(
        userId,
        reportId
      );

      if (!report) {
        return reply.code(404).send(
          errorResponse(
            "DUMP_REPORT_NOT_FOUND",
            "Laporan DUMP tidak ditemukan"
          )
        );
      }

      return {
        success: true,
        data: {
          report: serializeDumpReport(report)
        }
      };
    }
  );

  // GET DEVICE DUMP SETTINGS
  app.get<{
    Params: DumpParams;
  }>(
    `${prefix}/devices/:deviceId/settings`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { deviceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(deviceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
          )
        );
      }

      const owned = await ownsDumpDevice(
        userId,
        deviceId
      );

      if (!owned) {
        return reply.code(404).send(
          errorResponse(
            "DEVICE_NOT_FOUND",
            "Perangkat tidak ditemukan"
          )
        );
      }

      const settings = await getDumpSettings(
        userId,
        deviceId
      );

      return {
        success: true,
        data: {
          deviceId,
          settings
        }
      };
    }
  );

  // UPDATE DEVICE DUMP SETTINGS
  app.put<{
    Params: DumpParams;
    Body: DumpSettingsBody;
  }>(
    `${prefix}/devices/:deviceId/settings`,
    {
      preHandler: authenticate
    },
    async (request, reply) => {
      const userId = request.authUser?.id;
      const { deviceId } = request.params;

      if (!userId) {
        return reply.code(401).send(
          errorResponse(
            "AUTHENTICATION_REQUIRED",
            "Autentikasi diperlukan"
          )
        );
      }

      if (!UUID_PATTERN.test(deviceId)) {
        return reply.code(400).send(
          errorResponse(
            "INVALID_DEVICE_ID",
            "ID perangkat tidak valid"
          )
        );
      }

      const owned = await ownsDumpDevice(
        userId,
        deviceId
      );

      if (!owned) {
        return reply.code(404).send(
          errorResponse(
            "DEVICE_NOT_FOUND",
            "Perangkat tidak ditemukan"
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
        deviceId,
        settings
      );

      return {
        success: true,
        message: "Pengaturan DUMP berhasil diperbarui",
        data: {
          deviceId,
          settings: saved
        }
      };
    }
  );
}
