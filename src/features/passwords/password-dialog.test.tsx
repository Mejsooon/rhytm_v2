// Okno hasła na prawdziwym sejfie i prawdziwym szyfrowaniu; podstawione są tylko akcje serwera
import { Activity } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje, sejf, kategorie } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: () => [] }),
  akcje: { addRow: vi.fn(), updateRow: vi.fn(), deleteRow: vi.fn(), restoreRow: vi.fn() },
  sejf: { getVault: vi.fn(), createVault: vi.fn(), resetVault: vi.fn(), rewrapVault: vi.fn(), saveVaultSettings: vi.fn(), countSecrets: vi.fn() },
  kategorie: { saveCategory: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/hasla" }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/pages/actions", () => akcje);
vi.mock("@/features/vault/actions", () => sejf);
vi.mock("@/features/vault/get-vault", () => sejf);
vi.mock("./category-actions", () => kategorie);
// Bez 600 000 iteracji przy każdym odblokowaniu
vi.mock("@/features/vault/crypto", async (oryginal) => ({ ...(await oryginal<typeof import("@/features/vault/crypto")>()), unwrapDataKey: vi.fn() }));

import { createVaultMaterial, encryptSecret, isSecretValue, unwrapDataKey, type VaultMaterial } from "@/features/vault/crypto";
import { DOMYSLNE_USTAWIENIA } from "@/features/vault/settings";
import { useVault, VaultProvider, type VaultState } from "@/features/vault/vault-provider";
import { readAccessLog } from "./access-log";
import { LoadFailed } from "./load-failed";
import type { Entry, PasswordsData } from "./model";
import { PasswordsView } from "./passwords-view";

const STARE = "Stare#Haslo42";
const NOWE = " zażółć 🐢 ";
const ZMIENIONY = "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie.";
const UTRATA = "Sejf założono od nowa w innej karcie. Niezapisanego hasła nie da się odzyskać.";
const POLA = { service: "f-s", login: "f-l", password: "f-p", url: "f-u", category: "f-k", note: "f-n", changed: "f-z", tfa: "f-2" };

let material: VaultMaterial;
let klucz: CryptoKey;
let wpis: Entry;
let moodle: Entry;
let vault: VaultState;
function Uchwyt() {
  const v = useVault();
  // eslint-disable-next-line react-hooks/globals -- uchwyt dla testów
  vault = v;
  return null;
}

beforeAll(async () => {
  ({ material, key: klucz } = await createVaultMaterial("Haslo-glowne-123"));
  const wspolne = { url: "github.com", categoryId: "praca", note: null, changed: "2026-10-02", tfa: true };
  wpis = { ...wspolne, id: "gh", version: "v-gh", service: "GitHub", login: "mejson", password: await encryptSecret(klucz, STARE, 1), note: await encryptSecret(klucz, "tajna notatka", 1) };
  moodle = { ...wspolne, id: "mo", version: "v-mo", service: "Moodle", login: "s1", password: await encryptSecret(klucz, "Kanapa2024!", 1) };
}, 30_000);

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.mocked(unwrapDataKey).mockImplementation(async () => klucz);
  sejf.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: DOMYSLNE_USTAWIENIA, vault: { ...material, generation: 1, created_at: "2026-11-01T10:00:00Z", updated_at: "w1" } });
  akcje.addRow.mockResolvedValue({ ok: true, row: { id: "nowy", updatedAt: "v-nowy" } });
  akcje.updateRow.mockResolvedValue({ ok: true, updatedAt: "v-2" });
  akcje.deleteRow.mockResolvedValue({ ok: true, updatedAt: "v-3" });
});

const dane = (entries: Entry[] = [wpis, moodle]): PasswordsData => ({
  blockId: "blok",
  fields: POLA,
  categories: [{ id: "praca", name: "Praca" }, { id: "dom", name: "Prywatne" }],
  defaultCategoryId: "dom",
  entries,
  lastAddedCategoryId: null,
  today: "2026-11-17",
  timezone: "Europe/Warsaw",
});
async function pokaz(d = dane()) {
  const ekran = (mode: "visible" | "hidden", x: PasswordsData) => (
    <VaultProvider>
      <Uchwyt />
      <Activity mode={mode}>
        <PasswordsView data={x} />
      </Activity>
    </VaultProvider>
  );
  const w = render(ekran("visible", d));
  await waitFor(() => expect(vault.status).toBe("zablokowany"));
  await odblokuj();
  return { przelacz: (mode: "visible" | "hidden") => act(async () => w.rerender(ekran(mode, d))), odswiez: (x: PasswordsData) => act(async () => w.rerender(ekran("visible", x))) };
}
const odblokuj = () => act(async () => void (await vault.unlock("Haslo-glowne-123")));
const zablokuj = () => act(async () => vault.lock());
const klik = (nazwa: string | RegExp) => act(async () => void fireEvent.click(screen.getByRole("button", { name: nazwa })));
const okno = () => screen.findByRole("dialog");
const pole = (nazwa: string) => screen.getByLabelText<HTMLInputElement>(nazwa, { selector: "input, textarea" });
// Szyfrowanie czeka w kolejce za PBKDF2 z innych plików testów; to ustawia się za szkicem, więc po nim szkic już jest
const poSzkicu = () => act(async () => void (await vault.encrypt("")));
async function wpisz(nazwa: string, value: string) {
  await act(async () => void fireEvent.change(pole(nazwa), { target: { value } }));
  await poSzkicu();
}
async function dodawanie() {
  await klik("Dodaj hasło");
  await okno();
  await poSzkicu();
}
async function edycja(pozycja = "Edytuj") {
  // Zamknięte przed chwilą okno oddaje fokus w setTimeout(0), a to zamknęłoby dopiero co otwarte menu
  await act(() => new Promise((r) => setTimeout(r)));
  fireEvent.keyDown(screen.getByRole("button", { name: "Akcje" }), { key: "Enter" });
  await act(async () => void fireEvent.click(await screen.findByRole("menuitem", { name: pozycja })));
  await screen.findByRole("heading", { name: "Edytuj hasło" });
}
async function wypelnij() {
  await wpisz("Serwis", " Notion ");
  await wpisz("Login", " mejson@example.com ");
}
const jawne = (v: unknown) => (isSecretValue(v) ? vault.decrypt(v) : v);
// Żaden argument akcji nie ma jawnego tekstu
const bezJawnego = (...teksty: string[]) => teksty.forEach((t) => expect(JSON.stringify([akcje.addRow.mock.calls, akcje.updateRow.mock.calls])).not.toContain(t.trim()));

describe("nowy wpis", () => {
  it("wymaga serwisu, loginu i hasła", async () => {
    await pokaz();
    await dodawanie();
    await wpisz("Hasło", "");
    await klik("Dodaj do sejfu");
    for (const t of ["Podaj nazwę serwisu.", "Podaj login.", "Wpisz hasło albo je wygeneruj."]) expect(screen.getByText(t)).toBeInTheDocument();
    expect(akcje.addRow).not.toHaveBeenCalled();
  });

  it("podwójne „Dodaj do sejfu”: jeden wpis, hasło co do znaku, wszystkie pola; „Cofnij” usuwa go z wersją zapisu", async () => {
    await pokaz();
    await dodawanie();
    await wypelnij();
    await wpisz("Hasło", NOWE);
    const dodaj = screen.getByRole("button", { name: "Dodaj do sejfu" });
    await act(async () => {
      fireEvent.click(dodaj);
      fireEvent.click(dodaj);
      fireEvent.keyDown(pole("Login"), { key: "Enter" });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(akcje.addRow).toHaveBeenCalledOnce();
    const [blok, values, opcje] = akcje.addRow.mock.lastCall!;
    expect([blok, opcje]).toEqual(["blok", { strict: true }]);
    expect(await jawne(values["f-p"])).toBe(NOWE);
    expect(values).toEqual({ "f-s": "Notion", "f-l": "mejson@example.com", "f-u": "", "f-k": "dom", "f-2": false, "f-n": null, "f-p": expect.anything(), "f-z": expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
    bezJawnego(NOWE);
    expect(vault.draft.current).toBeNull();

    expect(toast.mock.lastCall![0]).toBe("Dodano „Notion” do sejfu");
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.deleteRow).toHaveBeenCalledExactlyOnceWith("nowy", "v-nowy");
  });

  it("wpisane w trakcie zapisu nie wchodzi do okna, a błąd zostawia treść i pozwala ponowić", async () => {
    let koniec!: (w: unknown) => void;
    akcje.addRow.mockReturnValueOnce(new Promise((r) => (koniec = r)));
    await pokaz();
    await dodawanie();
    await wypelnij();
    await wpisz("Hasło", NOWE);
    await klik("Dodaj do sejfu");
    await waitFor(() => expect(akcje.addRow).toHaveBeenCalled());
    await wpisz("Hasło", "inne");
    expect(pole("Hasło")).toHaveValue(NOWE);
    await act(async () => koniec({ ok: false, message: ZMIENIONY }));
    // Nowy wpis nie ma wersji, więc chodzi o kategorię usuniętą w innej karcie
    expect(screen.getByRole("alert").textContent).toBe("Wybrana kategoria już nie istnieje. Wybierz inną.");
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(pole("Hasło")).toHaveValue(NOWE);
    await klik("Dodaj do sejfu");
    await waitFor(() => expect(akcje.addRow).toHaveBeenCalledTimes(2));
  });

  it("to samo hasło w innym serwisie: ostrzeżenie, znika po zmianie", async () => {
    await pokaz();
    await dodawanie();
    await wpisz("Hasło", "Kanapa2024!");
    expect(await screen.findByText("To samo hasło masz już w: Moodle.")).toBeInTheDocument();
    await wpisz("Hasło", "Kanapa2024!!");
    expect(screen.queryByText(/To samo hasło/)).not.toBeInTheDocument();
  });

  it("generator: suwak i zestawy losują nowe, widoczne hasło", async () => {
    await pokaz();
    await dodawanie();
    const pierwsze = pole("Hasło").value;
    expect(pierwsze).toHaveLength(18);
    await act(async () => void fireEvent.change(screen.getByRole("slider", { name: "Długość hasła" }), { target: { value: "24" } }));
    expect(pole("Hasło").value).toHaveLength(24);
    expect(screen.getByRole("button", { name: "Ukryj hasło" })).toBeInTheDocument();
    for (const z of ["Wielkie litery", "Cyfry", "Symbole"]) await klik(z);
    expect(pole("Hasło").value).toMatch(/^[a-z]{24}$/);
  });

  it("nowa kategoria wchodzi do wpisu; Enter w jej nazwie nie zapisuje hasła, a Esc zamyka tylko formularz", async () => {
    kategorie.saveCategory.mockResolvedValue({ ok: true, id: "bank" });
    await pokaz();
    await dodawanie();
    await wypelnij();
    await klik("+ Nowa");
    fireEvent.keyDown(pole("Nowa kategoria"), { key: "Escape" });
    expect(screen.queryByLabelText("Nowa kategoria")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await klik("+ Nowa");
    await wpisz("Nowa kategoria", "praca");
    // Niedodana nazwa zatrzymuje zapis wpisu
    await klik("Dodaj do sejfu");
    await act(async () => void fireEvent.keyDown(pole("Nowa kategoria"), { key: "Enter" }));
    expect(screen.getByText("Taka kategoria już jest.")).toBeInTheDocument();
    await wpisz("Nowa kategoria", "Bankowość");
    await act(async () => void fireEvent.keyDown(pole("Nowa kategoria"), { key: "Enter" }));
    expect(kategorie.saveCategory).toHaveBeenCalledExactlyOnceWith({ id: null, name: "Bankowość" });
    expect(akcje.addRow).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "Bankowość" })).toBeChecked();
    await klik("Dodaj do sejfu");
    await waitFor(() => expect(akcje.addRow.mock.lastCall?.[1]).toMatchObject({ "f-k": "bank" }));
  });
});

describe("jawny tekst w polu i w DOM", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("przed „Pokaż” i po blokadzie odsłoniętych pól nie ma w DOM hasła ani notatki, także po odblokowaniu", async () => {
    await pokaz();
    await screen.findByText(/^siła: \S+ · 13 zn\.$/);
    const jawny = new RegExp(`${STARE}|Kanapa2024!|tajna notatka`);
    expect(document.body.innerHTML).not.toMatch(jawny);
    // Odsłonięte hasło ma każdy znak w osobnym <span>, więc samo innerHTML by go nie znalazło
    expect(document.body.textContent).not.toMatch(jawny);
    await klik("Pokaż hasło");
    await klik("Pokaż notatkę");
    await waitFor(() => expect(document.body).toHaveTextContent(STARE));
    await waitFor(() => expect(document.body).toHaveTextContent("tajna notatka"));
    await zablokuj();
    expect(document.body.textContent).not.toMatch(jawny);
    await odblokuj();
    await screen.findByText(/^siła: \S+ · 13 zn\.$/);
    expect(screen.getByRole("button", { name: "Pokaż hasło" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(jawny);
  });

  it("menedżery haseł nie przechwytują pól okna, a zamaskowanego hasła nie da się skopiować ani wyciąć", async () => {
    vi.stubGlobal("CSS", { supports: () => true });
    await pokaz();
    await edycja();
    for (const p of [pole("Login"), pole("Hasło"), pole("Notatka · szyfrowana, opcjonalnie")]) {
      expect(p).toHaveAttribute("autocomplete", "off");
      expect(p).toHaveAttribute("data-1p-ignore");
      expect(p).toHaveAttribute("data-lpignore", "true");
      expect(p).toHaveAttribute("data-bwignore");
      expect(p).not.toHaveAttribute("name");
    }
    // Maskę daje tylko ta klasa, więc sprawdzamy ją mimo zasady „bez klas CSS”
    expect(pole("Hasło")).toHaveAttribute("type", "text");
    expect(pole("Hasło").className).toContain("text-security:disc");
    expect(fireEvent.copy(pole("Hasło"))).toBe(false);
    expect(fireEvent.cut(pole("Hasło"))).toBe(false);
    await act(async () => void fireEvent.click(within(await okno()).getByRole("button", { name: "Pokaż hasło" })));
    expect(pole("Hasło").className).not.toContain("text-security");
    expect(fireEvent.copy(pole("Hasło"))).toBe(true);
    expect(fireEvent.cut(pole("Hasło"))).toBe(true);
  });

  it("przeglądarka bez maskowania CSS: zwykłe pole hasła bez autouzupełniania", async () => {
    vi.stubGlobal("CSS", { supports: () => false });
    await pokaz();
    await edycja();
    expect(pole("Hasło")).toHaveAttribute("type", "password");
    expect(pole("Hasło")).toHaveAttribute("autocomplete", "new-password");
  });

  it("błąd szyfrowania: nic nie wychodzi, komunikat nie zdradza treści, a hasło zostaje w oknie", async () => {
    await pokaz();
    await edycja();
    await wpisz("Hasło", NOWE);
    const spy = vi.spyOn(crypto.subtle, "encrypt").mockRejectedValue(new Error(NOWE));
    await klik("Zapisz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać");
    expect(document.body.textContent).not.toContain(NOWE.trim());
    expect(akcje.updateRow).not.toHaveBeenCalled();
    expect(pole("Hasło")).toHaveValue(NOWE);
    spy.mockRestore();
  });
});

describe("zamknięcie", () => {
  it("nietknięty nowy wpis znika bez pytania, zmienione hasło pyta, „Wróć” zostawia treść", async () => {
    await pokaz();
    await dodawanie();
    await klik("Anuluj");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(vault.draft.current).toBeNull();

    await dodawanie();
    await wpisz("Hasło", NOWE);
    fireEvent.keyDown(pole("Hasło"), { key: "Escape" });
    expect(await screen.findByRole("alertdialog", { name: "Odrzucić nowe hasło?" })).toBeInTheDocument();
    await klik("Wróć");
    expect(pole("Hasło")).toHaveValue(NOWE);
    await klik("Zamknij");
    await klik("Odrzuć");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(vault.draft.current).toBeNull();
  });

  it("wygenerowane hasło pyta, gdy było pokazane albo wpis ma treść", async () => {
    await pokaz();
    await dodawanie();
    await klik("Pokaż hasło");
    await klik("Anuluj");
    await klik("Odrzuć");
    await dodawanie();
    await wpisz("Serwis", "Notion");
    await klik("Anuluj");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("edycja: zmiana samej kategorii nie pyta, nowe hasło z menu pyta", async () => {
    await pokaz();
    await edycja();
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Prywatne" })));
    await klik("Anuluj");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await edycja("Zmień na nowe hasło");
    expect(pole("Hasło").value).toHaveLength(18);
    await klik("Anuluj");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("edycja", () => {
  it("wysyła tylko zmienione pola z wersją, a „Cofnij” stare szyfrogramy z wersją zapisu", async () => {
    await pokaz();
    await edycja();
    expect(pole("Hasło")).toHaveValue(STARE);
    await wpisz("Hasło", NOWE);
    await wpisz("Notatka · szyfrowana, opcjonalnie", "");
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow).toHaveBeenCalledOnce());
    const [id, values, opcje] = akcje.updateRow.mock.lastCall!;
    expect([id, opcje]).toEqual(["gh", { expected: "v-gh", strict: true }]);
    expect(Object.keys(values).sort()).toEqual(["f-n", "f-p", "f-z"]);
    expect(values["f-n"]).toBeNull();
    expect(await jawne(values["f-p"])).toBe(NOWE);
    bezJawnego(NOWE, STARE, "tajna notatka");
    expect(readAccessLog("u1", "gh").map((z) => z.kind)).toEqual(["changed"]);

    expect(toast.mock.lastCall![0]).toBe("Zapisano „GitHub”");
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.updateRow).toHaveBeenLastCalledWith("gh", { "f-p": wpis.password, "f-n": wpis.note, "f-z": "2026-10-02" }, { expected: "v-2", strict: true });
  });

  it("sama zmiana serwisu nie rusza hasła, daty ani historii; bez zmian nic nie wysyła", async () => {
    await pokaz();
    await edycja();
    await wpisz("Serwis", " GitHub ");
    await klik("Zapisz");
    expect(akcje.updateRow).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await edycja();
    await wpisz("Serwis", "GitLab");
    await klik("Zapisz");
    expect(akcje.updateRow).toHaveBeenCalledExactlyOnceWith("gh", { "f-s": "GitLab" }, { expected: "v-gh", strict: true });
    expect(readAccessLog("u1", "gh")).toEqual([]);
  });

  it("wyczyszczonego hasła nie zapisuje, a wpis po resecie zmienia kategorię bez hasła", async () => {
    const { odswiez } = await pokaz();
    await edycja();
    await wpisz("Hasło", "");
    await klik("Zapisz");
    expect(screen.getByText("Wpisz hasło albo je wygeneruj.")).toBeInTheDocument();
    expect(akcje.updateRow).not.toHaveBeenCalled();
    await klik("Anuluj");

    await odswiez(dane([{ ...wpis, password: null, note: null }]));
    await edycja();
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Prywatne" })));
    await klik("Zapisz");
    expect(akcje.updateRow).toHaveBeenCalledExactlyOnceWith("gh", { "f-k": "dom" }, { expected: "v-gh", strict: true });
  });

  it("nieczytelne hasło i notatka: nietknięte, dopóki nie wpiszesz nowych", async () => {
    const inny = await encryptSecret((await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"])) as CryptoKey, "obce", 1);
    await pokaz(dane([{ ...wpis, password: "broken", note: inny }]));
    await edycja();
    expect(screen.getAllByText("Nie da się odczytać. Wpisz nową wartość, żeby ją zastąpić.")).toHaveLength(2);
    expect(pole("Hasło")).toHaveValue("");
    await wpisz("Login", "inny");
    await klik("Zapisz");
    expect(akcje.updateRow).toHaveBeenLastCalledWith("gh", { "f-l": "inny" }, expect.anything());

    await edycja();
    await wpisz("Hasło", NOWE);
    await wpisz("Notatka · szyfrowana, opcjonalnie", "nowa");
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow).toHaveBeenCalledTimes(2));
    expect(Object.keys(akcje.updateRow.mock.lastCall![1]).sort()).toEqual(["f-n", "f-p", "f-z"]);
    // Śmiecia spod hasła nie da się odesłać; nieczytelny szyfrogram notatki tak
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.updateRow.mock.lastCall![1]).toEqual({ "f-n": inny });
  });

  it("„Edytuj” tuż po zapisie i po „Cofnij”, przed odświeżeniem danych: nowe wartości i nowa wersja", async () => {
    await pokaz();
    await edycja();
    await wpisz("Hasło", NOWE);
    await wpisz("Serwis", "GitLab");
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow).toHaveBeenCalledOnce());
    akcje.updateRow.mockResolvedValue({ ok: true, updatedAt: "v-3" });
    await edycja();
    expect(pole("Hasło")).toHaveValue(NOWE);
    expect(pole("Serwis")).toHaveValue("GitLab");
    await wpisz("Login", "inny");
    await klik("Zapisz");
    expect(akcje.updateRow).toHaveBeenLastCalledWith("gh", { "f-l": "inny" }, { expected: "v-2", strict: true });

    akcje.updateRow.mockResolvedValue({ ok: true, updatedAt: "v-4" });
    await act(() => toast.mock.lastCall![1].action.onClick());
    await edycja();
    expect(pole("Login")).toHaveValue("mejson");
    await wpisz("Adres", "x.pl");
    await klik("Zapisz");
    expect(akcje.updateRow).toHaveBeenLastCalledWith("gh", { "f-u": "x.pl" }, { expected: "v-4", strict: true });
  });

  it("wersja z serwera wygrywa z zapamiętaną po zapisie", async () => {
    const { odswiez } = await pokaz();
    await edycja();
    await wpisz("Login", "inny");
    await klik("Zapisz");
    await odswiez(dane([{ ...wpis, version: "v-obca", login: "z innej karty" }]));
    await edycja();
    expect(pole("Login")).toHaveValue("z innej karty");
  });

  it("konflikt przy samej notatce każe skopiować notatkę, a przy kategorii nic", async () => {
    akcje.updateRow.mockResolvedValue({ ok: false, message: ZMIENIONY, code: "conflict" });
    await pokaz();
    await edycja();
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Prywatne" })));
    await klik("Zapisz");
    expect(screen.getByRole("alert").textContent).toBe("Ten wpis zmienił się albo zniknął w innej karcie. Zamknij okno i otwórz wpis jeszcze raz.");
    await wpisz("Notatka · szyfrowana, opcjonalnie", "nowa");
    await klik("Zapisz");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Ten wpis zmienił się albo zniknął w innej karcie. Skopiuj notatkę, zamknij okno i otwórz wpis jeszcze raz."));
  });

  it("konflikt wersji zostawia okno i treść, a ponowny zapis idzie ze starą wersją", async () => {
    akcje.updateRow.mockResolvedValue({ ok: false, message: ZMIENIONY, code: "conflict" });
    const { odswiez } = await pokaz();
    await edycja();
    await wpisz("Hasło", NOWE);
    await klik("Zapisz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ten wpis zmienił się albo zniknął w innej karcie. Skopiuj nowe hasło, zamknij okno i otwórz wpis jeszcze raz.");
    await odswiez(dane([{ ...wpis, version: "v-obca", service: "Obcy" }]));
    expect(pole("Hasło")).toHaveValue(NOWE);
    expect(pole("Serwis")).toHaveValue("GitHub");
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow).toHaveBeenCalledTimes(2));
    expect(akcje.updateRow.mock.lastCall![2]).toEqual({ expected: "v-gh", strict: true });
    expect(toast).not.toHaveBeenCalled();
  });

  it("sejf zresetowany w innej karcie: treść zostaje, blokada dopiero po zamknięciu", async () => {
    akcje.updateRow.mockResolvedValue({ ok: false, message: "Sejf zmienił się w innej karcie. Odblokuj go ponownie.", code: "stale_generation" });
    await pokaz();
    await edycja();
    await wpisz("Hasło", NOWE);
    await klik("Zapisz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Sejf zmienił się w innej karcie.");
    expect(pole("Hasło")).toHaveValue(NOWE);
    expect(vault.status).toBe("odblokowany");
    await klik("Anuluj");
    await klik("Odrzuć");
    expect(vault.status).toBe("zablokowany");
    expect(vault.draft.current).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it("blokada w trakcie odszyfrowywania przy otwieraniu: okno się nie pojawia, także po ponownym odblokowaniu", async () => {
    await pokaz();
    const prawdziwe = crypto.subtle.decrypt.bind(crypto.subtle);
    let pusc!: () => void;
    const czekaj = new Promise<void>((r) => (pusc = r));
    const spy = vi.spyOn(crypto.subtle, "decrypt").mockImplementation(async (...a) => {
      await czekaj;
      return prawdziwe(...a);
    });
    fireEvent.keyDown(screen.getByRole("button", { name: "Akcje" }), { key: "Enter" });
    await act(async () => void fireEvent.click(await screen.findByRole("menuitem", { name: "Edytuj" })));
    await zablokuj();
    await odblokuj();
    await act(async () => pusc());
    spy.mockRestore();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(STARE);
  });
});

describe("szkic", () => {
  it("blokada: hasła nie ma w DOM ani w szkicu, po odblokowaniu okno wraca z treścią i tą samą wersją", async () => {
    await pokaz();
    await edycja();
    await wpisz("Hasło", NOWE);
    await wpisz("Notatka · szyfrowana, opcjonalnie", "świeża notatka");
    await zablokuj();
    expect(document.body.innerHTML).not.toMatch(/zażółć|świeża/);
    expect(screen.queryByRole("heading", { name: "Edytuj hasło" })).not.toBeInTheDocument();
    expect(isSecretValue(vault.draft.current)).toBe(true);
    expect(JSON.stringify(vault.draft.current)).not.toMatch(/zażółć|świeża|GitHub/);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toMatch(/zażółć|świeża/);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf się zablokował. Okno wróci po odblokowaniu.");

    await odblokuj();
    await okno();
    expect(pole("Hasło")).toHaveValue(NOWE);
    expect(pole("Notatka · szyfrowana, opcjonalnie")).toHaveValue("świeża notatka");
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow).toHaveBeenCalled());
    expect(akcje.updateRow.mock.lastCall![2]).toEqual({ expected: "v-gh", strict: true });
    expect(vault.draft.current).toBeNull();
  });

  it("blokada tuż po otwarciu: wygenerowane, nietknięte hasło też wraca", async () => {
    await pokaz();
    await dodawanie();
    const wygenerowane = pole("Hasło").value;
    await zablokuj();
    expect(document.body.innerHTML).not.toContain(wygenerowane);
    await odblokuj();
    await okno();
    expect(pole("Hasło")).toHaveValue(wygenerowane);
  });

  it("wpis zmieniony gdzie indziej przed odblokowaniem: zapis idzie ze starą wersją; usunięty: treść wraca jako nowy wpis", async () => {
    const { odswiez } = await pokaz();
    await edycja();
    await wpisz("Hasło", NOWE);
    await zablokuj();
    await odswiez(dane([{ ...wpis, version: "v-obca" }]));
    await odblokuj();
    await okno();
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow.mock.lastCall?.[2]).toEqual({ expected: "v-gh", strict: true }));

    await edycja();
    await wpisz("Hasło", NOWE);
    await zablokuj();
    await odswiez(dane([moodle]));
    await odblokuj();
    expect(await screen.findByText("Tego wpisu nie ma już w sejfie. Zapis doda nowy.")).toBeInTheDocument();
    expect(pole("Hasło")).toHaveValue(NOWE);
    await klik("Dodaj do sejfu");
    await waitFor(() => expect(akcje.addRow).toHaveBeenCalledOnce());
  });

  it("sejf założony od nowa w innej karcie w czasie blokady: komunikat, że hasła nie da się odzyskać, raz", async () => {
    await pokaz();
    await dodawanie();
    await wpisz("Hasło", NOWE);
    await zablokuj();
    const { material: nowyMaterial, key } = await createVaultMaterial("Nowe-glowne-456");
    sejf.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: DOMYSLNE_USTAWIENIA, vault: { ...nowyMaterial, generation: 2, created_at: "", updated_at: "w2" } });
    vi.mocked(unwrapDataKey).mockImplementation(async (_, m) => (m.wrapped_key === nowyMaterial.wrapped_key ? key : null));
    expect(toast.error).not.toHaveBeenCalled();
    await odblokuj();
    expect(vault.status).toBe("odblokowany");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(UTRATA);
    await zablokuj();
    await odblokuj();
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("sejf usunięty w innej karcie w czasie blokady: ten sam komunikat", async () => {
    await pokaz();
    await dodawanie();
    await wpisz("Hasło", NOWE);
    await zablokuj();
    sejf.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: DOMYSLNE_USTAWIENIA, vault: null });
    vi.mocked(unwrapDataKey).mockResolvedValue(null);
    await odblokuj();
    expect(vault.status).toBe("brak");
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(UTRATA);
  });

  it("nieczytelny szkic: komunikat i od razu okno, o które chodziło", async () => {
    const obcy = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    await pokaz();
    vault.draft.current = await encryptSecret(obcy, "{}", 1);
    await edycja();
    expect(pole("Hasło")).toHaveValue(STARE);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(UTRATA);
  });

  it("blokada w trakcie szyfrowania przy zapisie: nic nie wychodzi, szkic zostaje", async () => {
    await pokaz();
    await dodawanie();
    await wypelnij();
    await wpisz("Hasło", NOWE);
    const szyfruj = crypto.subtle.encrypt.bind(crypto.subtle);
    let pusc!: () => void;
    const czekaj = new Promise<void>((r) => (pusc = r));
    const spy = vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...a) => {
      await czekaj;
      return szyfruj(...a);
    });
    await klik("Dodaj do sejfu");
    expect(spy).toHaveBeenCalledOnce();
    await zablokuj();
    await act(async () => pusc());
    await odblokuj();
    await okno();
    expect(pole("Hasło")).toHaveValue(NOWE);
    expect(akcje.addRow).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it.each([
    ["conflict", "Nie zapisano wpisu, bo zmienił się w innej karcie. Okno wróci po odblokowaniu sejfu na ekranie Hasła."],
    ["stale_generation", "Nie zapisano wpisu, bo sejf zmienił się w innej karcie."],
  ])("%s po zniknięciu okna nie każe z niego kopiować, a okno wraca", async (code, komunikat) => {
    let koniec!: (w: unknown) => void;
    akcje.updateRow.mockReturnValueOnce(new Promise((r) => (koniec = r)));
    await pokaz();
    await edycja();
    await wpisz("Hasło", NOWE);
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow).toHaveBeenCalled());
    await zablokuj();
    await act(async () => koniec({ ok: false, message: ZMIENIONY, code }));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(komunikat);
    await odblokuj();
    await okno();
    expect(pole("Hasło")).toHaveValue(NOWE);
  });

  it("wyjście z ekranu: hasła nie ma w DOM; powrót pyta o hasło główne, „Anuluj” zostawia szkic, a „Dodaj hasło” go nie zastępuje", async () => {
    sejf.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: { ...DOMYSLNE_USTAWIENIA, askOnReveal: true }, vault: { ...material, generation: 1, created_at: "", updated_at: "w1" } });
    const { przelacz } = await pokaz();
    await dodawanie();
    await wpisz("Hasło", NOWE);
    await przelacz("hidden");
    expect(document.body.innerHTML).not.toContain("zażółć");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await przelacz("visible");
    const pytanie = within(await screen.findByRole("dialog", { name: "Potwierdź hasłem głównym" }));
    await act(async () => void fireEvent.click(pytanie.getByRole("button", { name: "Anuluj" })));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(vault.draft.current).not.toBeNull();

    await klik("Dodaj hasło");
    await wpisz("Hasło główne", "Haslo-glowne-123");
    await klik("Potwierdź");
    await screen.findByRole("heading", { name: "Dodaj hasło" });
    expect(pole("Hasło")).toHaveValue(NOWE);
  });

  it("wyjście z ekranu zamyka pytanie o hasło główne razem z wpisanym hasłem i niczego nie odsłania", async () => {
    sejf.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: { ...DOMYSLNE_USTAWIENIA, askOnReveal: true }, vault: { ...material, generation: 1, created_at: "", updated_at: "w1" } });
    const { przelacz } = await pokaz();
    await klik("Pokaż hasło");
    await wpisz("Hasło główne", "Haslo-glowne-123");
    await przelacz("hidden");
    expect(screen.queryByLabelText("Hasło główne")).not.toBeInTheDocument();
    await przelacz("visible");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(STARE);
  });

  it("nieudane odświeżenie danych zdejmuje ekran, a po ponowieniu okno wraca ze szkicu", async () => {
    const ekran = (dziala: boolean) => (
      <VaultProvider>
        <Uchwyt />
        {dziala ? <PasswordsView data={dane()} /> : <LoadFailed />}
      </VaultProvider>
    );
    const { rerender } = render(ekran(true));
    await waitFor(() => expect(vault.status).toBe("zablokowany"));
    await odblokuj();
    await edycja();
    await wpisz("Hasło", NOWE);
    await act(async () => rerender(ekran(false)));
    expect(document.body.innerHTML).not.toContain("zażółć");
    await klik("Spróbuj ponownie");
    expect(router.refresh).toHaveBeenCalledOnce();
    await act(async () => rerender(ekran(true)));
    await okno();
    expect(pole("Hasło")).toHaveValue(NOWE);
    await klik("Zapisz");
    await waitFor(() => expect(akcje.updateRow.mock.lastCall?.[2]).toEqual({ expected: "v-gh", strict: true }));
  });

  it("powrót na ekran bez „Pytaj o hasło” od razu otwiera okno", async () => {
    const { przelacz } = await pokaz();
    await dodawanie();
    await wpisz("Hasło", NOWE);
    await przelacz("hidden");
    await przelacz("visible");
    await okno();
    expect(pole("Hasło")).toHaveValue(NOWE);
  });

  it("blokada w trakcie zapisu: po sukcesie okno nie wraca i komunikat nie podaje nazwy", async () => {
    let koniec!: (w: unknown) => void;
    akcje.addRow.mockReturnValueOnce(new Promise((r) => (koniec = r)));
    await pokaz();
    await dodawanie();
    await wypelnij();
    await wpisz("Hasło", NOWE);
    await klik("Dodaj do sejfu");
    await waitFor(() => expect(akcje.addRow).toHaveBeenCalled());
    await zablokuj();
    // Odblokowany przed odpowiedzią: okno czeka na wynik, więc nie da się dodać wpisu drugi raz
    await odblokuj();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await zablokuj();
    await act(async () => koniec({ ok: true, row: { id: "nowy", updatedAt: "v-nowy" } }));
    expect(toast.mock.lastCall![0]).toBe("Dodano wpis do sejfu");
    expect(vault.draft.current).toBeNull();
    await odblokuj();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("blokada w trakcie zapisu, który się nie udał: komunikat i szkic zostają", async () => {
    let koniec!: (w: unknown) => void;
    akcje.addRow.mockReturnValueOnce(new Promise((r) => (koniec = r)));
    await pokaz();
    await dodawanie();
    await wypelnij();
    await wpisz("Hasło", NOWE);
    await klik("Dodaj do sejfu");
    await waitFor(() => expect(akcje.addRow).toHaveBeenCalled());
    await zablokuj();
    await act(async () => koniec({ ok: false, message: "Nie udało się zapisać." }));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Nie udało się zapisać. Okno wróci po odblokowaniu sejfu na ekranie Hasła.");
    await odblokuj();
    await okno();
    expect(pole("Hasło")).toHaveValue(NOWE);
    expect(pole("Serwis")).toHaveValue(" Notion ");
  });
});
