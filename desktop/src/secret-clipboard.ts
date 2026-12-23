import { createHash } from "node:crypto";

type Clipboard = { readText(): Promise<string>; clear(): void };

// Clears a copied secret, but only while it is still in the clipboard. Only its hash is kept
export function createSecretClipboard(clipboard: Clipboard) {
  const hash = async () => createHash("sha256").update(await clipboard.readText()).digest("hex");
  // A promise, so that a clear right after the copy waits for the hash
  let secret: Promise<string> | null = null;
  return {
    waiting: () => secret !== null,
    async copied(): Promise<void> {
      secret = hash();
      await secret;
    },
    async clear(): Promise<boolean> {
      const copied = secret;
      secret = null;
      if (!copied || (await copied) !== (await hash())) return false;
      clipboard.clear();
      return true;
    },
  };
}
