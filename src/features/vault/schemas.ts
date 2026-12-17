// Server-side validation of the vault material: the shape only (the server decrypts nothing).
import { z } from "zod";

// A 16 B salt = 24 base64 characters with "==", a 12 B iv = 16 characters, a wrapped AES-256 key (32 B + a 16 B tag) =
// 64 characters
export const vaultMaterialSchema = z.object({
  kdf: z.object({
    alg: z.literal("PBKDF2-SHA-256"),
    iterations: z.literal(600000),
    salt: z.string().regex(/^[A-Za-z0-9+/]{22}==$/),
  }),
  wrapped_key: z.string().regex(/^[A-Za-z0-9+/]{64}$/),
  wrap_iv: z.string().regex(/^[A-Za-z0-9+/]{16}$/),
});

// A timestamp from the database (updated_at) sent back for the optimistic comparison
export const updatedAtSchema = z.string().min(1).max(64);
