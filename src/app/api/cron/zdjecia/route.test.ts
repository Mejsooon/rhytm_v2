import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { rpc, remove, createClient } = vi.hoisted(() => {
  const rpc = vi.fn();
  const remove = vi.fn();
  return { rpc, remove, createClient: vi.fn(() => ({ rpc, storage: { from: () => ({ remove }) } })) };
});
vi.mock("@supabase/supabase-js", () => ({ createClient }));

import { POST } from "./route";

const wywolaj = (token = "Bearer sekret") => POST(new Request("http://x/api/cron/zdjecia", { method: "POST", headers: { authorization: token }, body: "{}" }));
const paczka = (n: number) => Array.from({ length: n }, (_, i) => `u/${i}.png`);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("CRON_SECRET", "sekret");
  vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
  vi.stubEnv("SUPABASE_SECRET_KEY", "tajny");
  remove.mockImplementation(async (l: string[]) => ({ data: l.map((name) => ({ name })), error: null }));
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

it("bez sekretu 401, także gdy CRON_SECRET jest pusty", async () => {
  for (const t of ["", "Bearer zly", "Bearer sekreT"]) expect((await wywolaj(t)).status).toBe(401);
  vi.stubEnv("CRON_SECRET", "");
  expect((await wywolaj("Bearer ")).status).toBe(401);
  expect(createClient).not.toHaveBeenCalled();
});

it("bez klucza Supabase kończy się 503 i jednym logiem bez sekretów", async () => {
  vi.stubEnv("SUPABASE_SECRET_KEY", "");
  expect((await wywolaj()).status).toBe(503);
  expect(console.error).toHaveBeenCalledOnce();
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("sekret\"");
});

it("usuwa paczkami do końca listy", async () => {
  rpc.mockResolvedValueOnce({ data: paczka(100), error: null }).mockResolvedValueOnce({ data: paczka(3), error: null });
  expect(await (await wywolaj()).json()).toEqual({ removed: 103 });
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("gdy nic nie ubywa albo Storage zwraca błąd, nie kręci się w kółko", async () => {
  rpc.mockResolvedValue({ data: paczka(100), error: null });
  remove.mockResolvedValueOnce({ data: [], error: null });
  expect(await (await wywolaj()).json()).toEqual({ removed: 0 });
  remove.mockResolvedValueOnce({ data: null, error: { name: "StorageApiError" } });
  expect((await wywolaj()).status).toBe(500);
  expect(rpc).toHaveBeenCalledTimes(2);
});
