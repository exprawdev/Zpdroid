
import { randomUUID } from "node:crypto";
import { basename } from "node:path";

import type { FastifyInstance } from "fastify";

import { env } from "../../config/env.js";

import {
  authenticate
} from "../authentication/authentication.js";

import {
  createDumpReport,
  getDumpReport,
  getDumpSettings,
  listDumpReports,
  ownsDumpDevice,
  recordDumpDownload,
  updateDumpReportStatus,
  updateDumpSettings,
  type DumpReportRow,
  type DumpSettings
} from "./dump_service.js";

import {
  storeDumpFile,
  readDumpFile,
  deleteDumpFile
} from "./dump_storage.js";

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

const ALLOWED_MIME_TYPES = new Set([
  "application/json",
  "text/plain",
  "application/octet-stream"
]);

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

function sanitizeFileName(
  value: string
): string | null {
  const name = basename(value)
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .trim();

  if (
    !name ||
    name.length > 255 ||
    name === "." ||
    name === ".."
  ) {
    return null;
  }

  return name;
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

  // UPLOAD DUMP REPORT
  app.post<{
    Params: DumpParams;
  }>(
    `${prefix}/devices/:deviceId/reports`,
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

      if (!env.DUMP_ENABLED) {
        return reply.code(503).send(
          errorResponse(
            "DUMP_DISABLED",
            "Fitur DUMP sedang dinonaktifkan oleh server"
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

      if (!settings.enabled) {
        return reply.code(403).send(
          errorResponse(
            "DUMP_DISABLED_FOR_DEVICE",
            "DUMP tidak diaktifkan untuk perangkat ini"
          )
        );
      }

      let file;

      try {
        file = await request.file();
      } catch {
        return reply.code(400).send(
          errorResponse(
            "INVALID_MULTIPART_UPLOAD",
            "Permintaan unggahan tidak valid atau melewati batas ukuran"
          )
        );
      }

      if (!file) {
        return reply.code(400).send(
          errorResponse(
            "DUMP_FILE_REQUIRED",
            "File DUMP wajib disertakan"
          )
        );
      }

      const fileName = sanitizeFileName(
        file.filename
      );

      if (!fileName) {
        file.file.resume();

        return reply.code(400).send(
          errorResponse(
            "INVALID_FILE_NAME",
            "Nama file tidak valid"
          )
        );
      }

      if (!ALLOWED_MIME_TYPES.has(file.mimetype)) {
        file.file.resume();

        return reply.code(415).send(
          errorResponse(
            "UNSUPPORTED_DUMP_MIME_TYPE",
            "Tipe file yang diizinkan: JSON, text/plain, atau octet-stream"
          )
        );
      }

      let content: Buffer;

      try {
        content = await file.toBuffer();
      } catch {
        return reply.code(413).send(
          errorResponse(
            "DUMP_FILE_TOO_LARGE",
            "Ukuran file DUMP melebihi batas yang diizinkan"
          )
        );
      }

      if (file.file.truncated) {
        return reply.code(413).send(
          errorResponse(
            "DUMP_FILE_TOO_LARGE",
            "File DUMP terpotong karena melewati batas ukuran"
          )
        );
      }

      if (content.length === 0) {
        return reply.code(400).send(
          errorResponse(
            "EMPTY_DUMP_FILE",
            "File DUMP tidak boleh kosong"
          )
        );
      }

      const maximumBytes =
        settings.maxSizeMb * 1024 * 1024;

      if (content.length > maximumBytes) {
        return reply.code(413).send(
          errorResponse(
            "DUMP_FILE_TOO_LARGE",
            "Ukuran file melebihi pengaturan perangkat"
          )
        );
      }

      const reportId = randomUUID();

      let storedFile;

      try {
        storedFile = await storeDumpFile({
          userId,
          deviceId,
          reportId,
          content,
          maxSizeMb: settings.maxSizeMb
        });
      } catch {
        return reply.code(500).send(
          errorResponse(
            "DUMP_STORAGE_FAILED",
            "Server gagal menyimpan file DUMP"
          )
        );
      }

      // READ-BACK INTEGRITY VERIFICATION
      try {
        const readback = await readDumpFile({
          userId,
          deviceId,
          reportId
        });

        const integrityValid =
          readback.fileSizeBytes === storedFile.fileSizeBytes &&
          readback.fileHash === storedFile.fileHash &&
          readback.content.equals(content);

        if (!integrityValid) {
          throw new Error(
            "DUMP file integrity verification failed"
          );
        }
      } catch {
        await deleteDumpFile({
          userId,
          deviceId,
          reportId
        }).catch(() => false);

        return reply.code(500).send(
          errorResponse(
            "DUMP_FILE_VERIFICATION_FAILED",
            "Integritas file DUMP gagal diverifikasi"
          )
        );
      }

      let report: DumpReportRow;

      try {
        report = await createDumpReport({
          id: reportId,
          userId,
          deviceId,
          reportName: fileName.replace(/\.[^.]+$/, "").slice(0, 180) || "DUMP Report",
          reportType: "diagnostic",
          fileName,
          storagePath: storedFile.storagePath,
          mimeType: file.mimetype,
          fileSizeBytes: storedFile.fileSizeBytes,
          fileHash: storedFile.fileHash,
          metadata: {
            source: "authenticated_upload",
            hashAlgorithm: storedFile.hashAlgorithm,
            integrityVerified: true
          }
        });
      } catch {
        await deleteDumpFile({
          userId,
          deviceId,
          reportId
        }).catch(() => false);

        return reply.code(500).send(
          errorResponse(
            "DUMP_REPORT_CREATION_FAILED",
            "File tersimpan tidak dapat didaftarkan sebagai laporan"
          )
        );
      }

      try {
        const uploaded = await updateDumpReportStatus(
          userId,
          report.id,
          "uploaded"
        );

        if (!uploaded) {
          throw new Error(
            "DUMP report upload status update failed"
          );
        }

        const verified = await updateDumpReportStatus(
          userId,
          report.id,
          "verified",
          {
            verified: true
          }
        );

        if (!verified) {
          throw new Error(
            "DUMP report verification status update failed"
          );
        }

        report = verified;
      } catch {
        // Mark the report as failed before removing its file.
        await updateDumpReportStatus(
          userId,
          report.id,
          "failed",
          {
            errorMessage:
              "DUMP upload status or verification update failed"
          }
        ).catch(() => null);

        // Best-effort cleanup prevents an orphaned stored file.
        await deleteDumpFile({
          userId,
          deviceId,
          reportId
        }).catch(() => false);

        return reply.code(500).send(
          errorResponse(
            "DUMP_STATUS_UPDATE_FAILED",
            "Status laporan gagal diperbarui. Sistem telah mencoba menandai laporan gagal dan membersihkan file."
          )
        );
      }

      return reply.code(201).send({
        success: true,
        message: "File DUMP berhasil diunggah dan diverifikasi",
        data: {
          report: serializeDumpReport(report),
          hash: {
            algorithm: storedFile.hashAlgorithm,
            value: storedFile.fileHash
          }
        }
      });
    }
  );

  // DOWNLOAD VERIFIED DUMP REPORT
  app.get<{
    Params: DumpParams;
  }>(
    `${prefix}/reports/:reportId/download`,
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

      if (!env.DUMP_ENABLED) {
        return reply.code(503).send(
          errorResponse(
            "DUMP_DISABLED",
            "Fitur DUMP sedang dinonaktifkan oleh server"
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

      if (report.status !== "verified") {
        return reply.code(409).send(
          errorResponse(
            "DUMP_REPORT_NOT_VERIFIED",
            "Hanya laporan DUMP yang telah diverifikasi yang dapat diunduh"
          )
        );
      }

      if (
        report.expires_at !== null &&
        new Date(report.expires_at).getTime() <= Date.now()
      ) {
        return reply.code(410).send(
          errorResponse(
            "DUMP_REPORT_EXPIRED",
            "Masa penyimpanan laporan DUMP telah berakhir"
          )
        );
      }

      if (
        report.hash_algorithm !== "sha256" ||
        !/^[a-f0-9]{64}$/i.test(report.file_hash)
      ) {
        return reply.code(500).send(
          errorResponse(
            "DUMP_REPORT_HASH_INVALID",
            "Metadata integritas laporan DUMP tidak valid"
          )
        );
      }

      const expectedSize = Number(
        report.file_size_bytes
      );

      if (
        !Number.isSafeInteger(expectedSize) ||
        expectedSize <= 0
      ) {
        return reply.code(500).send(
          errorResponse(
            "DUMP_REPORT_SIZE_INVALID",
            "Metadata ukuran laporan DUMP tidak valid"
          )
        );
      }

      if (!ALLOWED_MIME_TYPES.has(report.mime_type)) {
        return reply.code(415).send(
          errorResponse(
            "UNSUPPORTED_DUMP_MIME_TYPE",
            "Tipe file laporan DUMP tidak didukung"
          )
        );
      }

      let storedFile;

      try {
        storedFile = await readDumpFile({
          userId,
          deviceId: report.device_id,
          reportId,
          maxSizeMb: env.DUMP_MAX_SIZE_MB
        });
      } catch {
        return reply.code(500).send(
          errorResponse(
            "DUMP_FILE_READ_FAILED",
            "File laporan DUMP tidak dapat dibaca dari penyimpanan"
          )
        );
      }

      const integrityValid =
        storedFile.fileSizeBytes === expectedSize &&
        storedFile.fileHash.toLowerCase() ===
          report.file_hash.toLowerCase();

      if (!integrityValid) {
        return reply.code(500).send(
          errorResponse(
            "DUMP_FILE_INTEGRITY_FAILED",
            "Ukuran atau hash file tidak cocok dengan metadata laporan"
          )
        );
      }

      const downloadRecorded = await recordDumpDownload(
        userId,
        reportId
      );

      if (!downloadRecorded) {
        return reply.code(409).send(
          errorResponse(
            "DUMP_REPORT_NOT_DOWNLOADABLE",
            "Laporan tidak lagi memenuhi syarat untuk diunduh"
          )
        );
      }

      const fileName =
        sanitizeFileName(report.file_name) ??
        `${reportId}.dump`;

      reply
        .header("Content-Type", report.mime_type)
        .header(
          "Content-Disposition",
          `attachment; filename*=UTF-8''${encodeURIComponent(fileName)}`
        )
        .header(
          "Content-Length",
          String(storedFile.fileSizeBytes)
        )
        .header("Cache-Control", "no-store")
        .header("X-Content-Type-Options", "nosniff");

      return reply.send(storedFile.content);
    }
  );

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
