import { Activity } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions, vault } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: () => [] }),
  actions: { deleteRow: vi.fn(), restoreRow: vi.fn() },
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
vi.mock("@/features/pages/actions", () => actions);
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ ...vault }) }));
vi.mock("@/features/vault/actions", () => ({ countSecrets: vi.fn().mockResolvedValue({ ok: true, passwords: 1, notes: 0 }) }));

import { readAccessLog } from "./access-log";
import type { Entry, PasswordsData } from "./model";
import { PasswordsView } from "./passwords-view";

const secret = (text: string) => ({ v: 1, g: 1, iv: "iv", ct: `szyfr:${text}` }) as const;
const entry = (id: string, service: string, password: string, o: Partial<Entry> = {}): Entry => ({
  id,
  version: `v-${id}`,
  service,
  login: `login-${id}`,
  url: `${service.toLowerCase()}.com`,
  categoryId: "praca",
  password: secret(password),
  note: null,
  changed: "2026-10-02",
  tfa: true,
  ...o,
});
const ENTRIES = [
  entry("gh", "GitHub", "Gh_42!xTr8w-Lp", { note: secret("tajna notatka") }),
  entry("g1", "Google", "Pierwsze#Konto1"),
  entry("g2", "Google", "Drugie#Konto22"),
  entry("sp", "Spotify", "spotify123", { categoryId: "dom" }),
];
const data = (o: Partial<PasswordsData> = {}): PasswordsData => ({
  blockId: "b",
  fields: { service: "", login: "", password: "", url: "", category: "", note: "", changed: "", tfa: "" },
  categories: [{ id: "praca", name: "Praca" }, { id: "dom", name: "Prywatne" }],
  defaultCategoryId: "dom",
  entries: ENTRIES,
  lastAddedCategoryId: null,
  today: "2026-11-17",
  timezone: "Europe/Warsaw",
  ...o,
});

// The screen with the report computed: only then is there a number instead of "—"
async function show(d = data()) {
  const result = render(<PasswordsView data={d} />);
  await waitFor(() => expect(reportButton("Słabe")).not.toHaveTextContent("—"));
  return { ...result, refresh: (next = d) => result.rerender(<PasswordsView data={next} />) };
}
const reportButton = (k: string) => screen.getByRole("button", { name: new RegExp(`^${k}`) });
const services = () => within(screen.getByRole("tabpanel")).getAllByRole("row").slice(1).map((r) => r.querySelector("button b")!.textContent);
const details = () => within(screen.getByRole("heading", { level: 3, name: /zaszyfrowane/ }).closest("section")!);
const row = (login: string) => within(screen.getByRole("tabpanel")).getByTitle(login).closest("tr")!;
const click = (el: HTMLElement) => act(async () => void fireEvent.click(el));
const content = () => document.body.textContent;
function lock(refresh: () => void) {
  vault.status = "locked";
  vault.decrypt.mockResolvedValue(null);
  refresh();
}
// A decryption the test answers
function slowDecrypt() {
  let end!: (t: string) => void;
  vault.decrypt.mockReturnValueOnce(new Promise((r) => (end = r)));
  return (t: string) => act(async () => end(t));
}
let clipboard: ReturnType<typeof vi.fn>;

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vault.status = "unlocked";
  vault.idleLock.current = false;
  vault.draft.current = null;
  vault.loadFailed = false;
  vault.confirmReveal.mockResolvedValue(true);
  vault.decrypt.mockImplementation(async (v) => v.ct.replace("szyfr:", ""));
  actions.deleteRow.mockResolvedValue({ ok: true, updatedAt: "v-po-usunieciu" });
  actions.restoreRow.mockResolvedValue({ ok: true, updatedAt: "v-po-cofnieciu" });
  clipboard = vi.fn(async () => {});
  vi.stubGlobal("navigator", { ...navigator, clipboard: { writeText: clipboard } });
});
afterEach(() => vi.unstubAllGlobals());

describe("report and table", () => {
  it("a click on \"Słabe\" filters the table and returns to \"Wszystkie\", a second click clears the filter", async () => {
    const user = userEvent.setup();
    await show();
    await user.click(screen.getByRole("tab", { name: /Praca/ }));
    expect(services()).toEqual(["GitHub", "Google", "Google"]);
    await user.click(reportButton("Słabe"));
    expect(services()).toEqual(["Spotify"]);
    expect(reportButton("Słabe")).toHaveAttribute("aria-pressed", "true");
    // The selected entry stays in the details although the filter hid it
    expect(details().getByText("login-gh")).toBeInTheDocument();
    await user.click(reportButton("Słabe"));
    expect(services()).toHaveLength(4);
    expect(reportButton("Słabe")).toHaveAttribute("aria-pressed", "false");
  });

  it("a password filter before the analysis ends: \"Sprawdzamy hasła\", not \"Brak haseł\"", async () => {
    vault.decrypt.mockReturnValue(new Promise(() => {}));
    render(<PasswordsView data={data()} />);
    await click(reportButton("Powtórzone"));
    expect(screen.getByText("Sprawdzamy hasła")).toBeInTheDocument();
    expect(screen.queryByText("Brak haseł")).not.toBeInTheDocument();
  });

  it("failed analysis: a message without the error's content, and \"Spróbuj ponownie\" computes the report", async () => {
    vault.decrypt.mockRejectedValue(new Error("spotify123"));
    render(<PasswordsView data={data()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się sprawdzić haseł.");
    expect(reportButton("Słabe")).toHaveTextContent("—");
    expect(content()).not.toContain("spotify123");
    await click(reportButton("Słabe"));
    expect(screen.queryByText("Brak haseł")).not.toBeInTheDocument();

    vault.decrypt.mockImplementation(async (v) => v.ct.replace("szyfr:", ""));
    await click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    await waitFor(() => expect(services()).toEqual(["Spotify"]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("an analysis cut off by a lock leaves no results after unlocking again", async () => {
    const { refresh } = await show();
    lock(refresh);
    vault.decrypt.mockReturnValue(new Promise(() => {}));
    vault.status = "unlocked";
    refresh();
    expect(reportButton("Słabe")).toHaveTextContent("—");
  });

  it.each(["javascript:alert(1)", "https://github.com@evil.com"])("the address %s is plain text", async (url) => {
    await show(data({ entries: [entry("x", "Podejrzany", "Dobre#Haslo123", { url })] }));
    expect(details().getByText(url)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: url })).not.toBeInTheDocument();
  });
});

describe("reveal and copy", () => {
  it("the eye shows the password and records it in the history; changing the entry and a new version hide it", async () => {
    const { refresh } = await show();
    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    expect(content()).toContain("Gh_42!xTr8w-Lp");
    expect(readAccessLog("u1", "gh").map((event) => event.kind)).toEqual(["revealed"]);
    // The history is under a button beside the name
    expect(details().getByRole("button", { name: /^Historia/ })).toHaveTextContent("2");
    await click(details().getByRole("button", { name: /^Historia/ }));
    expect(screen.getByText("Odszyfrowano tutaj")).toBeInTheDocument();
    await act(async () => void fireEvent.keyDown(document.activeElement!, { key: "Escape" }));
    await click(row("login-g1"));
    await click(row("login-gh"));
    expect(content()).not.toContain("Gh_42!xTr8w-Lp");

    await click(details().getByRole("button", { name: "Pokaż notatkę" }));
    expect(content()).toContain("tajna notatka");
    refresh(data({ entries: ENTRIES.map((e) => (e.id === "gh" ? { ...e, version: "v-2" } : e)) }));
    expect(content()).not.toContain("tajna notatka");
  });

  it("switching the entry during decryption shows and copies only the password of the selected one", async () => {
    await show();
    const wasShown = slowDecrypt();
    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    const copied = slowDecrypt();
    await click(details().getByRole("button", { name: "Kopiuj hasło" }));

    await click(row("login-g2"));
    await wasShown("Gh_42!xTr8w-Lp");
    await copied("Gh_42!xTr8w-Lp");
    expect(content()).not.toContain("Gh_42!xTr8w-Lp");
    expect(clipboard).not.toHaveBeenCalled();

    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    await click(details().getByRole("button", { name: "Kopiuj hasło" }));
    expect(content()).toContain("Drugie#Konto22");
    expect(clipboard).toHaveBeenCalledExactlyOnceWith("Drugie#Konto22");
    expect(toast).toHaveBeenCalledExactlyOnceWith("Skopiowano hasło do Google · schowek wyczyścimy za 30 s", expect.anything());
    expect(readAccessLog("u1", "gh")).toEqual([]);
    expect(readAccessLog("u1", "g2").map((event) => event.kind)).toEqual(["copied", "revealed"]);
  });

  it("copying from a row takes that row's password and does not change the selection", async () => {
    await show();
    await click(within(row("login-g1")).getByRole("button", { name: "Kopiuj hasło: Google" }));
    expect(clipboard).toHaveBeenCalledExactlyOnceWith("Pierwsze#Konto1");
    expect(details().getByText("login-gh")).toBeInTheDocument();
  });

  it("the login is copied without the master password question", async () => {
    await show();
    await click(details().getByRole("button", { name: "Kopiuj login" }));
    expect(clipboard).toHaveBeenCalledExactlyOnceWith("login-gh");
    expect(vault.confirmReveal).not.toHaveBeenCalled();
  });

  it("\"Anuluj\" in the master password question: nothing is visible and nothing reaches the clipboard", async () => {
    await show();
    vault.confirmReveal.mockResolvedValue(false);
    vault.decrypt.mockClear();
    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    await click(details().getByRole("button", { name: "Pokaż notatkę" }));
    await click(details().getByRole("button", { name: "Kopiuj hasło" }));
    expect(vault.confirmReveal).toHaveBeenCalledTimes(3);
    expect(vault.decrypt).not.toHaveBeenCalled();
    expect(clipboard).not.toHaveBeenCalled();
    expect(readAccessLog("u1", "gh")).toEqual([]);
  });

  it("a lock during decryption: nothing in the DOM and nothing in the clipboard", async () => {
    const { refresh } = await show();
    const wasShown = slowDecrypt();
    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    const copied = slowDecrypt();
    await click(details().getByRole("button", { name: "Kopiuj hasło" }));
    lock(refresh);
    await wasShown("Gh_42!xTr8w-Lp");
    await copied("Gh_42!xTr8w-Lp");
    expect(document.body.innerHTML).not.toContain("Gh_42!xTr8w-Lp");
    expect(content()).not.toContain("Gh_42!xTr8w-Lp");
    expect(clipboard).not.toHaveBeenCalled();
    expect(readAccessLog("u1", "gh")).toEqual([]);
  });

  it("an unreadable or empty password cannot be shown or copied", async () => {
    vault.decrypt.mockImplementation(async (v) => (v.ct === "szyfr:zepsute" ? null : v.ct.replace("szyfr:", "")));
    await show(data({ entries: [entry("a", "Aaa", "zepsute"), entry("b", "Bbb", "", { password: null })] }));
    for (const login of ["login-a", "login-b"]) {
      await click(row(login));
      for (const b of ["Pokaż hasło", "Kopiuj hasło"]) expect(details().getByRole("button", { name: b })).toBeDisabled();
      expect(within(row(login)).getByRole("button", { name: /^Kopiuj hasło/ })).toBeDisabled();
    }
  });
});

// Next (cacheComponents) hides a left route in <Activity>: the state and the DOM stay
describe("leaving the screen and coming back", () => {
  async function showInActivity() {
    const tree = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <PasswordsView data={DATA} />
      </Activity>
    );
    const DATA = data();
    const { rerender } = render(tree("visible"));
    await waitFor(() => expect(reportButton("Słabe")).not.toHaveTextContent("—"));
    return (mode: "visible" | "hidden") => act(async () => rerender(tree(mode)));
  }

  it("a revealed password and note disappear from the DOM, after coming back there is a mask, and reveal and copy work", async () => {
    const toggle = await showInActivity();
    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    await click(details().getByRole("button", { name: "Pokaż notatkę" }));
    expect(content()).toContain("Gh_42!xTr8w-Lp");
    await toggle("hidden");
    expect(document.body.innerHTML).toContain("login-gh");
    expect(content()).not.toContain("Gh_42!xTr8w-Lp");
    expect(content()).not.toContain("tajna notatka");
    await toggle("visible");
    expect(content()).not.toContain("Gh_42!xTr8w-Lp");

    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    await click(details().getByRole("button", { name: "Kopiuj hasło" }));
    expect(content()).toContain("Gh_42!xTr8w-Lp");
    expect(clipboard).toHaveBeenLastCalledWith("Gh_42!xTr8w-Lp");
  });

  it("decryption finished after coming back reveals and copies nothing", async () => {
    const toggle = await showInActivity();
    const wasShown = slowDecrypt();
    await click(details().getByRole("button", { name: "Pokaż hasło" }));
    const copied = slowDecrypt();
    await click(details().getByRole("button", { name: "Kopiuj hasło" }));
    await toggle("hidden");
    await toggle("visible");
    await wasShown("Gh_42!xTr8w-Lp");
    await copied("Gh_42!xTr8w-Lp");
    expect(content()).not.toContain("Gh_42!xTr8w-Lp");
    expect(clipboard).not.toHaveBeenCalled();
  });

  it("an analysis cut off by leaving ends after coming back", async () => {
    vault.decrypt.mockReturnValue(new Promise(() => {}));
    const DATA = data();
    const { rerender } = render(<Activity mode="visible"><PasswordsView data={DATA} /></Activity>);
    rerender(<Activity mode="hidden"><PasswordsView data={DATA} /></Activity>);
    vault.decrypt.mockImplementation(async (v) => v.ct.replace("szyfr:", ""));
    rerender(<Activity mode="visible"><PasswordsView data={DATA} /></Activity>);
    await waitFor(() => expect(reportButton("Słabe")).toHaveTextContent("Spotify"));
  });
});

describe("closed vault", () => {
  it.each(["locked", "none", "loading", "unsupported"])("%s: no service, login or address in the DOM", async (status) => {
    const { refresh } = await show();
    expect(document.body.innerHTML).toContain("github.com");
    vault.status = status;
    refresh();
    expect(document.body.innerHTML).not.toMatch(/github|google|spotify|login-/i);
    expect(screen.queryByRole("button", { name: "Dodaj hasło" })).not.toBeInTheDocument();
  });

  it("locked: only the number of entries", async () => {
    vault.status = "locked";
    render(<PasswordsView data={data()} />);
    expect(screen.queryByText("GitHub")).toBeNull();
    expect(screen.getByRole("dialog", { name: "Sejf jest zablokowany" })).toHaveTextContent("4 wpisy");
  });

  it("no vault: creation without \"Anuluj\"", () => {
    vault.status = "none";
    render(<PasswordsView data={data()} />);
    expect(screen.getByRole("dialog", { name: "Ustaw hasło główne sejfu" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anuluj" })).not.toBeInTheDocument();
  });

  it("loading is only the skeleton, and a failed one gives an error and \"Spróbuj ponownie\"", async () => {
    vault.status = "loading";
    const { rerender } = render(<PasswordsView data={data()} />);
    expect(screen.getByRole("status")).toHaveTextContent("Wczytywanie sejfu…");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    vault.loadFailed = true;
    rerender(<PasswordsView data={data()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać sejfu.");
    await click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
    expect(vault.retry).toHaveBeenCalledOnce();
  });

  it("a browser without encryption: only the message", () => {
    vault.status = "unsupported";
    render(<PasswordsView data={data()} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Sejf wymaga nowoczesnej przeglądarki i połączenia HTTPS.");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("\"Zablokuj teraz\" says \"Sejf zablokowany\", without a word about idleness", async () => {
    const { refresh } = await show();
    await click(screen.getByRole("button", { name: "Zablokuj teraz" }));
    expect(vault.lock).toHaveBeenCalledOnce();
    lock(refresh);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf zablokowany");
  });

  it("an automatic lock on the screen gives the time from the settings", async () => {
    const { refresh } = await show();
    vault.idleLock.current = true;
    lock(refresh);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf zablokowany po 5 min bezczynności");
  });

  it("an automatic lock with the password dialog open: one message, about the dialog coming back", async () => {
    const { refresh } = await show();
    await click(screen.getByRole("button", { name: "Dodaj hasło" }));
    await screen.findByRole("heading", { name: "Do czego to hasło?" });
    Object.assign(vault.draft, { current: secret("szkic") });
    vault.idleLock.current = true;
    lock(refresh);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf się zablokował. Okno wróci po odblokowaniu.");
  });

  it("an automatic lock on another screen: no message after coming back", async () => {
    const DATA = data();
    const tree = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <PasswordsView data={DATA} />
      </Activity>
    );
    const { rerender } = render(tree("visible"));
    await act(async () => rerender(tree("hidden")));
    vault.idleLock.current = true;
    vault.status = "locked";
    await act(async () => rerender(tree("visible")));
    expect(screen.getByRole("dialog", { name: "Sejf jest zablokowany" })).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("after unlocking the same selection and filter return", async () => {
    const { refresh } = await show();
    await click(row("login-sp"));
    await click(reportButton("Słabe"));
    vault.status = "locked";
    refresh();
    vault.status = "unlocked";
    refresh();
    await waitFor(() => expect(services()).toEqual(["Spotify"]));
    expect(details().getByText("login-sp")).toBeInTheDocument();
  });
});

describe("removing", () => {
  async function remove() {
    const user = userEvent.setup();
    await user.click(details().getByRole("button", { name: "Akcje" }));
    await user.click(await screen.findByRole("menuitem", { name: "Usuń" }));
  }

  it("two \"Google\" entries: removes the selected one, and \"Cofnij\" restores the same one", async () => {
    await show();
    await click(row("login-g2"));
    await remove();
    expect(actions.deleteRow).toHaveBeenCalledExactlyOnceWith("g2", "v-g2");
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Usunięto „Google” z sejfu", expect.anything()));
    expect(screen.getByText("Wybierz hasło z listy")).toBeInTheDocument();
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(actions.restoreRow).toHaveBeenCalledExactlyOnceWith("g2", "v-po-usunieciu");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("a failed \"Cofnij\" shows an error", async () => {
    actions.restoreRow.mockResolvedValue({ ok: false, message: "Ten wpis zmienił się w innej karcie." });
    await show();
    await remove();
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Ten wpis zmienił się w innej karcie.");
  });

  it("a removal finished after a lock does not give the service name", async () => {
    let end!: (result: { ok: true; updatedAt: string }) => void;
    actions.deleteRow.mockReturnValue(new Promise((r) => (end = r)));
    const { refresh } = await show();
    await remove();
    lock(refresh);
    await act(async () => end({ ok: true, updatedAt: "v-po-usunieciu" }));
    expect(toast.mock.calls.map((c) => c[0])).toEqual(["Usunięto wpis z sejfu"]);
  });

  it("a failed removal: the entry returns and stays selected, without a success message", async () => {
    actions.deleteRow.mockResolvedValue({ ok: false, message: "Ten wpis zmienił się w innej karcie." });
    await show();
    await remove();
    await waitFor(() => expect(toast.error).toHaveBeenCalledExactlyOnceWith("Ten wpis zmienił się w innej karcie."));
    expect(toast).not.toHaveBeenCalled();
    await waitFor(() => expect(details().getByText("login-gh")).toBeInTheDocument());
    expect(services()).toHaveLength(4);
  });
});
