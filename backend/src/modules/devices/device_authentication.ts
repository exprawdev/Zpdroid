
import { createHash } from "node:crypto";

import type {
  FastifyReply,
  FastifyRequest
} from "fastify";

import { database } from "../../config/database.js";

interface AuthenticatedDevice {
  id: string;
  userId: string;
  credentialId: string;
}

interface DeviceCredentialRow {
  device_id: string;
  user_id: string;
  credential_id: string;
}

declare module "fastify" {
  interface FastifyRequest {
    authDevice?: AuthenticatedDevice;
  }
}

function unauthorized(
  reply: FastifyReply,
  code: string,
  message: string
): void {
  reply.code(401).send({
    success: false,
    error: {
      code,
      message
    }
  });
}

function hashCredential(credential: string): string {
  return createHash("sha256")
    .update(credential)
    .digest("hex");
}

export async function authenticateDevice(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const authorization = request.headers.authorization;

  if (
    typeof authorization !== "string" ||
    !authorization.startsWith("Bearer ")
  ) {
    unauthorized(
      reply,
      "DEVICE_AUTHENTICATION_REQUIRED",
      "Kredensial perangkat diperlukan"
    );
    return;
  }

  const credential = authorization.slice(7).trim();

  if (!/^[a-f0-9]{64}$/i.test(credential)) {
    unauthorized(
      reply,
      "INVALID_DEVICE_CREDENTIAL",
      "Kredensial perangkat tidak valid"
    );
    return;
  }

  const credentialHash = hashCredential(credential);

  const result = await database.query<DeviceCredentialRow>(
    `
      UPDATE device_credentials AS dc
      SET
        last_used_at = NOW(),
        updated_at = NOW()
      FROM devices AS d
      WHERE dc.credential_hash = $1
        AND dc.device_id = d.id
        AND dc.revoked_at IS NULL
        AND (
          dc.expires_at IS NULL
          OR dc.expires_at > NOW()
        )
        AND d.is_paired = TRUE
      RETURNING
        d.id AS device_id,
        d.user_id,
        dc.id AS credential_id
    `,
    [credentialHash]
  );

  const device = result.rows[0];

  if (!device) {
    unauthorized(
      reply,
      "INVALID_OR_REVOKED_DEVICE_CREDENTIAL",
      "Kredensial tidak valid, kedaluwarsa, atau telah dicabut"
    );
    return;
  }

  request.authDevice = {
    id: device.device_id,
    userId: device.user_id,
    credentialId: device.credential_id
  };
}
