const mockKeychain = new Map<string, string>();
const mockFiles = new Map<string, Uint8Array>();
const mockGetKey = jest.fn(async (name: string) => mockKeychain.get(name) ?? null);

jest.mock("expo-secure-store", () => ({
  AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY: 1,
  getItemAsync: (name: string) => mockGetKey(name),
  setItemAsync: async (name: string, value: string) => void mockKeychain.set(name, value),
}));
jest.mock("expo-file-system", () => ({
  Paths: { document: "doc" },
  File: class {
    name: string;
    constructor(_: string, name: string) {
      this.name = name;
    }
    get exists() {
      return mockFiles.has(this.name);
    }
    create() {}
    write = async (bytes: Uint8Array) => void mockFiles.set(this.name, bytes);
    bytes = async () => mockFiles.get(this.name)!;
    delete = () => void mockFiles.delete(this.name);
  },
}));
// Stands in for AES: the key is a number added to every byte, with a check at the end
let mockMade = 0;
jest.mock("expo-crypto", () => ({
  AESEncryptionKey: { generate: async () => ({ id: ++mockMade, encoded: async () => String(mockMade) }), import: async (text: string) => ({ id: Number(text) }) },
  AESSealedData: { fromCombined: (bytes: Uint8Array) => bytes },
  aesEncryptAsync: async (bytes: Uint8Array, key: { id: number }) => ({ combined: async () => new Uint8Array([...bytes.map((b) => b + key.id), key.id]) }),
  aesDecryptAsync: async (bytes: Uint8Array, key: { id: number }) => {
    if (bytes.at(-1) !== key.id) throw new Error("wrong key");
    return bytes.slice(0, -1).map((b) => b - key.id);
  },
}));

function load(): typeof import("./storage").storage {
  let storage!: typeof import("./storage").storage;
  jest.isolateModules(() => {
    storage = require("./storage").storage;
  });
  return storage;
}

beforeEach(() => {
  mockKeychain.clear();
  mockFiles.clear();
});

test("reads back what it saved, also after a restart, and the file does not hold it openly", async () => {
  await load().setItem("session", "zażółć");
  expect(new TextDecoder().decode(mockFiles.get("session.bin"))).not.toContain("za");
  expect(await load().getItem("session")).toBe("zażółć");
  await load().removeItem("session");
  expect(await load().getItem("session")).toBeNull();
});

test("a mockKeychain that does not open now does not cost the session", async () => {
  await load().setItem("session", "secret");
  const storage = load();
  mockGetKey.mockRejectedValueOnce(new Error("User interaction is not allowed"));
  await expect(storage.getItem("session")).rejects.toThrow();
  expect(await storage.getItem("session")).toBe("secret");
  expect(mockKeychain.size).toBe(1);
});

test("a file from another phone reads as nothing", async () => {
  await load().setItem("session", "secret");
  mockKeychain.clear();
  expect(await load().getItem("session")).toBeNull();
});
