import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";

import { config } from "@/server/config";

const SALT = "dev-flow-token-v1";

function getKey(): Buffer {
  if (config.devFlow.secret.trim().length < 32) {
    throw new Error(
      "Set DEV_FLOW_SECRET to a random secret of at least 32 characters before storing repository tokens",
    );
  }
  return scryptSync(config.devFlow.secret, SALT, 32);
}

export function encryptToken(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return [
    iv.toString("base64"),
    tag.toString("base64"),
    encrypted.toString("base64"),
  ].join(".");
}

export function decryptToken(
  payload: string | null | undefined,
): string | null {
  if (payload == null) {
    return null;
  }
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid stored repository token");
  }
  try {
    const [iv, tag, data] = parts.map((p) => Buffer.from(p, "base64"));
    const decipher = createDecipheriv("aes-256-gcm", getKey(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString(
      "utf8",
    );
  } catch {
    throw new Error(
      "Could not decrypt repository token. Check DEV_FLOW_SECRET",
    );
  }
}
