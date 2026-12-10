import * as React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Okno resetu sejfu odświeża dane strony routerem
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/hasla" }));

const vault = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
  lock: vi.fn(),
  unlock: vi.fn(),
  setup: vi.fn(),
}));
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ ...vault.state, lock: vault.lock, unlock: vault.unlock, setup: vault.setup }) }));
vi.mock("@/features/vault/actions", () => ({ countSecrets: vi.fn().mockResolvedValue({ ok: true, count: 1 }) }));

// Tabela jest testowana osobno; tu sprawdzamy tylko jej podpięcie: tryb modułu i „Dodaj hasło”
const tabela = vi.hoisted(() => ({
  newRow: vi.fn(),
}));
vi.mock("@/features/pages/table/page-table", () => ({
  PageTable: ({ module, newRowRef }: { newRowRef?: React.RefObject<(() => void) | null>; module?: string }) => {
    React.useEffect(() => {
      if (newRowRef) newRowRef.current = tabela.newRow;
    });
    return (
      <div data-testid="tabela" data-module={module}>
      </div>
    );
  },
}));

import type { LoadedPage } from "@/features/pages/load-page";
import { SidebarStateProvider } from "@/components/shell/sidebar-state";
import { PasswordsView } from "./passwords-view";

const DANE = {
  page: { id: "p", title: "Hasła", icon: "lock", favorite: false, templateKey: "passwords", position: 0, rowCount: 0, createdAt: "", isSystem: true },
  blocks: [{ id: "b", type: "table", position: 0, content: {}, fields: [], rows: [] }],
  today: "2026-11-23",
  timezone: "Europe/Warsaw",
  currency: "PLN",
} as unknown as LoadedPage;

function pokaz(dane: LoadedPage = DANE, schowany = false) {
  return render(
    <SidebarStateProvider initialCollapsed={schowany}>
      <PasswordsView data={dane} />
    </SidebarStateProvider>,
  );
}

describe("PasswordsView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vault.state = { status: "odblokowany", remainingMs: 120_000 };
  });

  it("odblokowany (S2Passwords): okruszki „Moduły / Hasła”, „Zablokuj teraz”, „Dodaj hasło”, plakietka i opis, tabela modułu", async () => {
    const user = userEvent.setup();
    pokaz();
    const naglowek = screen.getByText("Moduły").closest("header")!;
    expect(within(naglowek).getByRole("heading", { level: 1, name: "Hasła" })).toBeInTheDocument();
    expect(screen.getByText("Hasła", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByText("Odblokowany · blokada po 5 min")).toBeInTheDocument();
    expect(screen.getByText("Zaszyfrowane w przeglądarce Twoim hasłem głównym.")).toBeInTheDocument();
    // Bez dawnego banera z odliczaniem, plakietek z liczbą i paska modułu (szukajka jest w pasku tabeli)
    expect(screen.queryByText("Sejf odblokowany")).not.toBeInTheDocument();
    expect(screen.queryByText("Szyfrowane")).not.toBeInTheDocument();
    expect(screen.queryByText("Kolumny modułu są stałe")).not.toBeInTheDocument();
    expect(screen.getByTestId("tabela")).toHaveAttribute("data-module", "passwords");
    expect(screen.queryByRole("heading", { name: "Odblokuj sejf" })).not.toBeInTheDocument();
    await user.click(within(naglowek).getByRole("button", { name: "Dodaj hasło" }));
    expect(tabela.newRow).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Zablokuj teraz" }));
    expect(vault.lock).toHaveBeenCalledTimes(1);
  });
  it("zablokowany przy schowanym pasku: nagłówek ma „Pokaż pasek boczny”", () => {
    vault.state = { status: "zablokowany", remainingMs: 0 };
    pokaz(DANE, true);
    expect(screen.getByRole("button", { name: "Pokaż pasek boczny", hidden: true })).toBeInTheDocument();
  });

  it("zablokowany: tabela tylko do odczytu pod rozmyciem, okno „Odblokuj sejf”, bez tytułu „Hasła” i „Zablokuj teraz”", () => {
    vault.state = { status: "zablokowany", remainingMs: 0 };
    const { container } = pokaz();
    const okno = screen.getByRole("dialog", { name: "Odblokuj sejf" });
    expect(okno).not.toHaveAttribute("aria-modal");
    expect(screen.getByText("Blokada po 5 min bezczynności.")).toBeInTheDocument();
    // Link do resetu jest w oknie
    expect(within(okno).getByRole("button", { name: "Nie pamiętam hasła — zresetuj sejf" })).toBeInTheDocument();
    // Tabela widoczna (atrapa), nie ukryta; w treści pod nakładką, która jest inert i aria-hidden
    const tabelaEl = screen.getByTestId("tabela");
    expect(tabelaEl).toBeVisible();
    const tresc = tabelaEl.closest("[inert]");
    expect(tresc).not.toBeNull();
    expect(tresc).toHaveAttribute("aria-hidden", "true");
    expect(okno.closest("[inert]")).toBeNull();
    // Nakładka z rozmyciem
    const nakladka = container.querySelector(".backdrop-blur-\\[3px\\]");
    expect(nakladka).not.toBeNull();
    expect(nakladka).toHaveAttribute("aria-hidden", "true");
    // Brak wiersza tytułu i opisu (S2Vault); okruszki zostają pod rozmyciem, „Dodaj hasło” wyłączone
    expect(screen.queryByText("Hasła", { selector: "p" })).not.toBeInTheDocument();
    expect(screen.queryByText("Odblokowany · blokada po 5 min")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Zablokuj teraz", hidden: true })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj hasło", hidden: true })).toBeDisabled();
  });

  it("zablokowany → odblokowany: nakładka i okno znikają, tytuł wraca, tabela zostaje ta sama", () => {
    vault.state = { status: "zablokowany", remainingMs: 0 };
    const { container, rerender } = pokaz();
    const przed = screen.getByTestId("tabela");
    vault.state = { status: "odblokowany", remainingMs: 120_000 };
    rerender(
      <SidebarStateProvider initialCollapsed={false}>
        <PasswordsView data={DANE} />
      </SidebarStateProvider>,
    );
    expect(screen.queryByRole("dialog", { name: "Odblokuj sejf" })).not.toBeInTheDocument();
    expect(container.querySelector(".backdrop-blur-\\[3px\\]")).toBeNull();
    expect(container.querySelector("[inert]")).toBeNull();
    expect(screen.getByText("Hasła", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByTestId("tabela")).toBe(przed);
    expect(screen.getByRole("button", { name: "Zablokuj teraz" })).toBeInTheDocument();
  });

  it("brak sejfu (S2VaultSetup): okno nad tabelą z przyciemnieniem, treść pod nim inert, fokus w „Hasło główne”; „Anuluj” i Esc z dowolnego miejsca je chowają", async () => {
    vault.state = { status: "brak", remainingMs: 0 };
    const user = userEvent.setup();
    const { container } = pokaz();
    expect(screen.getByRole("heading", { name: "Ustaw hasło główne sejfu" })).toBeInTheDocument();
    const okno = screen.getByRole("dialog", { name: "Ustaw hasło główne sejfu" });
    expect(okno).toHaveAttribute("aria-modal", "true");
    expect(okno).toHaveClass("max-[799px]:hidden");
    expect(container.querySelector(".bg-black\\/\\[\\.32\\]")).not.toBeNull();
    expect(within(okno).getByLabelText("Hasło główne")).toHaveFocus();
    // Treść pod oknem (nagłówek, tabela) jest inert i aria-hidden; okno jest poza nią
    const tresc = screen.getByTestId("tabela").closest("[inert]");
    expect(tresc).not.toBeNull();
    expect(tresc).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("button", { name: "Dodaj hasło", hidden: true }).closest("[inert]")).toBe(tresc);
    expect(screen.getByRole("button", { name: "Dodaj hasło", hidden: true })).toBeDisabled();
    expect(okno.closest("[inert]")).toBeNull();
    expect(screen.getByRole("form", { name: "Ustaw hasło główne sejfu" }).closest("[inert]")).toBeNull();
    await user.click(within(okno).getByRole("button", { name: "Anuluj" }));
    expect(screen.queryByRole("heading", { name: "Ustaw hasło główne sejfu" })).not.toBeInTheDocument();
    expect(container.querySelector(".bg-black\\/\\[\\.32\\]")).toBeNull();
    expect(container.querySelector("[inert]")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Ustaw hasło główne" }));
    expect(screen.getByRole("heading", { name: "Ustaw hasło główne sejfu" })).toBeInTheDocument();
    // Esc z fokusem poza oknem (na body) też zamyka
    (document.activeElement as HTMLElement | null)?.blur();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Ustaw hasło główne sejfu" })).not.toBeInTheDocument();
  });

  it("nieobsługiwany: komunikat banera i tabela", () => {
    vault.state = { status: "nieobslugiwany", remainingMs: 0 };
    pokaz();
    expect(screen.getByRole("alert")).toHaveTextContent("Sejf wymaga nowoczesnej przeglądarki i połączenia HTTPS.");
    expect(screen.getByTestId("tabela")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Odblokuj sejf" })).not.toBeInTheDocument();
  });

  it("ładowanie sejfu: tabela ukryta, bez nakładki i okna odblokowania", () => {
    vault.state = { status: "ladowanie", remainingMs: 0 };
    const { container } = pokaz();
    expect(container.querySelector(".backdrop-blur-\\[3px\\]")).toBeNull();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("tabela")).not.toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Odblokuj sejf" })).not.toBeInTheDocument();
  });

  it("bez bloku tabeli: komunikat zamiast tabeli", () => {
    pokaz({ ...DANE, blocks: [] });
    expect(screen.getByText(/Nie udało się wczytać tabeli haseł/)).toBeInTheDocument();
    expect(screen.queryByTestId("tabela")).not.toBeInTheDocument();
  });
});
