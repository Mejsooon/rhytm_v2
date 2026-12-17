import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, getUser, from } = vi.hoisted(() => ({ rpc: vi.fn(), getUser: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ rpc, auth: { getUser }, from })) }));

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadPasswords } from "./load-passwords";

const SECRET = { v: 1, g: 1, iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" };
const F = { service: "f1", login: "f2", password: "f3", url: "f4", category: "f5", note: "f6", changed: "f7", tfa: "f8" };
const FIELDS = [
  { id: "f1", name: "Serwis", type: "text", config: {}, position: 0, is_title: true },
  { id: "f2", name: "Login", type: "text", config: {}, position: 1, is_title: false },
  { id: "f3", name: "Hasło", type: "secret", config: {}, position: 2, is_title: false },
  { id: "f4", name: "URL", type: "url", config: {}, position: 3, is_title: false },
  {
    id: "f5", name: "Kategoria", type: "select", position: 4, is_title: false,
    config: { options: [{ id: "c1", label: "Praca", color: "" }, { id: "c2", label: "Prywatne", color: "" }], default_option: "c2" },
  },
  { id: "f6", name: "Notatka", type: "secret", config: {}, position: 5, is_title: false },
  { id: "f7", name: "Zmienione", type: "date", config: {}, position: 6, is_title: false },
  { id: "f8", name: "2FA", type: "checkbox", config: {}, position: 7, is_title: false },
];

function setUp(rows: unknown[][], fields: unknown[] = FIELDS, timeZone = "Europe/Warsaw") {
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: "p1", error: null });
  const tables: Record<string, ReturnType<typeof fakeTable>> = {
    page_blocks: fakeTable({ single: { id: "b1" } }),
    profiles: fakeTable({ single: { timezone: timeZone } }),
    page_fields: fakeTable({ data: fields }),
    page_rows: fakeTable({ pages: rows }),
  };
  from.mockImplementation((name: string) => tables[name]);
}

describe("loadPasswords", () => {
  beforeEach(() => vi.clearAllMocks());

  it("maps rows: secrets, the default category, the change date and the last added category", async () => {
    setUp([
      [
        { id: "r1", created_at: "2026-12-01T10:00:00+00:00", updated_at: "2026-12-02T10:00:00.123456+00:00", values: { f1: "Bank", f2: "ja", f3: SECRET, f4: "https://bank.pl", f5: "c1", f7: "2026-11-30", f8: true } },
        { id: "r2", created_at: "2026-12-05T10:00:00+00:00", updated_at: "2026-12-05T10:00:00+00:00", values: { f1: "Poczta", f3: { bad: 1 }, f5: "nie-ma" } },
      ],
    ]);
    const d = await loadPasswords();
    expect(d).toMatchObject({ blockId: "b1", fields: F, defaultCategoryId: "c2", lastAddedCategoryId: "c2", timezone: "Europe/Warsaw" });
    expect(d?.categories).toEqual([{ id: "c1", name: "Praca" }, { id: "c2", name: "Prywatne" }]);
    expect(d?.entries[0]).toEqual({
      id: "r1", version: "2026-12-02T10:00:00.123456+00:00", service: "Bank", login: "ja", url: "https://bank.pl", categoryId: "c1",
      password: SECRET, note: null, changed: "2026-11-30", tfa: true,
    });
    // No change date: the day of adding; a bad ciphertext: "broken"; an unknown category: the default one
    expect(d?.entries[1]).toMatchObject({ password: "broken", changed: "2026-12-05", categoryId: "c2", tfa: false, login: "" });
  });

  it("reads all pages of 1000 rows", async () => {
    const row = (n: number) => ({ id: `r${n}`, created_at: "2026-12-01T10:00:00+00:00", updated_at: "x", values: { f1: `S${n}` } });
    setUp([Array.from({ length: 1000 }, (_, n) => row(n)), [row(1000)]]);
    expect((await loadPasswords())?.entries).toHaveLength(1001);
  });

  it("a missing column (also one of another type) gives null", async () => {
    for (const missing of FIELDS) {
      setUp([[]], FIELDS.filter((p) => p.id !== missing.id));
      expect(await loadPasswords()).toBeNull();
    }
    setUp([[]], FIELDS.map((p) => (p.id === "f8" ? { ...p, type: "text" } : p)));
    expect(await loadPasswords()).toBeNull();
  });

  it("counts the day of adding in the profile's time zone: 23:30Z in Warsaw is the next day", async () => {
    setUp([[{ id: "r1", created_at: "2026-12-01T23:30:00+00:00", updated_at: "x", values: { f1: "A" } }]]);
    expect((await loadPasswords())?.entries[0].changed).toBe("2026-12-02");
  });

  it("without a session or without the page: null", async () => {
    setUp([[]]);
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await loadPasswords()).toBeNull();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await loadPasswords()).toBeNull();
  });
});
