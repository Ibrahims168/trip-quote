import { describe, expect, it, vi, beforeAll } from "vitest";

vi.mock("server-only", () => ({}));

beforeAll(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-role-key-for-derivation";
  delete process.env.AI_ENCRYPTION_KEY;
});

describe("workspace AI key encryption", () => {
  it("round-trips and never stores the plaintext", async () => {
    const { encryptSecret, decryptSecret, keyHint } = await import("@/lib/ai/crypto");
    const secret = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789";
    const token = encryptSecret(secret);
    expect(token.startsWith("v1.")).toBe(true);
    expect(token).not.toContain("abcdefghijklmnop");
    expect(decryptSecret(token)).toBe(secret);
    expect(encryptSecret(secret)).not.toBe(token); // random IV
    expect(keyHint(secret)).toBe("…6789");
  });
  it("rejects tampered or foreign ciphertext", async () => {
    const { encryptSecret, decryptSecret } = await import("@/lib/ai/crypto");
    const token = encryptSecret("secret-value-123456789");
    const parts = token.split(".");
    parts[3] = Buffer.from("tampered").toString("base64url");
    expect(decryptSecret(parts.join("."))).toBeNull();
    expect(decryptSecret("garbage")).toBeNull();
  });
  it("can't be decrypted after the server key changes", async () => {
    const { encryptSecret, decryptSecret } = await import("@/lib/ai/crypto");
    const token = encryptSecret("secret-value-123456789");
    process.env.AI_ENCRYPTION_KEY = "a".repeat(64);
    expect(decryptSecret(token)).toBeNull();
    delete process.env.AI_ENCRYPTION_KEY;
  });
});
