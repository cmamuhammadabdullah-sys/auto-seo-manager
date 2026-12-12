import crypto from "node:crypto";
interface EncryptedEnvelope { v: number; iv: string; authTag: string; wrappedDek: string; dekIv: string; dekAuthTag: string; ciphertext: string; }
function getMasterKey(version = 1): Buffer {
  const hex = process.env[`CREDENTIAL_MASTER_KEY_V${version}`];
  if (!hex || hex.length !== 64) { throw new Error(`Missing or invalid CREDENTIAL_MASTER_KEY_V${version}`); }
  return Buffer.from(hex, "hex");
}
export function encryptSecrets(payload: Record<string, unknown>, keyVersion = 1): string {
  const masterKey = getMasterKey(keyVersion);
  const dek = crypto.randomBytes(32);
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", dek, iv);
  const ciphertext = Buffer.concat([cipher.update(Buffer.from(JSON.stringify(payload), "utf8")), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const dekIv = crypto.randomBytes(12);
  const dekCipher = crypto.createCipheriv("aes-256-gcm", masterKey, dekIv);
  const wrappedDek = Buffer.concat([dekCipher.update(dek), dekCipher.final()]);
  const dekAuthTag = dekCipher.getAuthTag();
  return JSON.stringify({ v: keyVersion, iv: iv.toString("base64"), authTag: authTag.toString("base64"), wrappedDek: wrappedDek.toString("base64"), dekIv: dekIv.toString("base64"), dekAuthTag: dekAuthTag.toString("base64"), ciphertext: ciphertext.toString("base64") } satisfies EncryptedEnvelope);
}
export function decryptSecrets<T = Record<string, unknown>>(serialized: string): T {
  const env: EncryptedEnvelope = JSON.parse(serialized);
  const masterKey = getMasterKey(env.v);
  const dekDecipher = crypto.createDecipheriv("aes-256-gcm", masterKey, Buffer.from(env.dekIv, "base64"));
  dekDecipher.setAuthTag(Buffer.from(env.dekAuthTag, "base64"));
  const dek = Buffer.concat([dekDecipher.update(Buffer.from(env.wrappedDek, "base64")), dekDecipher.final()]);
  const decipher = crypto.createDecipheriv("aes-256-gcm", dek, Buffer.from(env.iv, "base64"));
  decipher.setAuthTag(Buffer.from(env.authTag, "base64"));
  const plaintext = Buffer.concat([decipher.update(Buffer.from(env.ciphertext, "base64")), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8")) as T;
}
export function verifyLockbox(): boolean {
  const sealed = encryptSecrets({ ok: true });
  const opened = decryptSecrets<{ ok: boolean }>(sealed);
  return opened.ok === true;
}
