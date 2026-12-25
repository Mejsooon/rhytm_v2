import { randomUUID } from "expo-crypto";

// The code shared with the web asks the browser for new ids, and the phone has no such object
const scope = globalThis as { crypto?: { randomUUID?: () => string } };
scope.crypto ??= {};
scope.crypto.randomUUID ??= randomUUID;
