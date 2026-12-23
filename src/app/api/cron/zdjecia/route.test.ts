import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { rpc, remove, createClient } = vi.hoisted(() => {
  const rpc = vi.fn();
  const remove = vi.fn();
  return { rpc, remove, createClient: vi.fn(() => ({ rpc, storage: { from: (bucket: string) => ({ remove: (paths: string[]) => remove(paths, bucket) }) } })) };
});
vi.mock("@supabase/supabase-js", () => ({ createClient }));

import { POST } from "./route";

const call = (token = "Bearer sekret") => POST(new Request("http://x/api/cron/zdjecia", { method: "POST", headers: { authorization: token }, body: "{}" }));
const batch = (n: number) => Array.from({ length: n }, (_, i) => `u/${i}.png`);

beforeEach(() => {
  vi.clearAllMocks();
  rpc.mockReset();
  vi.stubEnv("CRON_SECRET", "sekret");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "tajny");
  remove.mockImplementation(async (paths: string[]) => ({ data: paths.map((name) => ({ name })), error: null }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("401 without the secret, also when CRON_SECRET is empty", async () => {
  for (const t of ["", "Bearer zly", "Bearer sekreT"]) expect((await call(t)).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "");
  expect((await call("Bearer ")).status).toBe(401);
  expect(createClient).not.toHaveBeenCalled();
});

it("without the Supabase key ends with 503 and a single log without secrets", async () => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  expect((await call()).status).toBe(503);
  expect(console.error).toHaveBeenCalledOnce();
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("sekret\"");
});

it("deletes in batches until the list ends", async () => {
  rpc.mockResolvedValueOnce({ data: batch(100), error: null }).mockResolvedValueOnce({ data: batch(3), error: null }).mockResolvedValueOnce({ data: null, error: { code: "PGRST202" } });
  expect(await (await call()).json()).toEqual({ removed: 103 });
  expect(rpc).toHaveBeenCalledTimes(3);
});

it("does not loop forever when nothing is removed or Storage returns an error", async () => {
  rpc.mockImplementation(async (name: string) => ({ data: name === "stale_page_images" ? batch(100) : [], error: null }));
  remove.mockResolvedValueOnce({ data: [], error: null });
  expect(await (await call()).json()).toEqual({ removed: 0 });
  remove.mockResolvedValueOnce({ data: null, error: { name: "StorageApiError" } });
  expect((await call()).status).toBe(500);
  expect(rpc).toHaveBeenCalledTimes(3);
});

it("removes files of deleted accounts from their own buckets", async () => {
  const orphans = [{ bucket: "avatars", path: "x/1.png" }, { bucket: "page-icons", path: "x/2.png" }];
  rpc.mockImplementation(async (name: string) => ({ data: name === "stale_page_images" ? [] : orphans, error: null }));
  expect(await (await call()).json()).toEqual({ removed: 2 });
  expect(remove.mock.calls).toEqual([[["x/1.png"], "avatars"], [["x/2.png"], "page-icons"]]);
});
