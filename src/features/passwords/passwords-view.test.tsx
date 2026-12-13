import { Activity } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje, vault } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: () => [] }),
  akcje: { deleteRow: vi.fn(), restoreRow: vi.fn() },
  vault: {
    status: "",
    remainingMs: 300_000,
    settings: { lockMin: 5, clearClipboard: true, askOnReveal: false },
    attempts: { left: 5, until: null },
    userId: "u1",
    draft: { current: null },
    idleLock: { current: false },
    loadFailed: false,
    retry: vi.fn(),
    cancelReveal: vi.fn(),
    saveDraft: vi.fn(),
    readDraft: vi.fn(),
    takeDraftLoss: vi.fn(),
    encrypt: vi.fn(),
    onStaleGeneration: vi.fn(),
    lock: vi.fn(),
    setup: vi.fn(),
    unlock: vi.fn(),
    confirmReveal: vi.fn<() => Promise<boolean>>(),
    decrypt: vi.fn<(v: { ct: string }) => Promise<string | null>>(),
  },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/hasla" }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/pages/actions", () => akcje);
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ ...vault }) }));
vi.mock("@/features/vault/actions", () => ({ countSecrets: vi.fn().mockResolvedValue({ ok: true, passwords: 1, notes: 0 }) }));

import { readAccessLog } from "./access-log";
import type { Entry, PasswordsData } from "./model";
import { PasswordsView } from "./passwords-view";

const sekret = (tekst: string) => ({ v: 1, g: 1, iv: "iv", ct: `szyfr:${tekst}` }) as const;
const wpis = (id: string, service: string, haslo: string, o: Partial<Entry> = {}): Entry => ({
  id,
  version: `v-${id}`,
  service,
  login: `login-${id}`,
  url: `${service.toLowerCase()}.com`,
  categoryId: "praca",
  password: sekret(haslo),
  note: null,
  changed: "2026-10-02",
  tfa: true,
  ...o,
});
const WPISY = [
  wpis("gh", "GitHub", "Gh_42!xTr8w-Lp", { note: sekret("tajna notatka") }),
  wpis("g1", "Google", "Pierwsze#Konto1"),
  wpis("g2", "Google", "Drugie#Konto22"),
  wpis("sp", "Spotify", "spotify123", { categoryId: "dom" }),
];
const dane = (o: Partial<PasswordsData> = {}): PasswordsData => ({
  blockId: "b",
  fields: { service: "", login: "", password: "", url: "", category: "", note: "", changed: "", tfa: "" },
  categories: [{ id: "praca", name: "Praca" }, { id: "dom", name: "Prywatne" }],
  defaultCategoryId: "dom",
  entries: WPISY,
  lastAddedCategoryId: null,
  today: "2026-11-17",
  timezone: "Europe/Warsaw",
  ...o,
});

// Ekran z policzonym raportem: dopiero on daje liczbę zamiast „—”
async function pokaz(d = dane()) {
  const w = render(<PasswordsView data={d} />);
  await waitFor(() => expect(raport("Słabe")).not.toHaveTextContent("—"));
  return { ...w, odswiez: (nowe = d) => w.rerender(<PasswordsView data={nowe} />) };
}
const raport = (k: string) => screen.getByRole("button", { name: new RegExp(`^${k}`) });
const serwisy = () => within(screen.getByRole("tabpanel")).getAllByRole("row").slice(1).map((r) => r.querySelector("button b")!.textContent);
const szczegoly = () => within(screen.getByRole("heading", { level: 2, name: /zaszyfrowane/ }).closest("section")!);
const wiersz = (login: string) => within(screen.getByRole("tabpanel")).getByTitle(login).closest("tr")!;
const klik = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const tresc = () => document.body.textContent;
function zablokuj(odswiez: () => void) {
  vault.status = "zablokowany";
  vault.decrypt.mockResolvedValue(null);
  odswiez();
}
// Odszyfrowanie, na które odpowiada test
function wolneOdszyfrowanie() {
  let koniec!: (t: string) => void;
  vault.decrypt.mockReturnValueOnce(new Promise((r) => (koniec = r)));
  return (t: string) => act(async () => koniec(t));
}
let schowek: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vault.status = "odblokowany";
  vault.idleLock.current = false;
  vault.draft.current = null;
  vault.loadFailed = false;
  vault.confirmReveal.mockResolvedValue(true);
  vault.decrypt.mockImplementation(async (v) => v.ct.replace("szyfr:", ""));
  akcje.deleteRow.mockResolvedValue({ ok: true, updatedAt: "v-po-usunieciu" });
  akcje.restoreRow.mockResolvedValue({ ok: true, updatedAt: "v-po-cofnieciu" });
  schowek = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: schowek } });
});
afterEach(() => vi.unstubAllGlobals());

describe("raport i tabela", () => {
  it("klik w „Słabe” filtruje tabelę i wraca do „Wszystkie”, drugi klik czyści filtr", async () => {
    const user = userEvent.setup();
    await pokaz();
    await user.click(screen.getByRole("tab", { name: /Praca/ }));
    expect(serwisy()).toEqual(["GitHub", "Google", "Google"]);
    await user.click(raport("Słabe"));
    expect(serwisy()).toEqual(["Spotify"]);
    expect(raport("Słabe")).toHaveAttribute("aria-pressed", "true");
    // Wybrany wpis zostaje w szczegółach, choć filtr go ukrył
    expect(szczegoly().getByText("login-gh")).toBeInTheDocument();
    await user.click(raport("Słabe"));
    expect(serwisy()).toHaveLength(4);
    expect(raport("Słabe")).toHaveAttribute("aria-pressed", "false");
  });

  it("filtr po haśle przed końcem analizy: „Sprawdzamy hasła”, a nie „Brak haseł”", async () => {
    vault.decrypt.mockReturnValue(new Promise(() => {}));
    render(<PasswordsView data={dane()} />);
    await klik(raport("Stare"));
    expect(screen.getByText("Sprawdzamy hasła")).toBeInTheDocument();
    expect(screen.queryByText("Brak haseł")).not.toBeInTheDocument();
  });

  it("nieudana analiza: komunikat bez treści błędu, a „Spróbuj ponownie” liczy raport", async () => {
    vault.decrypt.mockRejectedValue(new Error("spotify123"));
    render(<PasswordsView data={dane()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się sprawdzić haseł.");
    expect(raport("Słabe")).toHaveTextContent("—");
    expect(tresc()).not.toContain("spotify123");
    await klik(raport("Słabe"));
    expect(screen.queryByText("Brak haseł")).not.toBeInTheDocument();

    vault.decrypt.mockImplementation(async (v) => v.ct.replace("szyfr:", ""));
    await klik(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await waitFor(() => expect(serwisy()).toEqual(["Spotify"]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("analiza przerwana blokadą nie zostawia wyników po ponownym odblokowaniu", async () => {
    const { odswiez } = await pokaz();
    zablokuj(odswiez);
    vault.decrypt.mockReturnValue(new Promise(() => {}));
    vault.status = "odblokowany";
    odswiez();
    expect(raport("Słabe")).toHaveTextContent("—");
  });

  it.each(["javascript:alert(1)", "https://github.com@evil.com"])("adres %s jest zwykłym tekstem", async (url) => {
    await pokaz(dane({ entries: [wpis("x", "Podejrzany", "Dobre#Haslo123", { url })] }));
    expect(szczegoly().getByText(url)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: url })).not.toBeInTheDocument();
  });
});

describe("podgląd i kopiowanie", () => {
  it("oczko pokazuje hasło i zapisuje to w historii; zmiana wpisu i nowa wersja chowają je", async () => {
    const { odswiez } = await pokaz();
    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    expect(tresc()).toContain("Gh_42!xTr8w-Lp");
    expect(readAccessLog("u1", "gh").map((z) => z.kind)).toEqual(["revealed"]);
    expect(screen.getByText("Odszyfrowano tutaj")).toBeInTheDocument();
    await klik(wiersz("login-g1"));
    await klik(wiersz("login-gh"));
    expect(tresc()).not.toContain("Gh_42!xTr8w-Lp");

    await klik(szczegoly().getByRole("button", { name: "Pokaż notatkę" }));
    expect(tresc()).toContain("tajna notatka");
    odswiez(dane({ entries: WPISY.map((e) => (e.id === "gh" ? { ...e, version: "v-2" } : e)) }));
    expect(tresc()).not.toContain("tajna notatka");
  });

  it("przełączenie wpisu w trakcie odszyfrowywania pokazuje i kopiuje tylko hasło wybranego", async () => {
    await pokaz();
    const pokazane = wolneOdszyfrowanie();
    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    const skopiowane = wolneOdszyfrowanie();
    await klik(szczegoly().getByRole("button", { name: "Kopiuj hasło" }));

    await klik(wiersz("login-g2"));
    await pokazane("Gh_42!xTr8w-Lp");
    await skopiowane("Gh_42!xTr8w-Lp");
    expect(tresc()).not.toContain("Gh_42!xTr8w-Lp");
    expect(schowek).not.toHaveBeenCalled();

    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    await klik(szczegoly().getByRole("button", { name: "Kopiuj hasło" }));
    expect(tresc()).toContain("Drugie#Konto22");
    expect(schowek).toHaveBeenCalledExactlyOnceWith("Drugie#Konto22");
    expect(toast).toHaveBeenCalledExactlyOnceWith("Skopiowano hasło do Google · schowek wyczyścimy za 30 s", expect.anything());
    expect(readAccessLog("u1", "gh")).toEqual([]);
    expect(readAccessLog("u1", "g2").map((z) => z.kind)).toEqual(["copied", "revealed"]);
  });

  it("kopiowanie z wiersza bierze hasło tego wiersza i nie zmienia wyboru", async () => {
    await pokaz();
    await klik(within(wiersz("login-g1")).getByRole("button", { name: "Kopiuj hasło: Google" }));
    expect(schowek).toHaveBeenCalledExactlyOnceWith("Pierwsze#Konto1");
    expect(szczegoly().getByText("login-gh")).toBeInTheDocument();
  });

  it("login kopiuje się bez pytania o hasło główne", async () => {
    await pokaz();
    await klik(szczegoly().getByRole("button", { name: "Kopiuj login" }));
    expect(schowek).toHaveBeenCalledExactlyOnceWith("login-gh");
    expect(vault.confirmReveal).not.toHaveBeenCalled();
  });

  it("„Anuluj” w pytaniu o hasło główne: nic nie widać i nic nie trafia do schowka", async () => {
    await pokaz();
    vault.confirmReveal.mockResolvedValue(false);
    vault.decrypt.mockClear();
    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    await klik(szczegoly().getByRole("button", { name: "Pokaż notatkę" }));
    await klik(szczegoly().getByRole("button", { name: "Kopiuj hasło" }));
    expect(vault.confirmReveal).toHaveBeenCalledTimes(3);
    expect(vault.decrypt).not.toHaveBeenCalled();
    expect(schowek).not.toHaveBeenCalled();
    expect(readAccessLog("u1", "gh")).toEqual([]);
  });

  it("blokada w trakcie odszyfrowywania: nic w DOM i nic w schowku", async () => {
    const { odswiez } = await pokaz();
    const pokazane = wolneOdszyfrowanie();
    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    const skopiowane = wolneOdszyfrowanie();
    await klik(szczegoly().getByRole("button", { name: "Kopiuj hasło" }));
    zablokuj(odswiez);
    await pokazane("Gh_42!xTr8w-Lp");
    await skopiowane("Gh_42!xTr8w-Lp");
    expect(document.body.innerHTML).not.toContain("Gh_42!xTr8w-Lp");
    expect(tresc()).not.toContain("Gh_42!xTr8w-Lp");
    expect(schowek).not.toHaveBeenCalled();
    expect(readAccessLog("u1", "gh")).toEqual([]);
  });

  it("nieczytelnego i pustego hasła nie da się pokazać ani skopiować", async () => {
    vault.decrypt.mockImplementation(async (v) => (v.ct === "szyfr:zepsute" ? null : v.ct.replace("szyfr:", "")));
    await pokaz(dane({ entries: [wpis("a", "Aaa", "zepsute"), wpis("b", "Bbb", "", { password: null })] }));
    for (const login of ["login-a", "login-b"]) {
      await klik(wiersz(login));
      for (const b of ["Pokaż hasło", "Kopiuj hasło"]) expect(szczegoly().getByRole("button", { name: b })).toBeDisabled();
      expect(within(wiersz(login)).getByRole("button", { name: /^Kopiuj hasło/ })).toBeDisabled();
    }
  });
});

// Next (cacheComponents) chowa opuszczoną trasę w <Activity>: stan i DOM zostają
describe("wyjście z ekranu i powrót", () => {
  async function pokazWActivity() {
    const ekran = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <PasswordsView data={DANE} />
      </Activity>
    );
    const DANE = dane();
    const { rerender } = render(ekran("visible"));
    await waitFor(() => expect(raport("Słabe")).not.toHaveTextContent("—"));
    return (mode: "visible" | "hidden") => act(async () => rerender(ekran(mode)));
  }

  it("odsłonięte hasło i notatka znikają z DOM, po powrocie jest maska, a podgląd i kopiowanie działają", async () => {
    const przelacz = await pokazWActivity();
    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    await klik(szczegoly().getByRole("button", { name: "Pokaż notatkę" }));
    expect(tresc()).toContain("Gh_42!xTr8w-Lp");
    await przelacz("hidden");
    expect(document.body.innerHTML).toContain("login-gh");
    expect(tresc()).not.toContain("Gh_42!xTr8w-Lp");
    expect(tresc()).not.toContain("tajna notatka");
    await przelacz("visible");
    expect(tresc()).not.toContain("Gh_42!xTr8w-Lp");

    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    await klik(szczegoly().getByRole("button", { name: "Kopiuj hasło" }));
    expect(tresc()).toContain("Gh_42!xTr8w-Lp");
    expect(schowek).toHaveBeenLastCalledWith("Gh_42!xTr8w-Lp");
  });

  it("odszyfrowanie skończone po powrocie niczego nie odsłania ani nie kopiuje", async () => {
    const przelacz = await pokazWActivity();
    const pokazane = wolneOdszyfrowanie();
    await klik(szczegoly().getByRole("button", { name: "Pokaż hasło" }));
    const skopiowane = wolneOdszyfrowanie();
    await klik(szczegoly().getByRole("button", { name: "Kopiuj hasło" }));
    await przelacz("hidden");
    await przelacz("visible");
    await pokazane("Gh_42!xTr8w-Lp");
    await skopiowane("Gh_42!xTr8w-Lp");
    expect(tresc()).not.toContain("Gh_42!xTr8w-Lp");
    expect(schowek).not.toHaveBeenCalled();
  });

  it("analiza przerwana wyjściem kończy się po powrocie", async () => {
    vault.decrypt.mockReturnValue(new Promise(() => {}));
    const DANE = dane();
    const { rerender } = render(<Activity mode="visible"><PasswordsView data={DANE} /></Activity>);
    rerender(<Activity mode="hidden"><PasswordsView data={DANE} /></Activity>);
    vault.decrypt.mockImplementation(async (v) => v.ct.replace("szyfr:", ""));
    rerender(<Activity mode="visible"><PasswordsView data={DANE} /></Activity>);
    await waitFor(() => expect(raport("Słabe")).toHaveTextContent("Spotify"));
  });
});

describe("zamknięty sejf", () => {
  it.each(["zablokowany", "brak", "ladowanie", "nieobslugiwany"])("%s: żadnego serwisu, loginu ani adresu w DOM", async (status) => {
    const { odswiez } = await pokaz();
    expect(document.body.innerHTML).toContain("github.com");
    vault.status = status;
    odswiez();
    expect(document.body.innerHTML).not.toMatch(/github|google|spotify|login-/i);
    expect(screen.queryByRole("button", { name: "Dodaj hasło" })).not.toBeInTheDocument();
  });

  it("zablokowany: sama liczba wpisów", async () => {
    vault.status = "zablokowany";
    render(<PasswordsView data={dane()} />);
    expect(screen.queryByText("GitHub")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Sejf jest zablokowany" })).toHaveTextContent("4 wpisy");
  });

  it("brak sejfu: tworzenie bez „Anuluj”", () => {
    vault.status = "brak";
    render(<PasswordsView data={dane()} />);
    expect(screen.getByRole("dialog", { name: "Ustaw hasło główne sejfu" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anuluj" })).not.toBeInTheDocument();
  });

  it("wczytywanie to sam szkielet, a nieudane daje błąd i „Spróbuj ponownie”", async () => {
    vault.status = "ladowanie";
    const { rerender } = render(<PasswordsView data={dane()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Wczytywanie sejfu…");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    vault.loadFailed = true;
    rerender(<PasswordsView data={dane()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać sejfu.");
    await klik(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(vault.retry).toHaveBeenCalledOnce();
  });

  it("przeglądarka bez szyfrowania: sam komunikat", () => {
    vault.status = "nieobslugiwany";
    render(<PasswordsView data={dane()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Sejf wymaga nowoczesnej przeglądarki i połączenia HTTPS.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("„Zablokuj teraz” mówi „Sejf zablokowany”, bez słowa o bezczynności", async () => {
    const { odswiez } = await pokaz();
    await klik(screen.getByRole("button", { name: "Zablokuj teraz" }));
    expect(vault.lock).toHaveBeenCalledOnce();
    zablokuj(odswiez);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf zablokowany");
  });

  it("automatyczna blokada na ekranie podaje czas z Ustawień", async () => {
    const { odswiez } = await pokaz();
    vault.idleLock.current = true;
    zablokuj(odswiez);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf zablokowany po 5 min bezczynności");
  });

  it("automatyczna blokada przy otwartym oknie hasła: jeden komunikat, o powrocie okna", async () => {
    const { odswiez } = await pokaz();
    await klik(screen.getByRole("button", { name: "Dodaj hasło" }));
    await screen.findByRole("heading", { name: "Dodaj hasło" });
    Object.assign(vault.draft, { current: sekret("szkic") });
    vault.idleLock.current = true;
    zablokuj(odswiez);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf się zablokował. Okno wróci po odblokowaniu.");
  });

  it("automatyczna blokada na innym ekranie: po powrocie bez komunikatu", async () => {
    const DANE = dane();
    const ekran = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <PasswordsView data={DANE} />
      </Activity>
    );
    const { rerender } = render(ekran("visible"));
    await act(async () => rerender(ekran("hidden")));
    vault.idleLock.current = true;
    vault.status = "zablokowany";
    await act(async () => rerender(ekran("visible")));
    expect(screen.getByRole("dialog", { name: "Sejf jest zablokowany" })).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("po odblokowaniu wraca ten sam wybór i filtr", async () => {
    const { odswiez } = await pokaz();
    await klik(wiersz("login-sp"));
    await klik(raport("Słabe"));
    vault.status = "zablokowany";
    odswiez();
    vault.status = "odblokowany";
    odswiez();
    await waitFor(() => expect(serwisy()).toEqual(["Spotify"]));
    expect(szczegoly().getByText("login-sp")).toBeInTheDocument();
  });
});

describe("usuwanie", () => {
  async function usun() {
    const user = userEvent.setup();
    await user.click(szczegoly().getByRole("button", { name: "Akcje" }));
    await user.click(await screen.findByRole("menuitem", { name: "Usuń" }));
  }

  it("dwa wpisy „Google”: usuwa wybrany, a „Cofnij” przywraca ten sam", async () => {
    await pokaz();
    await klik(wiersz("login-g2"));
    await usun();
    expect(akcje.deleteRow).toHaveBeenCalledExactlyOnceWith("g2", "v-g2");
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Usunięto „Google” z sejfu", expect.anything()));
    expect(screen.getByText("Wybierz hasło z listy")).toBeInTheDocument();
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.restoreRow).toHaveBeenCalledExactlyOnceWith("g2", "v-po-usunieciu");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("nieudane „Cofnij” pokazuje błąd", async () => {
    akcje.restoreRow.mockResolvedValue({ ok: false, message: "Ten wpis zmienił się w innej karcie." });
    await pokaz();
    await usun();
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Ten wpis zmienił się w innej karcie.");
  });

  it("usunięcie skończone po blokadzie nie podaje nazwy serwisu", async () => {
    let koniec!: (w: { ok: true; updatedAt: string }) => void;
    akcje.deleteRow.mockReturnValue(new Promise((r) => (koniec = r)));
    const { odswiez } = await pokaz();
    await usun();
    zablokuj(odswiez);
    await act(async () => koniec({ ok: true, updatedAt: "v-po-usunieciu" }));
    expect(toast.mock.calls.map((c) => c[0])).toEqual(["Usunięto wpis z sejfu"]);
  });

  it("nieudane usunięcie: wpis wraca i zostaje wybrany, bez komunikatu o sukcesie", async () => {
    akcje.deleteRow.mockResolvedValue({ ok: false, message: "Ten wpis zmienił się w innej karcie." });
    await pokaz();
    await usun();
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith("Ten wpis zmienił się w innej karcie."));
    expect(toast).not.toHaveBeenCalled();
    await waitFor(() => expect(szczegoly().getByText("login-gh")).toBeInTheDocument());
    expect(serwisy()).toHaveLength(4);
  });
});
