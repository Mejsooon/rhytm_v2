import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// The vmThreads pool does not pass Web Crypto to the jsdom context, and the vault uses it
if (!globalThis.crypto?.subtle) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

// Node's BroadcastChannel connects test files running in parallel in one process: a vault lock from one would break
// another. A test that needs it provides its own.
Object.defineProperty(globalThis, "BroadcastChannel", { value: undefined, configurable: true, writable: true });

// Without globals RTL does not clean up by itself
afterEach(cleanup);

// jsdom has no ResizeObserver, which Radix Popper uses
globalThis.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom also lacks pointer capture and scrolling, which Radix Select uses
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= () => {};
