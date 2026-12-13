import { beforeEach, describe, expect, it, vi } from "vitest";

const { rpc, loadPage, getUser, from } = vi.hoisted(() => ({ rpc: vi.fn(), loadPage: vi.fn(), getUser: vi.fn(), from: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn(async () => ({ rpc, auth: { getUser }, from })) }));
vi.mock("@/features/pages/load-page", () => ({ loadPage }));

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadPasswords, loadPasswordsModule } from "./load-passwords";

describe("loadPasswordsModule", () => {
  beforeEach(() => vi.clearAllMocks());

  it("woła ensure_passwords_page i wczytuje stronę o zwróconym id", async () => {
    rpc.mockResolvedValue({ data: "id-strony", error: null });
    loadPage.mockResolvedValue({ page: { id: "id-strony" } });
    await expect(loadPasswordsModule()).resolves.toEqual({ page: { id: "id-strony" } });
    expect(rpc).toHaveBeenCalledWith("ensure_passwords_page");
    expect(loadPage).toHaveBeenCalledWith("id-strony");
  });

  it("błąd RPC albo brak id: null, bez wczytywania strony", async () => {
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    await expect(loadPasswordsModule()).resolves.toBeNull();
    rpc.mockResolvedValue({ data: null, error: null });
    await expect(loadPasswordsModule()).resolves.toBeNull();
    expect(loadPage).not.toHaveBeenCalled();
  });
});

const SEKRET = { v: 1, g: 1, iv: "AAAAAAAAAAAAAAAA", ct: "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" };
const F = { service: "f1", login: "f2", password: "f3", url: "f4", category: "f5", note: "f6", changed: "f7", tfa: "f8" };
const POLA = [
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

function ustaw(wiersze: unknown[][], pola: unknown[] = POLA, strefa = "Europe/Warsaw") {
  getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  rpc.mockResolvedValue({ data: "p1", error: null });
  const tabele: Record<string, ReturnType<typeof fakeTable>> = {
    page_blocks: fakeTable({ single: { id: "b1" } }),
    profiles: fakeTable({ single: { timezone: strefa } }),
    page_fields: fakeTable({ data: pola }),
    page_rows: fakeTable({ pages: wiersze }),
  };
  from.mockImplementation((nazwa: string) => tabele[nazwa]);
}

describe("loadPasswords", () => {
  beforeEach(() => vi.clearAllMocks());

  it("mapuje wiersze: sekrety, kategorię domyślną, datę zmiany i ostatnio dodaną kategorię", async () => {
    ustaw([
      [
        { id: "r1", created_at: "2026-12-01T10:00:00+00:00", updated_at: "2026-12-02T10:00:00.123456+00:00", values: { f1: "Bank", f2: "ja", f3: SEKRET, f4: "https://bank.pl", f5: "c1", f7: "2026-11-30", f8: true } },
        { id: "r2", created_at: "2026-12-05T10:00:00+00:00", updated_at: "2026-12-05T10:00:00+00:00", values: { f1: "Poczta", f3: { zly: 1 }, f5: "nie-ma" } },
      ],
    ]);
    const d = await loadPasswords();
    expect(d).toMatchObject({ blockId: "b1", fields: F, defaultCategoryId: "c2", lastAddedCategoryId: "c2", timezone: "Europe/Warsaw" });
    expect(d?.categories).toEqual([{ id: "c1", name: "Praca" }, { id: "c2", name: "Prywatne" }]);
    expect(d?.entries[0]).toEqual({
      id: "r1", version: "2026-12-02T10:00:00.123456+00:00", service: "Bank", login: "ja", url: "https://bank.pl", categoryId: "c1",
      password: SEKRET, note: null, changed: "2026-11-30", tfa: true,
    });
    // Bez daty zmiany: dzień dodania; zły szyfrogram: "broken"; nieznana kategoria: domyślna
    expect(d?.entries[1]).toMatchObject({ password: "broken", changed: "2026-12-05", categoryId: "c2", tfa: false, login: "" });
  });

  it("czyta wszystkie strony po 1000 wierszy", async () => {
    const wiersz = (n: number) => ({ id: `r${n}`, created_at: "2026-12-01T10:00:00+00:00", updated_at: "x", values: { f1: `S${n}` } });
    ustaw([Array.from({ length: 1000 }, (_, n) => wiersz(n)), [wiersz(1000)]]);
    expect((await loadPasswords())?.entries).toHaveLength(1001);
  });

  it("brak którejkolwiek kolumny (też z innym typem) daje null", async () => {
    for (const brak of POLA) {
      ustaw([[]], POLA.filter((p) => p.id !== brak.id));
      expect(await loadPasswords()).toBeNull();
    }
    ustaw([[]], POLA.map((p) => (p.id === "f8" ? { ...p, type: "text" } : p)));
    expect(await loadPasswords()).toBeNull();
  });

  it("dzień dodania liczy w strefie profilu: 23:30Z w Warszawie to następny dzień", async () => {
    ustaw([[{ id: "r1", created_at: "2026-12-01T23:30:00+00:00", updated_at: "x", values: { f1: "A" } }]]);
    expect((await loadPasswords())?.entries[0].changed).toBe("2026-12-02");
  });

  it("bez sesji albo bez strony: null", async () => {
    ustaw([[]]);
    getUser.mockResolvedValue({ data: { user: null } });
    expect(await loadPasswords()).toBeNull();
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
    rpc.mockResolvedValue({ data: null, error: { message: "x" } });
    expect(await loadPasswords()).toBeNull();
  });
});
