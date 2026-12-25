import { TurboModuleRegistry } from "react-native";

import { turnOnCrypto } from "./turn-on-crypto";

jest.mock("react-native-quick-crypto", () => ({ subtle: { isNative: true }, getRandomValues: () => {} }));

test("the library joins what the app already has, and is left alone where it was not built in", () => {
  const randomUUID = () => "id";
  Object.defineProperty(globalThis, "crypto", { value: { randomUUID }, configurable: true, writable: true });
  const get = jest.spyOn(TurboModuleRegistry, "get").mockReturnValue(null);
  expect(turnOnCrypto()).toBe(false);
  get.mockReturnValue({} as never);
  expect(turnOnCrypto()).toBe(true);
  expect(globalThis.crypto).toMatchObject({ randomUUID, subtle: { isNative: true } });
});
