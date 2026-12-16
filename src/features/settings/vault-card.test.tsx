import * as React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";

// Okno resetu sejfu odświeża dane strony routerem
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => "/hasla" }));

const { getVault, createVault, rewrapVaultAction, resetVault, countSecrets, saveVaultSettings } =
  vi.hoisted(() => ({
    saveVaultSettings: vi.fn(),
    getVault: vi.fn(),
    createVault: vi.fn(),
    rewrapVaultAction: vi.fn(),
    resetVault: vi.fn(),
    countSecrets: vi.fn(),
  }));

// Akcje serwerowe są mockowane, kryptografia (PBKDF2, AES-GCM) jest prawdziwa
vi.mock("@/features/vault/get-vault", () => ({ getVault }));
vi.mock("@/features/vault/actions", () => ({
  createVault,
  rewrapVault: rewrapVaultAction,
  resetVault,
  countSecrets,
  saveVaultSettings,
}));

// webCryptoAvailable owinięte w vi.fn, żeby w jednym teście wymusić „nieobsługiwany”
vi.mock("@/features/vault/crypto", async (importOriginal) => {
  const oryginal =
    await importOriginal<typeof import("@/features/vault/crypto")>();
  return {
    ...oryginal,
    webCryptoAvailable: vi.fn(oryginal.webCryptoAvailable),
  };
});

import {
  createVaultMaterial,
  unwrapDataKey,
  webCryptoAvailable,
  type VaultMaterial,
} from "@/features/vault/crypto";
import { useVault, VaultProvider } from "@/features/vault/vault-provider";
import { VaultCard } from "./vault-card";

const STARE = "Stare-haslo-glowne-1";
const NOWE = "Nowe-haslo-glowne-22";
let material: VaultMaterial;

function zSejfem() {
  getVault.mockResolvedValue({
    ok: true,
    userId: "u1",
    vault: {
      ...material,
      generation: 1,
      created_at: "2026-11-21T10:00:00Z",
      updated_at: "2026-11-21T10:00:00Z",
    },
  });
}

// Mały komponent testowy: odblokowuje sejf prawdziwym unlock podanym hasłem (karta nie ma własnego pola odblokowania)
function Odblokuj({ haslo, etykieta }: { haslo: string; etykieta: string }) {
  const { unlock } = useVault();
  const [blad, setBlad] = React.useState("");
  return (
    <>
      <button
        onClick={() =>
          void unlock(haslo).then((w) => setBlad(w.ok ? "" : w.message))
        }
      >
        {etykieta}
      </button>
      <span data-testid={`blad-${etykieta}`}>{blad}</span>
    </>
  );
}

// Pokazuje status providera (osobno, żeby nie dublować go przy kilku przyciskach)
function StatusProvidera() {
  const { status } = useVault();
  return <span data-testid="status">{status}</span>;
}

async function zamontuj() {
  render(
    <VaultProvider>
      <Odblokuj haslo={STARE} etykieta="test-odblokuj" />
      <StatusProvidera />
      <VaultCard />
    </VaultProvider>,
  );
  await act(async () => {});
  await act(async () => {});
}

beforeAll(async () => {
  material = (await createVaultMaterial(STARE)).material;
}, 30000);

beforeEach(() => {
  countSecrets.mockResolvedValue({ ok: true, passwords: 3, notes: 0 });
});

afterEach(() => {
  vi.clearAllMocks();
  getVault.mockReset();
  createVault.mockReset();
  rewrapVaultAction.mockReset();
  resetVault.mockReset();
  localStorage.clear();
  // Przywraca prawdziwe webCryptoAvailable po teście „nieobsługiwany”
  vi.mocked(webCryptoAvailable).mockRestore();
});

// Pyta o hasło jak podgląd sekretu i pokazuje odpowiedź
function Podglad() {
  const { confirmReveal } = useVault();
  const [wynik, setWynik] = React.useState("");
  return (
    <>
      <button onClick={() => void confirmReveal().then((ok) => setWynik(ok ? "tak" : "nie"))}>test-podglad</button>
      <span data-testid="podglad">{wynik}</span>
    </>
  );
}

describe("VaultCard", () => {
  const status = (tekst: string) => waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent(tekst), { timeout: 10000 });
  const klik = (user: ReturnType<typeof userEvent.setup>, name: string | RegExp) => user.click(screen.getByRole("button", { name }));
  async function wypelnij(user: ReturnType<typeof userEvent.setup>, obecne: string, nowe: string) {
    const okno = within(screen.getByRole("dialog"));
    await user.clear(okno.getByLabelText("Obecne hasło główne"));
    await user.type(okno.getByLabelText("Obecne hasło główne"), obecne);
    for (const pole of ["Nowe hasło główne", "Powtórz"]) {
      await user.clear(okno.getByLabelText(pole));
      await user.type(okno.getByLabelText(pole), nowe);
    }
    await user.click(okno.getByRole("button", { name: "Zmień hasło główne" }));
  }

  it("blokada i schowek: zapis od razu, błąd cofa wybór", async () => {
    zSejfem();
    const user = userEvent.setup();
    await zamontuj();
    const schowek = screen.getByRole("switch", { name: "Czyść schowek" });
    saveVaultSettings.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    await user.click(schowek);
    await waitFor(() => expect(schowek).toBeChecked());
    expect(screen.getByText("Nie udało się zapisać.")).toBeInTheDocument();
    saveVaultSettings.mockResolvedValueOnce({ ok: true });
    await user.click(schowek);
    expect(saveVaultSettings).toHaveBeenLastCalledWith({ clearClipboard: false });
    await waitFor(() => expect(schowek).not.toBeChecked());
  });

  it("wyłączenie pytania przy podglądzie wymaga odblokowanego sejfu", async () => {
    zSejfem();
    const user = userEvent.setup();
    await zamontuj();
    const pytaj = screen.getByRole("switch", { name: "Pytaj o hasło przy podglądzie" });
    saveVaultSettings.mockResolvedValue({ ok: true });
    await user.click(pytaj);
    await waitFor(() => expect(pytaj).toBeChecked());
    await user.click(pytaj);
    expect(screen.getByText("Odblokuj sejf, żeby to wyłączyć.")).toBeInTheDocument();
    expect(pytaj).toBeChecked();
    expect(saveVaultSettings).toHaveBeenCalledTimes(1);
  });

  it("wyjście z Ustawień zamyka okno z hasłami głównymi", async () => {
    zSejfem();
    const user = userEvent.setup();
    const Trasa = ({ mode }: { mode: "visible" | "hidden" }) => (
      <VaultProvider>
        <React.Activity mode={mode}>
          <VaultCard />
        </React.Activity>
      </VaultProvider>
    );
    const { rerender } = render(<Trasa mode="visible" />);
    await user.click(await screen.findByRole("button", { name: "Zmień hasło główne…" }));
    await user.type(screen.getByLabelText("Obecne hasło główne"), STARE);
    rerender(<Trasa mode="hidden" />);
    await act(async () => {});
    rerender(<Trasa mode="visible" />);
    await act(async () => {});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await klik(user, "Zmień hasło główne…");
    expect(screen.getByLabelText("Obecne hasło główne")).toHaveValue("");
  });

  it("wyjście z Ustawień zamyka pytanie o hasło główne", async () => {
    const user = userEvent.setup();
    zSejfem();
    getVault.mockResolvedValue({ ...(await getVault()), settings: { lockMin: 5, clearClipboard: true, askOnReveal: true } });
    const ekran = (mode: "visible" | "hidden") => (
      <VaultProvider>
        <Odblokuj haslo={STARE} etykieta="test-odblokuj" />
        <React.Activity mode={mode}>
          <VaultCard />
        </React.Activity>
      </VaultProvider>
    );
    const { rerender } = render(ekran("visible"));
    await user.click(screen.getByRole("button", { name: "test-odblokuj" }));
    await screen.findByText("Sejf odblokowany");
    await user.click(screen.getByRole("switch", { name: "Pytaj o hasło przy podglądzie" }));
    expect(screen.getByRole("dialog", { name: "Potwierdź hasłem głównym" })).toBeInTheDocument();
    await act(async () => rerender(ekran("hidden")));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(saveVaultSettings).not.toHaveBeenCalled();
  }, 30000);

  it("bez sejfu: „Ustaw sejf” otwiera tworzenie, a pozostałych kart nie ma", async () => {
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    const user = userEvent.setup();
    await zamontuj();
    expect(screen.queryByTestId("karta-sejf-haslo")).not.toBeInTheDocument();
    await klik(user, "Ustaw sejf");
    expect(screen.queryByTestId("karta-sejf")).not.toBeInTheDocument();
  });

  it("zmiana hasła: za słabe nie wychodzi, złe obecne wraca przy polu, po dobrej stare już nie odblokowuje", async () => {
    zSejfem();
    rewrapVaultAction.mockResolvedValue({ ok: true, updated_at: "2026-11-21T11:00:00Z" });
    const user = userEvent.setup();
    await zamontuj();
    await klik(user, "Zmień hasło główne…");
    await wypelnij(user, STARE, "aaaaaaaaaaaaa");
    expect(screen.getByRole("dialog")).toHaveTextContent("Za słabe. Potrzebne co najmniej „Mocne”.");
    await wypelnij(user, "Zle-haslo-glowne-9", NOWE);
    await waitFor(() => expect(screen.getByLabelText("Obecne hasło główne")).toHaveAccessibleDescription(/Nieprawidłowe hasło główne\. Zostały 4 próby/), { timeout: 10000 });
    expect(rewrapVaultAction).not.toHaveBeenCalled();
    await wypelnij(user, STARE, NOWE);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument(), { timeout: 10000 });
    expect(screen.getByText("Hasło główne zmienione. Odblokuj sejf nowym hasłem.")).toBeInTheDocument();
    // Nowe hasło nie wychodzi z przeglądarki, a zapisany materiał otwiera tylko ono
    expect(JSON.stringify(rewrapVaultAction.mock.calls)).not.toContain(NOWE);
    const zapisane = rewrapVaultAction.mock.calls[0][0] as VaultMaterial;
    expect(await unwrapDataKey(STARE, zapisane)).toBeNull();
    expect(await unwrapDataKey(NOWE, zapisane)).not.toBeNull();
  }, 40000);

  it("reset po wpisaniu RESETUJ wraca do „Ustaw sejf”, a nie do formularza tworzenia", async () => {
    zSejfem();
    resetVault.mockResolvedValue({ ok: true, cleared: 3 });
    const user = userEvent.setup();
    await zamontuj();
    await klik(user, "Zresetuj sejf…");
    const okno = within(screen.getByRole("alertdialog"));
    getVault.mockResolvedValue({ ok: true, userId: "u1", vault: null });
    await user.type(okno.getByRole("textbox"), "RESETUJ");
    await user.click(okno.getByRole("button", { name: /Zresetuj/ }));
    expect(await screen.findByRole("button", { name: "Ustaw sejf" })).toBeInTheDocument();
  });

  it("„Zablokuj teraz” jest tylko przy otwartym sejfie i go zamyka", async () => {
    zSejfem();
    const user = userEvent.setup();
    await zamontuj();
    expect(screen.queryByRole("button", { name: "Zablokuj teraz" })).not.toBeInTheDocument();
    await klik(user, "test-odblokuj");
    await status("odblokowany");
    await klik(user, "Zablokuj teraz");
    await status("zablokowany");
  });

  it("nieobsługiwana przeglądarka: alert bez formularzy", async () => {
    vi.mocked(webCryptoAvailable).mockReturnValue(false);
    zSejfem();
    await zamontuj();
    expect(screen.getByRole("alert")).toHaveTextContent("Sejf wymaga nowoczesnej przeglądarki");
    expect(screen.queryByTestId("karta-sejf-haslo")).not.toBeInTheDocument();
  });
});
