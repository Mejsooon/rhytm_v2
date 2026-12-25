import { webcrypto } from "node:crypto";

import { runTrial } from "./trial";
import { turnOnCrypto } from "./turn-on-crypto";

jest.mock("./turn-on-crypto", () => ({ turnOnCrypto: jest.fn(() => true) }));
jest.mock("expo-secure-store", () => ({}));

const { subtle } = webcrypto;
const getRandomValues = webcrypto.getRandomValues.bind(webcrypto);
const useCrypto = (value: unknown) => Object.defineProperty(globalThis, "crypto", { value, configurable: true, writable: true });

test("a correct phone passes, and gets its real random bytes back", async () => {
  const real = { subtle, getRandomValues, randomUUID: () => "id" };
  useCrypto(real);
  const [steps, joined] = await Promise.all([runTrial(), runTrial()]);
  expect(joined).toBe(steps);
  expect(steps.filter(({ isGood }) => !isGood)).toEqual([]);
  expect(steps).toHaveLength(8);
  expect(globalThis.crypto).toBe(real);
}, 30_000);

test("a phone that writes the vault differently than the web fails", async () => {
  // The same key, but every save loses its last byte
  const encrypt: typeof subtle.encrypt = async (...args) => (await subtle.encrypt(...args)).slice(0, -1);
  useCrypto({ subtle: new Proxy(subtle, { get: (target, name) => (name === "encrypt" ? encrypt : Reflect.get(target, name).bind(target)) }), getRandomValues });
  const steps = await runTrial();
  expect(steps.filter(({ isGood }) => !isGood).map(({ name }) => name)).toContain("Sejf z telefonu otworzy się w webie");
}, 30_000);

test("without the library the trial says so and stops", async () => {
  jest.mocked(turnOnCrypto).mockReturnValueOnce(false);
  expect(await runTrial()).toEqual([expect.objectContaining({ isGood: false })]);
});
