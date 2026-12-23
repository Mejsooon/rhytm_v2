import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, requestHeaders } = vi.hoisted(() => ({ rpc: vi.fn(), requestHeaders: { current: new Headers() } }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
vi.mock("next/headers", () => ({ headers: async () => requestHeaders.current }));

import { takeEmailChange, takeVerification } from "./attempt-limit";

describe("attempt limits", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "http://localhost");
    vi.stubEnv("SUPABASE_SECRET_KEY", "tajny");
    vi.stubEnv("RECOVERY_COOKIE_SECRET", "sekret-testowy");
    requestHeaders.current = new Headers({ "x-real-ip": "1.2.3.4" });
    rpc.mockResolvedValue({ data: true, error: null });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("counts each visitor separately and sends no IP", async () => {
    expect(await takeVerification()).toBe(true);
    requestHeaders.current = new Headers({ "x-real-ip": "5.6.7.8" });
    await takeVerification();
    const keys = rpc.mock.calls.map(([, args]) => args.p_key as string);
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys[0]).not.toContain("1.2.3.4");
  });

  it("refuses when the database says no", async () => {
    rpc.mockResolvedValue({ data: false, error: null });
    expect(await takeVerification()).toBe(false);
    expect(await takeEmailChange("u1")).toBe(false);
  });

  it("an old database, an error or a missing key lets the attempt through", async () => {
    rpc.mockResolvedValue({ data: null, error: { code: "PGRST202" } });
    expect(await takeVerification()).toBe(true);
    rpc.mockRejectedValue(new Error("sieć"));
    expect(await takeEmailChange("u1")).toBe(true);
    rpc.mockClear();
    vi.stubEnv("SUPABASE_SECRET_KEY", "");
    expect(await takeEmailChange("u1")).toBe(true);
    expect(rpc).not.toHaveBeenCalled();
  });
});
