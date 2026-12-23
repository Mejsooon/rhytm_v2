import { expect, it } from "vitest";

import { createSecretClipboard } from "./secret-clipboard";

function setup() {
  const clipboard = { text: "secret", readText: async () => clipboard.text, clear: () => void (clipboard.text = "") };
  return { clipboard, secret: createSecretClipboard(clipboard) };
}

it("clears the copied secret once, also right after the copy", async () => {
  const { clipboard, secret } = setup();
  void secret.copied();
  expect(secret.waiting()).toBe(true);
  expect(await secret.clear()).toBe(true);
  expect(clipboard.text).toBe("");
  clipboard.text = "secret";
  expect(await secret.clear()).toBe(false);
});

it("leaves what was copied later in another program", async () => {
  const { clipboard, secret } = setup();
  await secret.copied();
  clipboard.text = "my note";
  expect(await secret.clear()).toBe(false);
  expect(clipboard.text).toBe("my note");
});

it("never clears without a copied secret", async () => {
  const { clipboard, secret } = setup();
  expect(await secret.clear()).toBe(false);
  expect(clipboard.text).toBe("secret");
});
