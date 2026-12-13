// Matchery jest-dom (toBeInTheDocument itd.) dla Vitesta
import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// Pula vmThreads nie przekazuje Web Crypto do kontekstu jsdom, a sejf go używa
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

// Bez globals RTL nie sprząta sam — odmontuj drzewa po każdym teście
afterEach(cleanup);

// jsdom nie ma ResizeObservera, którego używa Radix Popper (dymki)
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom nie ma też przechwytywania wskaźnika i przewijania, których używa Radix Select
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => {};
