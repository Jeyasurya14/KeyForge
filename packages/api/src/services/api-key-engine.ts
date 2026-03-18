import { createHash, randomBytes } from "node:crypto";

type KeyMode = "live" | "test";

export type GeneratedApiKey = {
  rawKey: string;
  hashedKey: string;
  keyPrefix: string;
  keyPreview: string;
};

function hashApiKey(rawKey: string) {
  return createHash("sha256").update(rawKey, "utf8").digest("hex");
}

export function generateApiKey(mode: KeyMode): GeneratedApiKey {
  const keyPrefix = `kf_${mode}`;
  const secret = randomBytes(24).toString("base64url");
  const rawKey = `${keyPrefix}_${secret}`;

  return {
    rawKey,
    hashedKey: hashApiKey(rawKey),
    keyPrefix,
    keyPreview: `...${rawKey.slice(-4)}`,
  };
}

export function hashIncomingApiKey(rawKey: string) {
  return hashApiKey(rawKey.trim());
}
