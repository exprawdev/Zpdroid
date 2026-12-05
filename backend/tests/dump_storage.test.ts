
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  vi
} from "vitest";

import {
  rm
} from "node:fs/promises";

import {
  resolve
} from "node:path";

import {
  createHash
} from "node:crypto";

const { envMock } = vi.hoisted(() => ({
  envMock: {
    DUMP_ENABLED: true,
    DUMP_MAX_SIZE_MB: 25,
    DUMP_STORAGE_PATH: "./.test-dump-storage"
  }
}));

vi.mock("../src/config/env.js", () => ({
  env: envMock
}));

import {
  deleteDumpFile,
  readDumpFile,
  storeDumpFile
} from "../src/modules/dump/dump_storage.js";

const USER_ID =
  "11111111-1111-4111-8111-111111111111";

const DEVICE_ID =
  "22222222-2222-4222-8222-222222222222";

const REPORT_ID =
  "33333333-3333-4333-8333-333333333333";

const STORAGE_DIRECTORY = resolve(
  process.cwd(),
  ".test-dump-storage"
);

function sha256(content: Buffer): string {
  return createHash("sha256")
    .update(content)
    .digest("hex");
}

describe("DUMP Storage", () => {
  beforeEach(async () => {
    envMock.DUMP_ENABLED = true;
    envMock.DUMP_MAX_SIZE_MB = 25;

    await rm(STORAGE_DIRECTORY, {
      recursive: true,
      force: true
    });
  });

  afterEach(async () => {
    await rm(STORAGE_DIRECTORY, {
      recursive: true,
      force: true
    });
  });

  describe("storeDumpFile", () => {
    it("stores a DUMP file and returns its SHA-256 hash", async () => {
      const content = Buffer.from(
        JSON.stringify({
          type: "diagnostic",
          version: 1
        })
      );

      const result = await storeDumpFile({
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportId: REPORT_ID,
        content
      });

      expect(result).toEqual({
        storagePath:
          `${USER_ID}/${DEVICE_ID}/${REPORT_ID}.dump`,
        fileSizeBytes: content.length,
        fileHash: sha256(content),
        hashAlgorithm: "sha256"
      });
    });

    it("rejects invalid identifiers", async () => {
      await expect(
        storeDumpFile({
          userId: "invalid-user",
          deviceId: DEVICE_ID,
          reportId: REPORT_ID,
          content: Buffer.from("test")
        })
      ).rejects.toThrow(
        "Invalid DUMP storage identifier"
      );
    });

    it("rejects content that is not a Buffer", async () => {
      await expect(
        storeDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID,
          content: "not-a-buffer" as unknown as Buffer
        })
      ).rejects.toThrow(
        "DUMP content must be a Buffer"
      );
    });

    it("rejects empty files", async () => {
      await expect(
        storeDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID,
          content: Buffer.alloc(0)
        })
      ).rejects.toThrow(
        "DUMP file size is invalid or exceeds the limit"
      );
    });

    it("rejects files exceeding the configured size", async () => {
      await expect(
        storeDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID,
          content: Buffer.from("too large"),
          maxSizeMb: 0.000001
        })
      ).rejects.toThrow(
        "DUMP file size is invalid or exceeds the limit"
      );
    });

    it("rejects duplicate report files instead of overwriting them", async () => {
      const input = {
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportId: REPORT_ID,
        content: Buffer.from("first report")
      };

      await storeDumpFile(input);

      await expect(
        storeDumpFile({
          ...input,
          content: Buffer.from("replacement report")
        })
      ).rejects.toThrow();
    });

    it("rejects storage when DUMP is disabled", async () => {
      envMock.DUMP_ENABLED = false;

      await expect(
        storeDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID,
          content: Buffer.from("test")
        })
      ).rejects.toThrow(
        "DUMP storage is disabled"
      );
    });

    it("rejects a maximum size above the environment limit", async () => {
      await expect(
        storeDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID,
          content: Buffer.from("test"),
          maxSizeMb: 26
        })
      ).rejects.toThrow(
        "Invalid DUMP maximum file size"
      );
    });
  });

  describe("readDumpFile", () => {
    it("reads a stored file and calculates its SHA-256 hash", async () => {
      const content = Buffer.from(
        "ZPDROID diagnostic report"
      );

      await storeDumpFile({
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportId: REPORT_ID,
        content
      });

      const result = await readDumpFile({
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportId: REPORT_ID
      });

      expect(result.content.equals(content)).toBe(true);
      expect(result.fileSizeBytes).toBe(content.length);
      expect(result.fileHash).toBe(sha256(content));
      expect(result.hashAlgorithm).toBe("sha256");
    });

    it("rejects invalid identifiers", async () => {
      await expect(
        readDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: "invalid-report"
        })
      ).rejects.toThrow(
        "Invalid DUMP storage identifier"
      );
    });

    it("rejects a file that does not exist", async () => {
      await expect(
        readDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID
        })
      ).rejects.toThrow();
    });

    it("rejects reading when DUMP is disabled", async () => {
      envMock.DUMP_ENABLED = false;

      await expect(
        readDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID
        })
      ).rejects.toThrow(
        "DUMP storage is disabled"
      );
    });
  });

  describe("deleteDumpFile", () => {
    it("deletes an existing DUMP file", async () => {
      await storeDumpFile({
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportId: REPORT_ID,
        content: Buffer.from("delete me")
      });

      const deleted = await deleteDumpFile({
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportId: REPORT_ID
      });

      expect(deleted).toBe(true);

      await expect(
        readDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: REPORT_ID
        })
      ).rejects.toThrow();
    });

    it("returns false when the file does not exist", async () => {
      const deleted = await deleteDumpFile({
        userId: USER_ID,
        deviceId: DEVICE_ID,
        reportId: REPORT_ID
      });

      expect(deleted).toBe(false);
    });

    it("rejects invalid identifiers", async () => {
      await expect(
        deleteDumpFile({
          userId: USER_ID,
          deviceId: DEVICE_ID,
          reportId: "invalid-report"
        })
      ).rejects.toThrow(
        "Invalid DUMP storage identifier"
      );
    });
  });
});
