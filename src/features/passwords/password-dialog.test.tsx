// The password dialog on the real vault and real encryption; only the server actions are stubbed
import { Activity } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions, vaultActions, categories } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn(), getToasts: () => [] }),
  actions: { addRow: vi.fn(), updateRow: vi.fn(), deleteRow: vi.fn(), restoreRow: vi.fn() },
  vaultActions: { getVault: vi.fn(), createVault: vi.fn(), resetVault: vi.fn(), rewrapVault: vi.fn(), saveVaultSettings: vi.fn(), countSecrets: vi.fn() },
  categories: { saveCategory: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router, usePathname: () => "/hasla" }));
vi.mock("sonner", () => ({ toast }));
vi.mock("@/features/pages/actions", () => actions);
vi.mock("@/features/vault/actions", () => vaultActions);
vi.mock("@/features/vault/get-vault", () => vaultActions);
vi.mock("./category-actions", () => categories);
// Without 600,000 iterations on every unlock
vi.mock("@/features/vault/crypto", async (original) => ({ ...(await original<typeof import("@/features/vault/crypto")>()), unwrapDataKey: vi.fn() }));

import { createVaultMaterial, encryptSecret, isSecretValue, unwrapDataKey, type VaultMaterial } from "@/features/vault/crypto";
import { DEFAULT_VAULT_SETTINGS } from "@/features/vault/settings";
import { useVault, VaultProvider, type VaultState } from "@/features/vault/vault-provider";
import { readAccessLog } from "./access-log";
import { LoadFailed } from "./load-failed";
import type { Entry, PasswordsData } from "./model";
import { PasswordsView } from "./passwords-view";

const OLD_PASSWORD = "Stare#Haslo42";
const NEW_PASSWORD = " zażółć 🐢 ";
const ENTRY_CHANGED = "Ten wpis zmienił się w innej karcie. Sprawdź go i spróbuj ponownie.";
const DRAFT_LOST = "Sejf założono od nowa w innej karcie. Niezapisanego hasła nie da się odzyskać.";
const FIELDS = { service: "f-s", login: "f-l", password: "f-p", url: "f-u", category: "f-k", note: "f-n", changed: "f-z", tfa: "f-2" };

let material: VaultMaterial;
let key: CryptoKey;
let entry: Entry;
let moodle: Entry;
let vault: VaultState;
function VaultHandle() {
  const v = useVault();
  // eslint-disable-next-line react-hooks/globals -- a handle for the tests
  vault = v;
  return null;
}

beforeAll(async () => {
  ({ material, key } = await createVaultMaterial("Haslo-glowne-123"));
  const shared = { url: "github.com", categoryId: "praca", note: null, changed: "2026-10-02", tfa: true };
  entry = { ...shared, id: "gh", version: "v-gh", service: "GitHub", login: "mejson", password: await encryptSecret(key, OLD_PASSWORD, 1), note: await encryptSecret(key, "tajna notatka", 1) };
  moodle = { ...shared, id: "mo", version: "v-mo", service: "Moodle", login: "s1", password: await encryptSecret(key, "Kanapa2024!", 1) };
}, 30_000);

beforeEach(() => {
  vi.resetAllMocks();
  localStorage.clear();
  vi.mocked(unwrapDataKey).mockImplementation(async () => key);
  vaultActions.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: DEFAULT_VAULT_SETTINGS, vault: { ...material, generation: 1, created_at: "2026-11-01T10:00:00Z", updated_at: "w1" } });
  actions.addRow.mockResolvedValue({ ok: true, row: { id: "nowy", updatedAt: "v-nowy" } });
  actions.updateRow.mockResolvedValue({ ok: true, updatedAt: "v-2" });
  actions.deleteRow.mockResolvedValue({ ok: true, updatedAt: "v-3" });
});

const data = (entries: Entry[] = [entry, moodle]): PasswordsData => ({
  blockId: "blok",
  fields: FIELDS,
  categories: [{ id: "praca", name: "Praca" }, { id: "dom", name: "Prywatne" }],
  defaultCategoryId: "dom",
  entries,
  lastAddedCategoryId: null,
  today: "2026-11-17",
  timezone: "Europe/Warsaw",
});
async function show(d = data()) {
  const tree = (mode: "visible" | "hidden", x: PasswordsData) => (
    <VaultProvider>
      <VaultHandle />
      <Activity mode={mode}>
        <PasswordsView data={x} />
      </Activity>
    </VaultProvider>
  );
  const result = render(tree("visible", d));
  await waitFor(() => expect(vault.status).toBe("locked"));
  await unlock();
  return { toggle: (mode: "visible" | "hidden") => act(async () => result.rerender(tree(mode, d))), refresh: (x: PasswordsData) => act(async () => result.rerender(tree("visible", x))) };
}
const unlock = () => act(async () => void (await vault.unlock("Haslo-glowne-123")));
const lock = () => act(async () => vault.lock());
// A new entry is added in three steps; each field is on one of them (an edit has all of them at once)
const STEP: Record<string, number> = { "Serwis": 1, "Adres": 1, "Login": 1, "Hasło": 2, "Nowa kategoria": 3, "Notatka · szyfrowana, opcjonalnie": 3, "Dodaj do sejfu": 3, "+ Nowa": 3 };
const stepNow = () => Number(screen.queryByText(/krok \d z 3/)?.textContent?.match(/krok (\d)/)?.[1] ?? 0);
async function toStep(n = 0) {
  for (let s = stepNow(); n && s && s !== n; ) {
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: s < n ? "Dalej" : "← Wstecz" })));
    if (stepNow() === s) throw new Error(`The dialog stayed on step ${s}`);
    s = stepNow();
  }
}
const click = async (name: string | RegExp) => {
  if (typeof name === "string") await toStep(STEP[name]);
  await act(async () => void fireEvent.click(screen.getByRole("button", { name })));
};
const dialog = () => screen.findByRole("dialog");
const field = (name: string) => screen.getByLabelText<HTMLInputElement>(name, { selector: "input, textarea" });
const stepField = async (name: string) => {
  await toStep(STEP[name]);
  return field(name);
};
// Encryption waits in a queue behind PBKDF2 from other test files; this one lines up after the draft, so once it is
// done the draft is there
const afterDraft = () => act(async () => void (await vault.encrypt("")));
async function fill(name: string, value: string) {
  await toStep(STEP[name]);
  await act(async () => void fireEvent.change(field(name), { target: { value } }));
  await afterDraft();
}
async function openAdd() {
  await click("Dodaj hasło");
  await dialog();
  await afterDraft();
}
async function openEdit(item = "Edytuj") {
  // A dialog closed a moment ago gives the focus back in setTimeout(0), which would close a menu that has just opened
  await act(() => new Promise((r) => setTimeout(r)));
  fireEvent.keyDown(screen.getByRole("button", { name: "Akcje" }), { key: "Enter" });
  await act(async () => void fireEvent.click(await screen.findByRole("menuitem", { name: item })));
  await screen.findByRole("heading", { name: "Edytuj hasło" });
}
async function fillAll() {
  await fill("Serwis", " Notion ");
  await fill("Login", " mejson@example.com ");
}
const decrypted = (v: unknown) => (isSecretValue(v) ? vault.decrypt(v) : v);
// No argument of an action has plain text
const expectNoPlainText = (...texts: string[]) => texts.forEach((t) => expect(JSON.stringify([actions.addRow.mock.calls, actions.updateRow.mock.calls])).not.toContain(t.trim()));

describe("new entry", () => {
  it("requires a service, login and password", async () => {
    await show();
    await openAdd();
    // "Dalej" checks only the step on the screen
    await act(async () => void fireEvent.click(screen.getByRole("button", { name: "Dalej" })));
    for (const t of ["Podaj nazwę serwisu.", "Podaj login."]) expect(screen.getByText(t)).toBeInTheDocument();
    expect(stepNow()).toBe(1);
    await fillAll();
    // Enter in a field goes to the next step
    await act(async () => void fireEvent.keyDown(field("Login"), { key: "Enter" }));
    expect(stepNow()).toBe(2);
    await fill("Hasło", "");
    await act(async () => void fireEvent.keyDown(field("Hasło"), { key: "Enter" }));
    expect(screen.getByText("Wpisz hasło albo je wygeneruj.")).toBeInTheDocument();
    expect(stepNow()).toBe(2);
    expect(actions.addRow).not.toHaveBeenCalled();
  });

  it("double \"Dodaj do sejfu\": one entry, the password to the letter, all fields; \"Cofnij\" removes it with the saved version", async () => {
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await toStep(3);
    const add = screen.getByRole("button", { name: "Dodaj do sejfu" });
    await act(async () => {
      fireEvent.click(add);
      fireEvent.click(add);
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(actions.addRow).toHaveBeenCalledOnce();
    const [block, values, options] = actions.addRow.mock.lastCall!;
    expect([block, options]).toEqual(["blok", { strict: true }]);
    expect(await decrypted(values["f-p"])).toBe(NEW_PASSWORD);
    expect(values).toEqual({ "f-s": "Notion", "f-l": "mejson@example.com", "f-u": "", "f-k": "dom", "f-2": false, "f-n": null, "f-p": expect.anything(), "f-z": expect.stringMatching(/^\d{4}-\d\d-\d\d$/) });
    expectNoPlainText(NEW_PASSWORD);
    expect(vault.draft.current).toBeNull();

    expect(toast.mock.lastCall![0]).toBe("Dodano „Notion” do sejfu");
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(actions.deleteRow).toHaveBeenCalledExactlyOnceWith("nowy", "v-nowy");
  });

  it("what is typed during a save does not enter the dialog, and an error keeps the content and allows a retry", async () => {
    let end!: (result: unknown) => void;
    actions.addRow.mockReturnValueOnce(new Promise((r) => (end = r)));
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await click("Dodaj do sejfu");
    await waitFor(() => expect(actions.addRow).toHaveBeenCalled());
    await act(async () => void fireEvent.change(field("Notatka · szyfrowana, opcjonalnie"), { target: { value: "inne" } }));
    expect(field("Notatka · szyfrowana, opcjonalnie")).toHaveValue("");
    // The steps cannot be changed during a save
    expect(screen.getByRole("button", { name: "← Wstecz" })).toBeDisabled();
    await act(async () => end({ ok: false, message: ENTRY_CHANGED }));
    // A new entry has no version, so this is about a category removed in another tab
    expect(screen.getByRole("alert").textContent).toBe("Wybrana kategoria już nie istnieje. Wybierz inną.");
    expect(router.refresh).toHaveBeenCalledOnce();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    await click("Dodaj do sejfu");
    await waitFor(() => expect(actions.addRow).toHaveBeenCalledTimes(2));
  });

  it("the same password in another service: a warning, gone after a change", async () => {
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", "Kanapa2024!");
    expect(await screen.findByText("To samo hasło masz już w: Moodle.")).toBeInTheDocument();
    await fill("Hasło", "Kanapa2024!!");
    expect(screen.queryByText(/To samo hasło/)).not.toBeInTheDocument();
  });

  it("generator: the slider and the sets draw a new, visible password", async () => {
    await show();
    await openAdd();
    await fillAll();
    const first = (await stepField("Hasło")).value;
    expect(first).toHaveLength(18);
    await act(async () => void fireEvent.change(screen.getByRole("slider", { name: "Długość hasła" }), { target: { value: "24" } }));
    expect(field("Hasło").value).toHaveLength(24);
    expect(screen.getByRole("button", { name: "Ukryj hasło" })).toBeInTheDocument();
    for (const item of ["Wielkie litery", "Cyfry", "Symbole"]) await click(item);
    expect(field("Hasło").value).toMatch(/^[a-z]{24}$/);
  });

  it("a new category goes into the entry; Enter in its name does not save the password, and Esc closes only the form", async () => {
    categories.saveCategory.mockResolvedValue({ ok: true, id: "bank" });
    await show();
    await openAdd();
    await fillAll();
    await click("+ Nowa");
    fireEvent.keyDown(field("Nowa kategoria"), { key: "Escape" });
    expect(screen.queryByLabelText("Nowa kategoria")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    // Leaving the step closes the form, so Esc on another step closes the dialog at once
    await click("+ Nowa");
    await toStep(2);
    await toStep(3);
    expect(screen.queryByLabelText("Nowa kategoria")).not.toBeInTheDocument();
    await click("+ Nowa");
    await fill("Nowa kategoria", "praca");
    // A name that was not added stops the save of the entry
    await click("Dodaj do sejfu");
    await act(async () => void fireEvent.keyDown(field("Nowa kategoria"), { key: "Enter" }));
    expect(screen.getByText("Taka kategoria już jest.")).toBeInTheDocument();
    await fill("Nowa kategoria", "Bankowość");
    await act(async () => void fireEvent.keyDown(field("Nowa kategoria"), { key: "Enter" }));
    expect(categories.saveCategory).toHaveBeenCalledExactlyOnceWith({ id: null, name: "Bankowość" });
    expect(actions.addRow).not.toHaveBeenCalled();
    expect(screen.getByRole("radio", { name: "Bankowość" })).toBeChecked();
    await click("Dodaj do sejfu");
    await waitFor(() => expect(actions.addRow.mock.lastCall?.[1]).toMatchObject({ "f-k": "bank" }));
  });
});

describe("plain text in the field and in the DOM", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("before \"Pokaż\" and after a lock of revealed fields the DOM has no password or note, also after unlocking", async () => {
    await show();
    await screen.findByText(/^siła: \S+ · 13 zn\.$/);
    const plain = new RegExp(`${OLD_PASSWORD}|Kanapa2024!|tajna notatka`);
    expect(document.body.innerHTML).not.toMatch(plain);
    // A revealed password has every character in its own <span>, so innerHTML alone would not find it
    expect(document.body.textContent).not.toMatch(plain);
    await click("Pokaż hasło");
    await click("Pokaż notatkę");
    await waitFor(() => expect(document.body).toHaveTextContent(OLD_PASSWORD));
    await waitFor(() => expect(document.body).toHaveTextContent("tajna notatka"));
    await lock();
    expect(document.body.textContent).not.toMatch(plain);
    await unlock();
    await screen.findByText(/^siła: \S+ · 13 zn\.$/);
    expect(screen.getByRole("button", { name: "Pokaż hasło" })).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(plain);
  });

  it("password managers do not take over the dialog's fields, and a masked password cannot be copied or cut", async () => {
    vi.stubGlobal("CSS", { supports: () => true });
    await show();
    await openEdit();
    for (const p of [field("Login"), field("Hasło"), field("Notatka · szyfrowana, opcjonalnie")]) {
      expect(p).toHaveAttribute("autocomplete", "off");
      expect(p).toHaveAttribute("data-1p-ignore");
      expect(p).toHaveAttribute("data-lpignore", "true");
      expect(p).toHaveAttribute("data-bwignore");
      expect(p).not.toHaveAttribute("name");
    }
    // Only this class gives the mask, so it is checked despite the "no CSS classes" rule
    expect(await stepField("Hasło")).toHaveAttribute("type", "text");
    expect(field("Hasło").className).toContain("text-security:disc");
    expect(fireEvent.copy(field("Hasło"))).toBe(false);
    expect(fireEvent.cut(field("Hasło"))).toBe(false);
    await act(async () => void fireEvent.click(within(await dialog()).getByRole("button", { name: "Pokaż hasło" })));
    expect(field("Hasło").className).not.toContain("text-security");
    expect(fireEvent.copy(field("Hasło"))).toBe(true);
    expect(fireEvent.cut(field("Hasło"))).toBe(true);
  });

  it("a browser without CSS masking: a plain password field without autofill", async () => {
    vi.stubGlobal("CSS", { supports: () => false });
    await show();
    await openEdit();
    expect(await stepField("Hasło")).toHaveAttribute("type", "password");
    expect(await stepField("Hasło")).toHaveAttribute("autocomplete", "new-password");
  });

  it("encryption error: nothing goes out, the message does not reveal the content, and the password stays in the dialog", async () => {
    await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    const spy = vi.spyOn(crypto.subtle, "encrypt").mockRejectedValue(new Error(NEW_PASSWORD));
    await click("Zapisz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać");
    expect(document.body.textContent).not.toContain(NEW_PASSWORD.trim());
    expect(actions.updateRow).not.toHaveBeenCalled();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    spy.mockRestore();
  });
});

describe("closing", () => {
  it("an untouched new entry goes away without a question, a changed password asks, \"Wróć\" keeps the content", async () => {
    await show();
    await openAdd();
    await click("Anuluj");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(vault.draft.current).toBeNull();

    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    fireEvent.keyDown(field("Hasło"), { key: "Escape" });
    expect(await screen.findByRole("alertdialog", { name: "Odrzucić nowe hasło?" })).toBeInTheDocument();
    await click("Wróć");
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    await click("Zamknij");
    await click("Odrzuć");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(vault.draft.current).toBeNull();
  });

  it("a generated password asks when it was shown or the entry has content", async () => {
    await show();
    await openAdd();
    await fillAll();
    await toStep(2);
    await click("Pokaż hasło");
    await click("Anuluj");
    await click("Odrzuć");
    await openAdd();
    await fill("Serwis", "Notion");
    await click("Anuluj");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });

  it("edit: a change of the category alone does not ask, a new password from the menu does", async () => {
    await show();
    await openEdit();
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Prywatne" })));
    await click("Anuluj");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await openEdit("Zmień na nowe hasło");
    expect(field("Hasło").value).toHaveLength(18);
    await click("Anuluj");
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
  });
});

describe("editing", () => {
  it("a click on \"Zapisz\" and Enter at once save once", async () => {
    await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Zapisz" }));
      fireEvent.keyDown(field("Login"), { key: "Enter" });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(actions.updateRow).toHaveBeenCalledOnce();
  });

  it("sends only changed fields with the version, and \"Cofnij\" the old ciphertexts with the saved version", async () => {
    await show();
    await openEdit();
    expect(await stepField("Hasło")).toHaveValue(OLD_PASSWORD);
    await fill("Hasło", NEW_PASSWORD);
    await fill("Notatka · szyfrowana, opcjonalnie", "");
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow).toHaveBeenCalledOnce());
    const [id, values, options] = actions.updateRow.mock.lastCall!;
    expect([id, options]).toEqual(["gh", { expected: "v-gh", strict: true }]);
    expect(Object.keys(values).sort()).toEqual(["f-n", "f-p", "f-z"]);
    expect(values["f-n"]).toBeNull();
    expect(await decrypted(values["f-p"])).toBe(NEW_PASSWORD);
    expectNoPlainText(NEW_PASSWORD, OLD_PASSWORD, "tajna notatka");
    expect(readAccessLog("u1", "gh").map((item) => item.kind)).toEqual(["changed"]);

    expect(toast.mock.lastCall![0]).toBe("Zapisano „GitHub”");
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(actions.updateRow).toHaveBeenLastCalledWith("gh", { "f-p": entry.password, "f-n": entry.note, "f-z": "2026-10-02" }, { expected: "v-2", strict: true });
  });

  it("a change of the service alone leaves the password, date and history alone; without changes sends nothing", async () => {
    await show();
    await openEdit();
    await fill("Serwis", " GitHub ");
    await click("Zapisz");
    expect(actions.updateRow).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await openEdit();
    await fill("Serwis", "GitLab");
    await click("Zapisz");
    expect(actions.updateRow).toHaveBeenCalledExactlyOnceWith("gh", { "f-s": "GitLab" }, { expected: "v-gh", strict: true });
    expect(readAccessLog("u1", "gh")).toEqual([]);
  });

  it("does not save a cleared password, and an entry after a reset changes its category without a password", async () => {
    const { refresh } = await show();
    await openEdit();
    await fill("Hasło", "");
    await click("Zapisz");
    expect(screen.getByText("Wpisz hasło albo je wygeneruj.")).toBeInTheDocument();
    expect(actions.updateRow).not.toHaveBeenCalled();
    await click("Anuluj");

    await refresh(data([{ ...entry, password: null, note: null }]));
    await openEdit();
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Prywatne" })));
    await click("Zapisz");
    expect(actions.updateRow).toHaveBeenCalledExactlyOnceWith("gh", { "f-k": "dom" }, { expected: "v-gh", strict: true });
  });

  it("unreadable password and note: untouched until new ones are typed", async () => {
    const foreign = await encryptSecret((await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"])) as CryptoKey, "obce", 1);
    await show(data([{ ...entry, password: "broken", note: foreign }]));
    await openEdit();
    expect(screen.getAllByText("Nie da się odczytać. Wpisz nową wartość, żeby ją zastąpić.")).toHaveLength(2);
    expect(await stepField("Hasło")).toHaveValue("");
    await fill("Login", "inny");
    await click("Zapisz");
    expect(actions.updateRow).toHaveBeenLastCalledWith("gh", { "f-l": "inny" }, expect.anything());

    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await fill("Notatka · szyfrowana, opcjonalnie", "nowa");
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow).toHaveBeenCalledTimes(2));
    expect(Object.keys(actions.updateRow.mock.lastCall![1]).sort()).toEqual(["f-n", "f-p", "f-z"]);
    // The garbage under the password cannot be sent back; the unreadable ciphertext of the note can
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(actions.updateRow.mock.lastCall![1]).toEqual({ "f-n": foreign });
  });

  it("\"Edytuj\" right after a save and after \"Cofnij\", before the data refreshes: new values and the new version", async () => {
    await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await fill("Serwis", "GitLab");
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow).toHaveBeenCalledOnce());
    actions.updateRow.mockResolvedValue({ ok: true, updatedAt: "v-3" });
    await openEdit();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    expect(await stepField("Serwis")).toHaveValue("GitLab");
    await fill("Login", "inny");
    await click("Zapisz");
    expect(actions.updateRow).toHaveBeenLastCalledWith("gh", { "f-l": "inny" }, { expected: "v-2", strict: true });

    actions.updateRow.mockResolvedValue({ ok: true, updatedAt: "v-4" });
    await act(() => toast.mock.lastCall![1].action.onClick());
    await openEdit();
    expect(await stepField("Login")).toHaveValue("mejson");
    await fill("Adres", "x.pl");
    await click("Zapisz");
    expect(actions.updateRow).toHaveBeenLastCalledWith("gh", { "f-u": "x.pl" }, { expected: "v-4", strict: true });
  });

  it("a version from the server wins over the one remembered after a save", async () => {
    const { refresh } = await show();
    await openEdit();
    await fill("Login", "inny");
    await click("Zapisz");
    await refresh(data([{ ...entry, version: "v-obca", login: "z innej karty" }]));
    await openEdit();
    expect(await stepField("Login")).toHaveValue("z innej karty");
  });

  it("a conflict with the note alone tells to copy the note, and with the category nothing", async () => {
    actions.updateRow.mockResolvedValue({ ok: false, message: ENTRY_CHANGED, code: "conflict" });
    await show();
    await openEdit();
    await act(async () => void fireEvent.click(screen.getByRole("radio", { name: "Prywatne" })));
    await click("Zapisz");
    expect(screen.getByRole("alert").textContent).toBe("Ten wpis zmienił się albo zniknął w innej karcie. Zamknij okno i otwórz wpis jeszcze raz.");
    await fill("Notatka · szyfrowana, opcjonalnie", "nowa");
    await click("Zapisz");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe("Ten wpis zmienił się albo zniknął w innej karcie. Skopiuj notatkę, zamknij okno i otwórz wpis jeszcze raz."));
  });

  it("a version conflict keeps the dialog and content, and the next save goes with the old version", async () => {
    actions.updateRow.mockResolvedValue({ ok: false, message: ENTRY_CHANGED, code: "conflict" });
    const { refresh } = await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await click("Zapisz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ten wpis zmienił się albo zniknął w innej karcie. Skopiuj nowe hasło, zamknij okno i otwórz wpis jeszcze raz.");
    await refresh(data([{ ...entry, version: "v-obca", service: "Obcy" }]));
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    expect(await stepField("Serwis")).toHaveValue("GitHub");
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow).toHaveBeenCalledTimes(2));
    expect(actions.updateRow.mock.lastCall![2]).toEqual({ expected: "v-gh", strict: true });
    expect(toast).not.toHaveBeenCalled();
  });

  it("vault reset in another tab: the content stays, the lock comes only after closing", async () => {
    actions.updateRow.mockResolvedValue({ ok: false, message: "Sejf zmienił się w innej karcie. Odblokuj go ponownie.", code: "stale_generation" });
    await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await click("Zapisz");
    expect(await screen.findByRole("alert")).toHaveTextContent("Sejf zmienił się w innej karcie.");
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    expect(vault.status).toBe("unlocked");
    await click("Anuluj");
    await click("Odrzuć");
    expect(vault.status).toBe("locked");
    expect(vault.draft.current).toBeNull();
    expect(toast).not.toHaveBeenCalled();
  });

  it("a lock during decryption on opening: the dialog does not appear, also after unlocking again", async () => {
    await show();
    const realDecrypt = crypto.subtle.decrypt.bind(crypto.subtle);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const spy = vi.spyOn(crypto.subtle, "decrypt").mockImplementation(async (...a) => {
      await gate;
      return realDecrypt(...a);
    });
    fireEvent.keyDown(screen.getByRole("button", { name: "Akcje" }), { key: "Enter" });
    await act(async () => void fireEvent.click(await screen.findByRole("menuitem", { name: "Edytuj" })));
    await lock();
    await unlock();
    await act(async () => release());
    spy.mockRestore();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(OLD_PASSWORD);
  });
});

describe("draft", () => {
  it("a lock: the password is not in the DOM or in the draft, after unlocking the dialog returns with the content and the same version", async () => {
    await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await fill("Notatka · szyfrowana, opcjonalnie", "świeża notatka");
    await lock();
    expect(document.body.innerHTML).not.toMatch(/zażółć|świeża/);
    expect(screen.queryByRole("heading", { name: "Edytuj hasło" })).not.toBeInTheDocument();
    expect(isSecretValue(vault.draft.current)).toBe(true);
    expect(JSON.stringify(vault.draft.current)).not.toMatch(/zażółć|świeża|GitHub/);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toMatch(/zażółć|świeża/);
    expect(toast).toHaveBeenCalledExactlyOnceWith("Sejf się zablokował. Okno wróci po odblokowaniu.");

    await unlock();
    await dialog();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    expect(await stepField("Notatka · szyfrowana, opcjonalnie")).toHaveValue("świeża notatka");
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow).toHaveBeenCalled());
    expect(actions.updateRow.mock.lastCall![2]).toEqual({ expected: "v-gh", strict: true });
    expect(vault.draft.current).toBeNull();
  });

  it("a lock right after opening: a generated, untouched password returns too", async () => {
    await show();
    await openAdd();
    await fillAll();
    const generated = (await stepField("Hasło")).value;
    await lock();
    expect(document.body.innerHTML).not.toContain(generated);
    await unlock();
    await dialog();
    expect(await stepField("Hasło")).toHaveValue(generated);
  });

  it("entry changed elsewhere before unlocking: the save goes with the old version; removed: the content returns as a new entry", async () => {
    const { refresh } = await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await lock();
    await refresh(data([{ ...entry, version: "v-obca" }]));
    await unlock();
    await dialog();
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow.mock.lastCall?.[2]).toEqual({ expected: "v-gh", strict: true }));

    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await lock();
    await refresh(data([moodle]));
    await unlock();
    expect(await screen.findByText("Tego wpisu nie ma już w sejfie. Zapis doda nowy.")).toBeInTheDocument();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    await click("Dodaj do sejfu");
    await waitFor(() => expect(actions.addRow).toHaveBeenCalledOnce());
  });

  it("vault created anew in another tab during the lock: a message that the password cannot be recovered, once", async () => {
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await lock();
    const { material: newMaterial, key } = await createVaultMaterial("Nowe-glowne-456");
    vaultActions.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: DEFAULT_VAULT_SETTINGS, vault: { ...newMaterial, generation: 2, created_at: "", updated_at: "w2" } });
    vi.mocked(unwrapDataKey).mockImplementation(async (_, m) => (m.wrapped_key === newMaterial.wrapped_key ? key : null));
    expect(toast.error).not.toHaveBeenCalled();
    await unlock();
    expect(vault.status).toBe("unlocked");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(DRAFT_LOST);
    await lock();
    await unlock();
    expect(toast.error).toHaveBeenCalledOnce();
  });

  it("vault removed in another tab during the lock: the same message", async () => {
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await lock();
    vaultActions.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: DEFAULT_VAULT_SETTINGS, vault: null });
    vi.mocked(unwrapDataKey).mockResolvedValue(null);
    await unlock();
    expect(vault.status).toBe("none");
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(DRAFT_LOST);
  });

  it("unreadable draft: a message and at once the dialog that was asked for", async () => {
    const foreignKey = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"]);
    await show();
    vault.draft.current = await encryptSecret(foreignKey, "{}", 1);
    await openEdit();
    expect(await stepField("Hasło")).toHaveValue(OLD_PASSWORD);
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(DRAFT_LOST);
  });

  it("a lock during encryption on save: nothing goes out, the draft stays", async () => {
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    const realEncrypt = crypto.subtle.encrypt.bind(crypto.subtle);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const spy = vi.spyOn(crypto.subtle, "encrypt").mockImplementationOnce(async (...a) => {
      await gate;
      return realEncrypt(...a);
    });
    await click("Dodaj do sejfu");
    expect(spy).toHaveBeenCalledOnce();
    await lock();
    await act(async () => release());
    await unlock();
    await dialog();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    expect(actions.addRow).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it.each([
    ["conflict", "Nie zapisano wpisu, bo zmienił się w innej karcie. Okno wróci po odblokowaniu sejfu na ekranie Hasła."],
    ["stale_generation", "Nie zapisano wpisu, bo sejf zmienił się w innej karcie."],
  ])("%s after the dialog is gone does not tell to copy from it, and the dialog returns", async (code, message) => {
    let end!: (result: unknown) => void;
    actions.updateRow.mockReturnValueOnce(new Promise((r) => (end = r)));
    await show();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow).toHaveBeenCalled());
    await lock();
    await act(async () => end({ ok: false, message: ENTRY_CHANGED, code }));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith(message);
    await unlock();
    await dialog();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
  });

  it("leaving the screen: the password is not in the DOM; coming back asks for the master password, \"Anuluj\" keeps the draft, and \"Dodaj hasło\" does not replace it", async () => {
    vaultActions.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: { ...DEFAULT_VAULT_SETTINGS, askOnReveal: true }, vault: { ...material, generation: 1, created_at: "", updated_at: "w1" } });
    const { toggle } = await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await toggle("hidden");
    expect(document.body.innerHTML).not.toContain("zażółć");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await toggle("visible");
    const question = within(await screen.findByRole("dialog", { name: "Potwierdź hasłem głównym" }));
    await act(async () => void fireEvent.click(question.getByRole("button", { name: "Anuluj" })));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(vault.draft.current).not.toBeNull();

    await click("Dodaj hasło");
    await fill("Hasło główne", "Haslo-glowne-123");
    await click("Potwierdź");
    await screen.findByRole("heading", { name: "Do czego to hasło?" });
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
  });

  it("leaving the screen closes the master password question with the typed password and reveals nothing", async () => {
    vaultActions.getVault.mockResolvedValue({ ok: true, userId: "u1", settings: { ...DEFAULT_VAULT_SETTINGS, askOnReveal: true }, vault: { ...material, generation: 1, created_at: "", updated_at: "w1" } });
    const { toggle } = await show();
    await click("Pokaż hasło");
    await fill("Hasło główne", "Haslo-glowne-123");
    await toggle("hidden");
    expect(screen.queryByLabelText("Hasło główne")).not.toBeInTheDocument();
    await toggle("visible");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(document.body.textContent).not.toContain(OLD_PASSWORD);
  });

  it("a failed data refresh takes the screen away, and after a retry the dialog returns from the draft", async () => {
    const tree = (works: boolean) => (
      <VaultProvider>
        <VaultHandle />
        {works ? <PasswordsView data={data()} /> : <LoadFailed />}
      </VaultProvider>
    );
    const { rerender } = render(tree(true));
    await waitFor(() => expect(vault.status).toBe("locked"));
    await unlock();
    await openEdit();
    await fill("Hasło", NEW_PASSWORD);
    await act(async () => rerender(tree(false)));
    expect(document.body.innerHTML).not.toContain("zażółć");
    await click("Spróbuj ponownie");
    expect(router.refresh).toHaveBeenCalledOnce();
    await act(async () => rerender(tree(true)));
    await dialog();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    await click("Zapisz");
    await waitFor(() => expect(actions.updateRow.mock.lastCall?.[2]).toEqual({ expected: "v-gh", strict: true }));
  });

  it("coming back to the screen without \"Pytaj o hasło\" opens the dialog at once", async () => {
    const { toggle } = await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await toggle("hidden");
    await toggle("visible");
    await dialog();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
  });

  it("a lock during a save: after success the dialog does not return and the message does not give the name", async () => {
    let end!: (result: unknown) => void;
    actions.addRow.mockReturnValueOnce(new Promise((r) => (end = r)));
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await click("Dodaj do sejfu");
    await waitFor(() => expect(actions.addRow).toHaveBeenCalled());
    await lock();
    // Unlocked before the answer: the dialog waits for the result, so the entry cannot be added a second time
    await unlock();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await lock();
    await act(async () => end({ ok: true, row: { id: "nowy", updatedAt: "v-nowy" } }));
    expect(toast.mock.lastCall![0]).toBe("Dodano wpis do sejfu");
    expect(vault.draft.current).toBeNull();
    await unlock();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("a lock during a save that failed: the message and the draft stay", async () => {
    let end!: (result: unknown) => void;
    actions.addRow.mockReturnValueOnce(new Promise((r) => (end = r)));
    await show();
    await openAdd();
    await fillAll();
    await fill("Hasło", NEW_PASSWORD);
    await click("Dodaj do sejfu");
    await waitFor(() => expect(actions.addRow).toHaveBeenCalled());
    await lock();
    await act(async () => end({ ok: false, message: "Nie udało się zapisać." }));
    expect(toast.error).toHaveBeenCalledExactlyOnceWith("Nie udało się zapisać. Okno wróci po odblokowaniu sejfu na ekranie Hasła.");
    await unlock();
    await dialog();
    expect(await stepField("Hasło")).toHaveValue(NEW_PASSWORD);
    expect(await stepField("Serwis")).toHaveValue(" Notion ");
  });
});
