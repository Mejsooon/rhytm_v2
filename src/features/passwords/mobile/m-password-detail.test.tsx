import * as React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { toast } = vi.hoisted(() => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("sonner", () => ({ toast }));

const vault = vi.hoisted(() => ({ state: {} as Record<string, unknown> }));
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => vault.state }));

import type { PageField } from "@/features/pages/fields";
import type { PageRow } from "@/features/pages/table-model";
import { MPasswordDetail } from "./m-password-detail";

const IV = btoa("iv-dwanascie");
const SZYFR_GOOGLE = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-google-1") };
const SZYFR_NOTATKA = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-notatka-1") };
const SZYFR_GITHUB = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-github-1") };
// Inny szyfrogram tego samego hasła co Google (inne IV w prawdziwym sejfie)
const SZYFR_POCZTA = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-poczta-1") };
const SZYFR_NOWY = { v: 1, g: 1, iv: IV, ct: btoa("szyfrogram-nowy-1") };
const JAWNE: Record<string, string> = {
  [SZYFR_GOOGLE.ct]: "k7#Vq2!mLp9z",
  [SZYFR_NOTATKA.ct]: "Kody zapasowe w sejfie",
  [SZYFR_GITHUB.ct]: "Gh_42!xTr8w",
  [SZYFR_POCZTA.ct]: "k7#Vq2!mLp9z",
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
    config: { options: [{ id: "k-praca", label: "Praca", color: "#0070f3" }] },
    position: 4,
    isTitle: false,
  },
  { id: "f-notatka", name: "Notatka", type: "secret", config: {}, position: 5, isTitle: false },
];

const GOOGLE: PageRow = {
  id: "r1",
  values: { "f-serwis": "Google", "f-login": "mejson@example.com", "f-haslo": SZYFR_GOOGLE, "f-url": "https://accounts.google.com", "f-kat": "k-praca", "f-notatka": SZYFR_NOTATKA },
  position: 0,
  deletedAt: null,
  updatedAt: "2026-09-01T10:00:00Z",
};
const GITHUB: PageRow = { id: "r2", values: { "f-serwis": "GitHub", "f-haslo": SZYFR_GITHUB }, position: 1, deletedAt: null };
const POCZTA: PageRow = { id: "r3", values: { "f-serwis": "Poczta", "f-haslo": SZYFR_POCZTA }, position: 2, deletedAt: null };

function stan(status = "odblokowany") {
  const decrypt = vi.fn(async (v: { ct: string }) => JAWNE[v.ct] ?? null);
  const encrypt = vi.fn(async () => SZYFR_NOWY);
  vault.state = { status, remainingMs: 292_000, decrypt, encrypt, lock: vi.fn(), confirmReveal: async () => true };
  return { decrypt, encrypt };
}

function widok(opcje: Partial<React.ComponentProps<typeof MPasswordDetail>> = {}) {
  const props = {
    row: GOOGLE,
    fields: POLA,
    allRows: [GOOGLE, GITHUB],
    onClose: vi.fn(),
    onEdit: vi.fn(),
    api: {
      view: { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [] as string[] },
      updateCell: vi.fn(async () => true),
      planClipboardClear: vi.fn(() => true),
      today: "2026-12-03" as const,
    },
    timezone: "Europe/Warsaw",
    ...opcje,
  };
  const wynik = render(<MPasswordDetail {...props} />);
  return { ...wynik, props, rerenderWidok: () => wynik.rerender(<MPasswordDetail {...props} />) };
}

describe("MPasswordDetail", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("arkusz „Hasło”: serwis, adres · kategoria, login; hasło pod maską do „Pokaż hasło”, które odszyfrowuje raz", async () => {
    const user = userEvent.setup();
    const { decrypt } = stan();
    widok();
    expect(screen.getByRole("dialog", { name: "Hasło" })).toBeInTheDocument();
    expect(screen.getByText("Google")).toBeInTheDocument();
    expect(screen.getByText("accounts.google.com · Praca")).toBeInTheDocument();
    expect(screen.getByText("mejson@example.com")).toBeInTheDocument();
    expect(screen.queryByText("k7#Vq2!mLp9z")).not.toBeInTheDocument();
    expect(screen.getAllByText("••••••••••••").length).toBeGreaterThan(0);
    await waitFor(() => expect(screen.queryByText("…")).not.toBeInTheDocument());
    const przed = decrypt.mock.calls.length;
    await user.click(screen.getByRole("button", { name: "Pokaż hasło" }));
    expect(await screen.findByText("k7#Vq2!mLp9z")).toHaveAttribute("translate", "no");
    expect(decrypt.mock.calls.length - przed).toBe(1);
    expect(decrypt).toHaveBeenLastCalledWith(SZYFR_GOOGLE);
    await user.click(screen.getByRole("button", { name: "Ukryj hasło" }));
    expect(screen.queryByText("k7#Vq2!mLp9z")).not.toBeInTheDocument();
  });

  it("notatka odszyfrowuje się dopiero po „Pokaż notatkę”", async () => {
    const user = userEvent.setup();
    const { decrypt } = stan();
    widok();
    await waitFor(() => expect(screen.queryByText("…")).not.toBeInTheDocument());
    expect(decrypt).not.toHaveBeenCalledWith(SZYFR_NOTATKA);
    await user.click(screen.getByRole("button", { name: "Pokaż notatkę" }));
    expect(await screen.findByText("Kody zapasowe w sejfie")).toBeInTheDocument();
  });

  it("generator: 18 znaków z cyfrą i symbolem z crypto.getRandomValues, „Nowe” losuje inne", async () => {
    const user = userEvent.setup();
    stan();
    const losowe = vi.spyOn(crypto, "getRandomValues");
    const mathRandom = vi.spyOn(Math, "random");
    widok();
    const pole = screen.getByLabelText("Wygenerowane hasło");
    const pierwsze = pole.textContent ?? "";
    expect(pierwsze).toHaveLength(18);
    expect(pierwsze).toMatch(/[0-9]/);
    expect(pierwsze).toMatch(/[^A-Za-z0-9]/);
    expect(screen.getByText("bardzo mocne")).toBeInTheDocument();
    expect(screen.getByText("18 znaków · cyfry · symbole")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Nowe" }));
    const drugie = screen.getByLabelText("Wygenerowane hasło").textContent ?? "";
    expect(drugie).toHaveLength(18);
    expect(drugie).not.toBe(pierwsze);
    expect(losowe).toHaveBeenCalled();
    expect(mathRandom).not.toHaveBeenCalled();
  });

  it("„Użyj” szyfruje wygenerowane hasło i zapisuje szyfrogram przez updateCell, potem toast", async () => {
    const user = userEvent.setup();
    const { encrypt } = stan();
    const { props } = widok();
    const wygenerowane = screen.getByLabelText("Wygenerowane hasło").textContent;
    await user.click(screen.getByRole("button", { name: "Użyj" }));
    expect(encrypt).toHaveBeenCalledWith(wygenerowane);
    expect(props.api.updateCell).toHaveBeenCalledWith(GOOGLE, POLA[2], SZYFR_NOWY);
    // Tekst jawny nie trafia do zapisu
    expect(props.api.updateCell).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), wygenerowane);
    expect(toast).toHaveBeenCalledWith("Zapisano nowe hasło", expect.objectContaining({ action: expect.anything() }));
  });

  it("„Cofnij” w toaście po „Użyj” zapisuje z powrotem stary szyfrogram", async () => {
    const user = userEvent.setup();
    stan();
    const { props } = widok();
    await user.click(screen.getByRole("button", { name: "Użyj" }));
    const opcje = toast.mock.calls[0][1] as { action: { label: string; onClick: () => void } };
    expect(opcje.action.label).toBe("Cofnij");
    opcje.action.onClick();
    expect(props.api.updateCell).toHaveBeenLastCalledWith(GOOGLE, POLA[2], SZYFR_GOOGLE);
  });

  it("„Używane też w” znajduje serwis z tym samym hasłem, a bez duplikatu pokazuje „nigdzie ✓”", async () => {
    stan();
    const { unmount } = widok({ allRows: [GOOGLE, GITHUB, POCZTA] });
    expect(await screen.findByText("Poczta")).toBeInTheDocument();
    unmount();
    widok();
    expect(await screen.findByText("nigdzie ✓")).toBeInTheDocument();
  });

  it("pola ukryte w aktywnym widoku znikają (Login, URL, Notatka, Hasło), tytuł i Generator zostają", () => {
    stan();
    const api = {
      view: { name: "W", filters: [], sort: [], groupBy: null, hiddenFieldIds: ["f-serwis", "f-login", "f-url", "f-notatka", "f-haslo"] },
      updateCell: vi.fn(async () => true),
      planClipboardClear: vi.fn(() => true),
      today: "2026-12-03" as const,
    };
    widok({ api });
    expect(screen.getByText("Google")).toBeInTheDocument();
    expect(screen.getByText("Praca")).toBeInTheDocument();
    expect(screen.queryByText("mejson@example.com")).not.toBeInTheDocument();
    expect(screen.queryByText("Login")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pokaż notatkę" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Pokaż hasło" })).not.toBeInTheDocument();
    expect(screen.getByText("Generator")).toBeInTheDocument();
  });

  it("„Zmienione” z updatedAt, a bez niego „—”", () => {
    stan();
    const { unmount } = widok();
    expect(screen.getByText("3 mies. temu")).toBeInTheDocument();
    unmount();
    widok({ row: GITHUB });
    expect(screen.getByText("Zmienione").parentElement?.parentElement).toHaveTextContent("—");
  });

  it("„Zmienione” liczy dzień w strefie użytkownika: w Warszawie 23:30 UTC to już następny dzień", () => {
    stan();
    widok({
      row: { ...GOOGLE, updatedAt: "2026-11-16T23:30:00Z" },
      api: {
        view: { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [] },
        updateCell: vi.fn(async () => true),
        planClipboardClear: vi.fn(() => true),
        today: "2026-11-17" as const,
      },
      timezone: "Europe/Warsaw",
    });
    expect(screen.getByText("dziś")).toBeInTheDocument();
  });

  it("„Zmienione” w strefie America/New_York: 03:30 UTC to jeszcze poprzedni dzień", () => {
    stan();
    widok({
      row: { ...GOOGLE, updatedAt: "2026-11-17T03:30:00Z" },
      api: {
        view: { name: "Wszystkie", filters: [], sort: [], groupBy: null, hiddenFieldIds: [] },
        updateCell: vi.fn(async () => true),
        planClipboardClear: vi.fn(() => true),
        today: "2026-11-17" as const,
      },
      timezone: "America/New_York",
    });
    expect(screen.getByText("wczoraj")).toBeInTheDocument();
  });

  it("„Zmienione” w latach odmienia się jak w reszcie aplikacji", () => {
    stan();
    const { unmount } = widok({ row: { ...GOOGLE, updatedAt: "2024-11-01T10:00:00Z" } });
    expect(screen.getByText("2 lata temu")).toBeInTheDocument();
    unmount();
    widok({ row: { ...GOOGLE, updatedAt: "2021-11-01T10:00:00Z" } });
    expect(screen.getByText("5 lat temu")).toBeInTheDocument();
  });

  it("kopiowanie hasła: odszyfrowuje, zapisuje do schowka i planuje czyszczenie, bez odsłaniania", async () => {
    const user = userEvent.setup();
    stan();
    const writeText = vi.fn().mockResolvedValue(undefined);
    vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText } });
    const { props } = widok();
    await user.click(screen.getByRole("button", { name: "Kopiuj hasło" }));
    expect(writeText).toHaveBeenCalledWith("k7#Vq2!mLp9z");
    expect(props.api.planClipboardClear).toHaveBeenCalledTimes(1);
    expect(screen.queryByText("k7#Vq2!mLp9z")).not.toBeInTheDocument();
    vi.unstubAllGlobals();
  });

  it("„Edytuj” woła onEdit", async () => {
    const user = userEvent.setup();
    stan();
    const { props } = widok();
    await user.click(screen.getByRole("button", { name: "Edytuj" }));
    expect(props.onEdit).toHaveBeenCalledTimes(1);
  });

  it("blokada sejfu czyści odsłonięty tekst i zamyka arkusz", async () => {
    const user = userEvent.setup();
    stan();
    const { props, rerenderWidok } = widok();
    await user.click(screen.getByRole("button", { name: "Pokaż hasło" }));
    expect(await screen.findByText("k7#Vq2!mLp9z")).toBeInTheDocument();
    stan("zablokowany");
    act(() => rerenderWidok());
    expect(screen.queryByText("k7#Vq2!mLp9z")).not.toBeInTheDocument();
    expect(props.onClose).toHaveBeenCalled();
  });
});
