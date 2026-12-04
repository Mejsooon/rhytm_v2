import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, maybeSingle } = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  unstable_rethrow: () => {},
}));
vi.mock("@/features/settings/account-actions", () => ({
  restoreAccount: vi.fn(),
}));
vi.mock("@/features/auth/actions", () => ({ signOut: vi.fn() }));

import { AuthShell } from "@/components/auth/auth-shell";

import KontoUsunietePage from "./page";

// Komponent pod Suspense (async Ekran) wywołany bezpośrednio
async function ekran() {
  const Ekran = KontoUsunietePage().props.children.type as () => Promise<
    React.ReactElement
  >;
  return Ekran();
}

describe("/konto-usuniete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "ala@example.com" } },
    });
  });

  it("strona to Suspense z ekranem, ramka z panelem powstaje po odczycie konta", async () => {
    maybeSingle.mockResolvedValue({
      data: { deletion_requested_at: "2026-11-24T10:00:00Z", timezone: "Europe/Warsaw" },
      error: null,
    });
    expect((await ekran()).type).toBe(AuthShell);
  });

  it("data usunięcia (pierwszy purge po 30 dniach), ostatni dzień przywrócenia i trzy przyciski", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        deletion_requested_at: "2026-11-24T10:00:00Z",
        timezone: "Europe/Warsaw",
      },
      error: null,
    });
    render(await ekran());
    expect(
      screen.getByRole("heading", { name: "Konto czeka na usunięcie" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/zostanie trwale usunięte/).textContent,
    ).toBe(
      "Konto ala@example.com zostanie trwale usunięte 25 grudnia 2026 (30 dni od prośby o usunięcie). Możesz je przywrócić do 24 grudnia 2026 włącznie.",
    );
    expect(
      screen.getByRole("button", { name: "Przywróć konto" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Pobierz dane \(\.json\)/ }),
    ).toHaveAttribute("href", "/api/eksport");
    expect(screen.getByRole("button", { name: "Wyloguj" })).toBeInTheDocument();
  });

  it("panel z osią trzech dat, „Wyloguj się” w nagłówku, bez przypomnienia na e-mail", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        deletion_requested_at: "2026-11-24T10:00:00Z",
        timezone: "Europe/Warsaw",
      },
      error: null,
    });
    const { container } = render(await ekran());
    expect(
      screen.getByRole("heading", { level: 2, name: "Masz 30 dni na zmianę decyzji." }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Do 25.12 wszystko jest na miejscu. Potem danych nie da się odzyskać."),
    ).toBeInTheDocument();
    // 24.11 (prośba), 18.12 (25.12 − 7 dni), 25.12 (usunięcie); „dziś” tylko gdy prośba jest z dzisiaj
    expect(screen.getByText("24.11")).toBeInTheDocument();
    expect(screen.getByText("18.12")).toBeInTheDocument();
    expect(screen.getByText("25.12")).toBeInTheDocument();
    expect(screen.queryByText(/Przypomnienie na e-mail/)).toBeNull();
    expect(
      screen.getByRole("button", { name: "Wyloguj się" }).closest("header"),
    ).not.toBeNull();
    expect(container.querySelector("aside")).not.toBeNull();
  });

  it("prośba z dzisiaj: pierwsza data osi z dopiskiem „ · dziś”", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-24T12:00:00Z"));
    maybeSingle.mockResolvedValue({
      data: { deletion_requested_at: "2026-11-24T10:00:00Z", timezone: "Europe/Warsaw" },
      error: null,
    });
    render(await ekran());
    expect(screen.getByText("24.11 · dziś")).toBeInTheDocument();
    // 30,65 dnia do usunięcia → licznik ścięty do 30
    expect(screen.getByText("30", { selector: "b" })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("bez prośby o usunięcie → /dzis", async () => {
    maybeSingle.mockResolvedValue({
      data: { deletion_requested_at: null, timezone: "Europe/Warsaw" },
      error: null,
    });
    await expect(ekran()).rejects.toThrow("REDIRECT:/dzis");
  });

  it("bez sesji → /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(ekran()).rejects.toThrow("REDIRECT:/logowanie");
  });
});
