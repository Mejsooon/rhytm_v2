import * as React from "react";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));

const vault = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => vault.state }));

import type { PageField } from "@/features/pages/fields";
import type { PageRow } from "@/features/pages/table-model";
import type { PhoneTableApi } from "@/features/pages/table/page-table";
import { MPasswords } from "./m-passwords";

const IV = btoa("iv-dwanascie");
const SZYFR_GOOGLE = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-google-1") };
const SZYFR_GITHUB = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-github-1") };
const SZYFR_POCZTA = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-poczta-1") };
const JAWNE: Record<string, string> = {
  // Mocne: 12 znaków, cyfra i symbol
  [SZYFR_GOOGLE.ct]: "k7#Vq2!mLp9z",
  // Słabe: 11 znaków
  [SZYFR_GITHUB.ct]: "Gh_42!xTr8w",
  // Słabe: bez symbolu
  [SZYFR_POCZTA.ct]: "haslo1234567",
};

const POLA: PageField[] = [
  { id: "f-serwis", name: "Serwis", type: "text", config: {}, position: 0, isTitle: true },
  { id: "f-login", name: "Login", type: "text", config: {}, position: 1, isTitle: false },
  { id: "f-haslo", name: "Hasło", type: "secret", config: {}, position: 2, isTitle: false },
  { id: "f-url", name: "URL", type: "url", config: {}, position: 3, isTitle: false },
  {
    id: "f-kat",
    name: "Kategoria",
    type: "select",
    config: {
      options: [
        { id: "k-praca", label: "Praca", color: "#0070f3" },
        { id: "k-prywatne", label: "Prywatne", color: "#525252" },
      ],
    },
    position: 4,
    isTitle: false,
  },
  { id: "f-notatka", name: "Notatka", type: "secret", config: {}, position: 5, isTitle: false },
];

const WIERSZE: PageRow[] = [
  {
    id: "r1",
    values: { "f-serwis": "Google", "f-login": "mejson@example.com", "f-haslo": SZYFR_GOOGLE, "f-url": "accounts.google.com", "f-kat": "k-prywatne" },
    position: 0,
    deletedAt: null,
  },
  {
    id: "r2",
    values: { "f-serwis": "GitHub", "f-login": "Mejsooon", "f-haslo": SZYFR_GITHUB, "f-url": "https://github.com", "f-kat": "k-praca" },
    position: 1,
    deletedAt: null,
  },
  { id: "r3", values: { "f-serwis": "Poczta", "f-login": "anna", "f-haslo": SZYFR_POCZTA, "f-kat": "k-praca" }, position: 2, deletedAt: null },
];

function stan(status = "odblokowany") {
  const decrypt = vi.fn(async (v: { ct: string }) => JAWNE[v.ct] ?? null);
  vault.state = { status, remainingMs: 292_000, decrypt, encrypt: vi.fn(), lock: vi.fn(), confirmReveal: async () => true };
  return decrypt;
}

function widok(rows: PageRow[] = WIERSZE, view: Partial<PhoneTableApi["view"]> = {}, allRows: PageRow[] = rows) {
  const api = {
    fields: POLA,
    rows,
    allRows,
    view: { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [], ...view },
    patchView: vi.fn(async () => true),
    readOnly: false,
    createOption: vi.fn(async () => "k-nowa"),
    removeOption: vi.fn(async () => true),
    newRow: vi.fn(),
    editRow: vi.fn(),
    updateCell: vi.fn(async () => true),
    planClipboardClear: vi.fn(() => true),
    today: "2026-12-03" as const,
  };
  const wynik = render(<MPasswords api={api} timezone="Europe/Warsaw" />);
  return { ...wynik, api, rerenderWidok: () => wynik.rerender(<MPasswords api={api} timezone="Europe/Warsaw" />) };
}

const baner = () => screen.queryByText(/są słabe|jest słabe|jest słabych/)?.parentElement ?? null;

describe("MPasswords", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("nagłówek: Wstecz, Zablokuj sejf i Dodaj hasło; tytuł i podpis z odliczaniem", async () => {
    const user = userEvent.setup();
    stan();
    const { api } = widok();
    expect(screen.getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/wiecej");
    expect(screen.getByRole("heading", { level: 1, name: "Hasła" })).toBeInTheDocument();
    expect(screen.getByText("Sejf odblokowany · zablokuje się za 4:52")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Zablokuj sejf" }));
    expect(vault.state.lock as ReturnType<typeof vi.fn>).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: "Dodaj hasło" }));
    expect(api.newRow).toHaveBeenCalledTimes(1);
  });

  it("podpis odlicza razem z remainingMs", () => {
    stan();
    const { rerenderWidok } = widok();
    vault.state = { ...vault.state, remainingMs: 61_000 };
    rerenderWidok();
    expect(screen.getByText("Sejf odblokowany · zablokuje się za 1:01")).toBeInTheDocument();
  });

  it("baner słabych haseł: liczba i nazwy; „Popraw” otwiera szczegóły pierwszego słabego", async () => {
    const user = userEvent.setup();
    stan();
    widok();
    expect(await screen.findByText("2 hasła są słabe")).toBeInTheDocument();
    expect(baner()).toHaveTextContent("2 hasła są słabe · GitHub, Poczta");
    await user.click(screen.getByRole("button", { name: "Popraw" }));
    const arkusz = screen.getByRole("dialog", { name: "Hasło" });
    expect(within(arkusz).getByText("GitHub")).toBeInTheDocument();
  });

  it("bez słabych haseł i przy zablokowanym sejfie baneru nie ma", async () => {
    const decrypt = stan();
    const { unmount } = widok([WIERSZE[0]]);
    await act(async () => {});
    expect(decrypt).toHaveBeenCalled();
    expect(baner()).toBeNull();
    unmount();
    const zablokowany = stan("zablokowany");
    widok();
    await act(async () => {});
    expect(zablokowany).not.toHaveBeenCalled();
    expect(baner()).toBeNull();
    expect(screen.getByText("Sejf zablokowany")).toBeInTheDocument();
  });

  it("wiersz: serwis i „login · kategoria”; kopiowanie pokazuje ✓ na 2 s i planuje czyszczenie schowka", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const decrypt = stan();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const { api } = widok();
    expect(screen.getByText("mejson@example.com · Prywatne")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Kopiuj hasło: Google" }));
    expect(decrypt).toHaveBeenCalledWith(SZYFR_GOOGLE);
    expect(writeText).toHaveBeenCalledWith("k7#Vq2!mLp9z");
    expect(api.planClipboardClear).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("button", { name: "Skopiowano hasło: Google" })).toBeInTheDocument();
    expect(toast).toHaveBeenCalledWith("Skopiowano — schowek wyczyści się za 30 s");
    expect(screen.queryByText("k7#Vq2!mLp9z")).not.toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(2_000);
    });
    expect(screen.getByRole("button", { name: "Kopiuj hasło: Google" })).toBeInTheDocument();
  });

  it("nieudany zapis do schowka: toast błędu, bez planu czyszczenia i bez ✓", async () => {
    const user = userEvent.setup();
    stan();
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: vi.fn().mockRejectedValue(new Error("x")) } });
    const { api } = widok();
    await user.click(screen.getByRole("button", { name: "Kopiuj hasło: Google" }));
    expect(toast.error).toHaveBeenCalledWith("Nie udało się skopiować.");
    expect(api.planClipboardClear).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Skopiowano hasło: Google" })).not.toBeInTheDocument();
  });

  it("chipy Kategorii z liczbami zawężają listę; szukajka szuka po jawnych polach", async () => {
    const user = userEvent.setup();
    stan();
    widok();
    expect(screen.getByRole("button", { name: "Wszystkie 3" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Praca 2" }));
    expect(screen.queryByRole("button", { name: /^Google/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^GitHub/ })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Wszystkie 3" }));
    const pole = screen.getByRole("searchbox", { name: "Szukaj w sejfie" });
    expect(pole).not.toHaveAttribute("name");
    expect(pole).toHaveAttribute("data-1p-ignore");
    await user.type(pole, "anna");
    expect(screen.getByRole("button", { name: /^Poczta/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Google/ })).not.toBeInTheDocument();
  });

  it("„Edytuj kategorie” zostaje obok chipów", async () => {
    const user = userEvent.setup();
    stan();
    const { api } = widok();
    await user.click(screen.getByRole("button", { name: "Edytuj kategorie" }));
    await user.type(screen.getByRole("textbox", { name: "Nowa kategoria" }), "Bank");
    await user.click(screen.getByRole("button", { name: "Dodaj" }));
    expect(api.createOption).toHaveBeenCalledWith(expect.objectContaining({ id: "f-kat" }), "Bank");
  });

  it("stuknięcie wiersza otwiera szczegóły; „Edytuj” zamyka je i otwiera arkusz wiersza", async () => {
    const user = userEvent.setup();
    stan();
    const { api } = widok();
    await user.click(screen.getByRole("button", { name: /^GitHub/ }));
    const arkusz = screen.getByRole("dialog", { name: "Hasło" });
    await user.click(within(arkusz).getByRole("button", { name: "Edytuj" }));
    expect(api.editRow).toHaveBeenCalledWith(WIERSZE[1]);
    expect(screen.queryByRole("dialog", { name: "Hasło" })).not.toBeInTheDocument();
  });

  it("blokada sejfu zamyka szczegóły", async () => {
    const user = userEvent.setup();
    stan();
    const { rerenderWidok } = widok();
    await user.click(screen.getByRole("button", { name: /^Google/ }));
    expect(screen.getByRole("dialog", { name: "Hasło" })).toBeInTheDocument();
    stan("zablokowany");
    act(() => rerenderWidok());
    expect(screen.queryByRole("dialog", { name: "Hasło" })).not.toBeInTheDocument();
  });

  it("lista w kolejności api.rows (sort aktywnego widoku)", () => {
    stan();
    widok([WIERSZE[2], WIERSZE[0]], { sort: [{ field_id: "f-serwis", dir: "desc" }] });
    const nazwy = screen.getAllByRole("button").flatMap((b) => b.querySelector("b")?.textContent ?? []);
    expect(nazwy).toEqual(["Poczta", "Google"]);
  });

  it("filtr widoku: lista z rows, a baner, chipy i „Używane też w” ze wszystkich wierszy", async () => {
    const user = userEvent.setup();
    stan();
    // Widok pokazuje tylko Google; GitHub i Poczta (słabe) są poza nim
    widok([WIERSZE[0]], { filters: [{ field_id: "f-serwis", op: "contains", value: "Google" }] }, WIERSZE);
    expect(await screen.findByText("2 hasła są słabe")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Wszystkie 3" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Praca 2" })).toBeInTheDocument();
    // „Popraw” otwiera GitHub, choć nie ma go na liście
    await user.click(screen.getByRole("button", { name: "Popraw" }));
    expect(within(screen.getByRole("dialog", { name: "Hasło" })).getByText("GitHub")).toBeInTheDocument();
  });

  it("filtr widoku: szczegóły widzą to samo hasło w wierszu spoza widoku („Używane też w”)", async () => {
    const user = userEvent.setup();
    stan();
    const kopia: PageRow = { id: "r4", values: { "f-serwis": "Google Workspace", "f-haslo": SZYFR_GOOGLE }, position: 3, deletedAt: null };
    widok([WIERSZE[0]], { filters: [{ field_id: "f-serwis", op: "not_equals", value: "Google Workspace" }] }, [...WIERSZE, kopia]);
    await user.click(screen.getByRole("button", { name: /^Google/ }));
    const arkusz = screen.getByRole("dialog", { name: "Hasło" });
    expect(await within(arkusz).findByText("Google Workspace")).toBeInTheDocument();
  });

  it("pusty wynik przy filtrze widoku: „Brak wyników” i „Wyczyść filtr”", async () => {
    const user = userEvent.setup();
    stan();
    const { api } = widok([], { filters: [{ field_id: "f-serwis", op: "contains", value: "zzz" }] });
    expect(screen.getByText("Brak wyników")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Wyczyść filtr" }));
    expect(api.patchView).toHaveBeenCalledWith({ filters: [] });
  });

  it("pusta lista: „Brak haseł…”, a przy zawężeniu „Nic nie znaleziono.”", async () => {
    const user = userEvent.setup();
    stan();
    const { unmount } = widok([]);
    expect(screen.getByText("Brak haseł. Dodaj pierwsze przyciskiem +.")).toBeInTheDocument();
    unmount();
    widok();
    await user.type(screen.getByRole("searchbox", { name: "Szukaj w sejfie" }), "xyz");
    expect(screen.getByText("Nic nie znaleziono.")).toBeInTheDocument();
  });
});
