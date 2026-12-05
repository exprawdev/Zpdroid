
import {
  constants
} from "node:fs";

import {
  mkdir,
  open,
  realpath,
  unlink
} from "node:fs/promises";

import {
  createHash
} from "node:crypto";

import {
  isAbsolute,
  relative,
  resolve,
  sep
} from "node:path";

import {
  env
} from "../../config/env.js";

export interface StoreDumpFileInput {
  userId: string;
  deviceId: string;
  reportId: string;
  content: Buffer;
  maxSizeMb?: number;
}

export interface StoredDumpFile {
  storagePath: string;
  fileSizeBytes: number;
  fileHash: string;
  hashAlgorithm: "sha256";
}

export interface ReadDumpFileResult {
  content: Buffer;
  fileSizeBytes: number;
  fileHash: string;
  hashAlgorithm: "sha256";
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const FILE_EXTENSION = ".dump";

function validateUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

function calculateSha256(content: Buffer): string {
  return createHash("sha256")
    .update(content)
    .digest("hex");
}

function validateMaximumSize(maxSizeMb: number): void {
  if (
    !Number.isFinite(maxSizeMb) ||
    maxSizeMb <= 0 ||
    maxSizeMb > env.DUMP_MAX_SIZE_MB
  ) {
    throw new Error("Invalid DUMP maximum file size");
  }
}

function validateIdentifiers(input: {
  userId: string;
  deviceId: string;
  reportId: string;
}): void {
  if (
    !validateUuid(input.userId) ||
    !validateUuid(input.deviceId) ||
    !validateUuid(input.reportId)
  ) {
    throw new Error("Invalid DUMP storage identifier");
  }
}

function isInsideDirectory(
  directory: string,
  target: string
): boolean {
  const relativePath = relative(directory, target);

  return (
    relativePath === "" ||
    (
      !relativePath.startsWith(`..${sep}`) &&
      relativePath !== ".." &&
      !isAbsolute(relativePath)
    )
  );
}

async function getStorageDirectories(input: {
  userId: string;
  deviceId: string;
}): Promise<{
  rootDirectory: string;
  deviceDirectory: string;
}> {
  const configuredRoot = resolve(
    process.cwd(),
    env.DUMP_STORAGE_PATH
  );

  await mkdir(configuredRoot, {
    recursive: true,
    mode: 0o700
  });

  const rootDirectory = await realpath(
    configuredRoot
  );

  const requestedDirectory = resolve(
    rootDirectory,
    input.userId,
    input.deviceId
  );

  if (
    !isInsideDirectory(
      rootDirectory,
      requestedDirectory
    )
  ) {
    throw new Error("Invalid DUMP storage directory");
  }

  await mkdir(requestedDirectory, {
    recursive: true,
    mode: 0o700
  });

  const deviceDirectory = await realpath(
    requestedDirectory
  );

  if (
    !isInsideDirectory(
      rootDirectory,
      deviceDirectory
    )
  ) {
    throw new Error("DUMP storage directory escapes its root");
  }

  return {
    rootDirectory,
    deviceDirectory
  };
}

function buildStorageKey(
  userId: string,
  deviceId: string,
  reportId: string
): string {
  return [
    userId,
    deviceId,
    `${reportId}${FILE_EXTENSION}`
  ].join("/");
}

async function resolveStorageFile(
  userId: string,
  deviceId: string,
  reportId: string
): Promise<{
  absolutePath: string;
  storagePath: string;
}> {
  validateIdentifiers({
    userId,
    deviceId,
    reportId
  });

  const directories = await getStorageDirectories({
    userId,
    deviceId
  });

  const fileName = `${reportId}${FILE_EXTENSION}`;

  const absolutePath = resolve(
    directories.deviceDirectory,
    fileName
  );

  if (
    !isInsideDirectory(
      directories.rootDirectory,
      absolutePath
    ) ||
    !isInsideDirectory(
      directories.deviceDirectory,
      absolutePath
    )
  ) {
    throw new Error("Invalid DUMP file path");
  }

  return {
    absolutePath,
    storagePath: buildStorageKey(
      userId,
      deviceId,
      reportId
    )
  };
}

export async function storeDumpFile(
  input: StoreDumpFileInput
): Promise<StoredDumpFile> {
  if (!env.DUMP_ENABLED) {
    throw new Error("DUMP storage is disabled");
  }

  validateIdentifiers(input);

  if (!Buffer.isBuffer(input.content)) {
    throw new Error("DUMP content must be a Buffer");
  }

  const maximumSizeMb =
    input.maxSizeMb ?? env.DUMP_MAX_SIZE_MB;

  validateMaximumSize(maximumSizeMb);

  const maximumBytes =
    Math.floor(maximumSizeMb * 1024 * 1024);

  if (
    input.content.length === 0 ||
    input.content.length > maximumBytes
  ) {
    throw new Error("DUMP file size is invalid or exceeds the limit");
  }

  const file = await resolveStorageFile(
    input.userId,
    input.deviceId,
    input.reportId
  );

  const fileHandle = await open(
    file.absolutePath,
    constants.O_WRONLY |
      constants.O_CREAT |
      constants.O_EXCL |
      constants.O_NOFOLLOW,
    0o600
  );

  try {
    await fileHandle.writeFile(input.content);
    await fileHandle.sync();

    const fileStat = await fileHandle.stat();

    if (!fileStat.isFile()) {
      throw new Error("Stored DUMP is not a regular file");
    }

    if (fileStat.size !== input.content.length) {
      throw new Error("Stored DUMP size verification failed");
    }
  } catch (error) {
    await fileHandle.close();

    try {
      await unlink(file.absolutePath);
    } catch {
      // Preserve the original storage error.
    }

    throw error;
  }

  await fileHandle.close();

  return {
    storagePath: file.storagePath,
    fileSizeBytes: input.content.length,
    fileHash: calculateSha256(input.content),
    hashAlgorithm: "sha256"
  };
}

export async function readDumpFile(input: {
  userId: string;
  deviceId: string;
  reportId: string;
  maxSizeMb?: number;
}): Promise<ReadDumpFileResult> {
  if (!env.DUMP_ENABLED) {
    throw new Error("DUMP storage is disabled");
  }

  validateIdentifiers(input);

  const maximumSizeMb =
    input.maxSizeMb ?? env.DUMP_MAX_SIZE_MB;

  validateMaximumSize(maximumSizeMb);

  const maximumBytes =
    Math.floor(maximumSizeMb * 1024 * 1024);

  const file = await resolveStorageFile(
    input.userId,
    input.deviceId,
    input.reportId
  );

  const fileHandle = await open(
    file.absolutePath,
    constants.O_RDONLY | constants.O_NOFOLLOW
  );

  try {
    const fileStat = await fileHandle.stat();

    if (!fileStat.isFile()) {
      throw new Error("DUMP path is not a regular file");
    }

    if (
      fileStat.size <= 0 ||
      fileStat.size > maximumBytes
    ) {
      throw new Error("DUMP file size is invalid or exceeds the limit");
    }

    const content = await fileHandle.readFile();

    if (content.length !== fileStat.size) {
      throw new Error("DUMP file changed during reading");
    }

    return {
      content,
      fileSizeBytes: content.length,
      fileHash: calculateSha256(content),
      hashAlgorithm: "sha256"
    };
  } finally {
    await fileHandle.close();
  }
}

export async function deleteDumpFile(input: {
  userId: string;
  deviceId: string;
  reportId: string;
}): Promise<boolean> {
  validateIdentifiers(input);

  const file = await resolveStorageFile(
    input.userId,
    input.deviceId,
    input.reportId
  );

  try {
    await unlink(file.absolutePath);
    return true;
  } catch (error) {
    if (
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return false;
    }

    throw error;
  }
}
