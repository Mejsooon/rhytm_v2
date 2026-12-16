import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createBlock, changeOccurrence, createCategory, toast, loadBlockInsight } = vi.hoisted(() => ({
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
  createCategory: vi.fn(),
  toast: vi.fn(),
  loadBlockInsight: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(toast, { error: vi.fn() }) }));
vi.mock("./actions", () => ({ createBlock, changeOccurrence }));
vi.mock("@/features/categories/actions", () => ({ createCategory }));
vi.mock("./insight-actions", () => ({ loadBlockInsight }));

const { setBlockTasks, undoBlockTasks, loadBlockTaskOptions } = vi.hoisted(() => ({ setBlockTasks: vi.fn(), undoBlockTasks: vi.fn(), loadBlockTaskOptions: vi.fn() }));
vi.mock("@/features/projects/block-tasks", () => ({ setBlockTasks, undoBlockTasks, loadBlockTaskOptions }));

import { BlockDialog, type BlockDialogInitial } from "./block-dialog";
import type { CategoryRow } from "./load-calendar";

function kategoria(
  id: string,
  name: string,
  color: string,
  isSystem = false,
): CategoryRow {
  return {
    id,
    name,
    color,
    hidden: false,
    is_system: isSystem,
    position: 1,
    user_id: "u1",
    created_at: null,
  };
}
const KATEGORIE = [
  kategoria("c1", "Studia", "#0070f3"),
  kategoria("c2", "Projekty", "#15803d"),
  kategoria("c3", "Sport", "#c2410c", true),
];

const NOWY: BlockDialogInitial = {
  title: "",
  categoryId: null,
  date: "2026-11-17",
  startMin: 600,
  durationMin: 60,
  recurrence: null,
  note: "",
  remind: true,
};

const CYKLICZNY: BlockDialogInitial = {
  ...NOWY,
  title: "rhytm — kod",
  categoryId: "c2",
  durationMin: 150,
  recurrence: { freq: "weekly", until: "2027-01-31" },
  blockId: "b1",
  occurrenceDate: "2026-11-17",
};

function wyrenderuj(
  mode: "create" | "edit" = "create",
  initial: BlockDialogInitial = NOWY,
) {
  const onSaved = vi.fn();
  const onCancel = vi.fn();
  render(
    <BlockDialog
      mode={mode}
      initial={initial}
      categories={KATEGORIE}
      projects={[]}
      clock="24"
      weekStart="mon"
      today="2026-11-17"
      onSaved={onSaved}
      onCancel={onCancel}
    />,
  );
  return { onSaved, onCancel };
}

async function powtarzaj(nazwa: RegExp) {
  await userEvent.click(screen.getByRole("combobox", { name: /^Powtarzanie: / }));
  await userEvent.click(await screen.findByRole("option", { name: nazwa }));
}
const wiecejOpcji = () => userEvent.click(screen.getByRole("button", { name: /^Więcej opcji/ }));

// Wniosek z 4 tygodni: 10–13 kończysz w 90%, po 18:00 w 55%
const WNIOSEK = {
  n: 40,
  doneCount: 30,
  ready: true,
  best: { from: 10, to: 13, done: 18, n: 20, rate: 90 },
  evening: { done: 6, n: 11, rate: 55 },
  candidate: null,
};

beforeEach(() => {
  vi.clearAllMocks();
  loadBlockInsight.mockResolvedValue({ ok: false });
});

describe("zadania z projektu w oknie bloku", () => {
  const project = { id: "p1", title: "rhytm v3", status: "wip" as const, color: 0, origin: "calendar" as const };
  const UNDO = { inserted: ["n1"], moved: [], deleted: [] };
  const opcja = (id: string, title: string) => ({ id, title, milestone: "Makiety", sub: "", moves: false });
  beforeEach(() => {
    loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [opcja("z1", "Wykresy"), opcja("z2", "Projekty")], pinned: [], today: "2026-11-17", nowMin: 0 });
    setBlockTasks.mockResolvedValue({ ok: true, added: 1, moved: 0, undo: UNDO });
    undoBlockTasks.mockResolvedValue({ ok: true });
    changeOccurrence.mockResolvedValue({ ok: true });
    createBlock.mockResolvedValue({ ok: true, id: "nowy" });
  });
  async function zaznacz(nazwa: string) {
    await userEvent.click(await screen.findByRole("button", { name: /^Zadania z projektu: / }));
    await userEvent.click(await screen.findByRole("checkbox", { name: nazwa }));
    await userEvent.keyboard("{Escape}");
  }

  it("nowy blok cykliczny: zadania trafiają do pierwszego terminu, a Cofnij najpierw je oddaje", async () => {
    // Wtorek, seria w środy: pierwszy termin to 18.11
    wyrenderuj("create", { ...NOWY, title: "Kod", categoryId: "c2", project, recurrence: { freq: "custom", byWeekday: [3] } });
    await zaznacz("Wykresy");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() => expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "nowy", date: "2026-11-18", taskIds: ["z1"], mode: "set" }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringContaining("rhytm v3 · 1 zadanie"), expect.anything()));
    await act(async () => toast.mock.calls[0][1].action.onClick());
    expect(undoBlockTasks).toHaveBeenCalledWith(UNDO);
    expect(changeOccurrence).toHaveBeenCalledWith(expect.objectContaining({ blockId: "nowy", delete: true, discard: true }));
  });

  it("w serii sama zmiana zadań nie pyta o zakres i nie zmienia bloku", async () => {
    const { onSaved } = wyrenderuj("edit", { ...CYKLICZNY, project });
    await zaznacz("Projekty");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", taskIds: ["z2"], mode: "set" });
    expect(changeOccurrence).not.toHaveBeenCalled();
  });

  it("zmiana powtarzania przenosi przypięte zadania na termin z serwera, choć nikt ich nie ruszał", async () => {
    loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [opcja("z1", "Wykresy")], pinned: ["z1"], today: "2026-11-17", nowMin: 0 });
    changeOccurrence.mockResolvedValue({ ok: true, date: "2026-11-18" });
    wyrenderuj("edit", { ...CYKLICZNY, recurrence: null, project });
    await screen.findByRole("button", { name: "Zadania z projektu: Wykresy" });
    await powtarzaj(/^Co tydzień/);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-18", taskIds: ["z1"], mode: "set" }));
  });

  it("bez zmian w zadaniach zapis bloku ich nie rusza; zmiana kategorii odpina projekt i jego zadania", async () => {
    const JEDNORAZOWY = { ...CYKLICZNY, recurrence: null, project };
    const { onSaved } = wyrenderuj("edit", JEDNORAZOWY);
    await screen.findByRole("button", { name: /^Zadania z projektu: / });
    await userEvent.type(screen.getByRole("textbox", { name: "Tytuł" }), "!");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(setBlockTasks).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(setBlockTasks).toHaveBeenCalledWith({ blockId: "b1", date: "2026-11-17", taskIds: [], mode: "set" }));
  });

  it("miniony blok nie pokazuje pola", async () => {
    loadBlockTaskOptions.mockResolvedValue({ ok: true, options: [opcja("z1", "Wykresy")], pinned: [], today: "2026-11-17", nowMin: 900 });
    wyrenderuj("edit", { ...CYKLICZNY, project });
    await waitFor(() => expect(loadBlockTaskOptions).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole("button", { name: /^Zadania z projektu: / })).toBeNull();
  });
});

describe("BlockDialog", () => {
  it("pokazuje dzień, od i do z initial; kategorie bez systemowych", () => {
    wyrenderuj();
    expect(
      screen.getByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dzień" })).toHaveTextContent(
      /^wt\. 17 lis$/,
    );
    expect(screen.getByRole("button", { name: "Od" })).toHaveTextContent(
      "10:00",
    );
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "11:00",
    );
    // Kategorie: ToggleGroup chipów (radio) z kropką
    expect(
      within(screen.getByRole("radiogroup", { name: "Kategoria" })).getByRole("radio", { name: "Studia" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Sport" })).not.toBeInTheDocument();
  });

  it("pusty tytuł: „Dodaj blok” pokazuje błąd pola i nic nie zapisuje", async () => {
    wyrenderuj();
    expect(screen.queryByText("Podaj tytuł bloku.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(screen.getByText("Podaj tytuł bloku.")).toBeInTheDocument();
    expect(screen.getByLabelText("Tytuł")).toHaveAttribute("aria-invalid", "true");
    expect(createBlock).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Tytuł"), "Algebra");
    expect(screen.queryByText("Podaj tytuł bloku.")).not.toBeInTheDocument();
  });

  it("zmiana „od” przesuwa „do” z zachowaniem czasu trwania", async () => {
    wyrenderuj("create", { ...NOWY, durationMin: 90 });
    await userEvent.click(screen.getByRole("button", { name: "Od" }));
    await userEvent.click(screen.getByRole("button", { name: "12" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    expect(screen.getByRole("button", { name: "Od" })).toHaveTextContent(
      "12:00",
    );
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "13:30",
    );
  });

  it("„do” nie później niż „od” blokuje zapis i pokazuje komunikat", async () => {
    wyrenderuj("create", { ...NOWY, title: "X" });
    await userEvent.click(screen.getByRole("button", { name: "Do" }));
    await userEvent.click(screen.getByRole("button", { name: "09" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    expect(
      screen.getByText("Godzina „Do” musi być później niż „Od”."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeDisabled();
  });

  it("„W wybrane dni” bez dni blokuje zapis", async () => {
    wyrenderuj("create", { ...NOWY, title: "X" });
    await powtarzaj(/W wybrane dni/);
    // Dni tygodnia: ToggleGroup type="multiple" (przyciski z aria-pressed); domyślnie dzień daty (wt)
    expect(screen.getByRole("button", { name: "Wtorek" })).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Wtorek" }));
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Piątek" }));
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeEnabled();
  });

  it("podsumowanie „Co tydzień” z datą końca to zdanie z makiety", () => {
    wyrenderuj("create", {
      ...NOWY,
      recurrence: { freq: "weekly", until: "2027-01-31" },
    });
    expect(
      screen.getByText(
        "Co tydzień we wtorki, do 31.01.2027. Każde powtórzenie ma własną, pustą listę zadań.",
      ),
    ).toBeInTheDocument();
  });

  it("podsumowanie zmienia się na żywo z wyborem powtarzania", async () => {
    wyrenderuj();
    expect(screen.queryByText(/Każde powtórzenie/)).not.toBeInTheDocument();
    await powtarzaj(/W dni robocze/);
    expect(screen.getByText(/^Pon–pt, bez końca\./)).toBeInTheDocument();
  });

  it("zapis nowego bloku woła createBlock z danymi i onSaved", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    const { onSaved } = wyrenderuj();
    await userEvent.type(screen.getByLabelText("Tytuł"), "  Algebra ");
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await wiecejOpcji();
    await userEvent.type(screen.getByLabelText(/Notatka/), "Rozdział 3");
    await userEvent.click(
      screen.getByRole("switch", { name: "Przypomnienie" }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith({
      title: "Algebra",
      categoryId: "c1",
      date: "2026-11-17",
      startMin: 600,
      durationMin: 60,
      recurrence: null,
      note: "Rozdział 3",
      remind: false,
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith(
      "Dodano „Algebra” · wt. 17 lis 10:00",
      expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
    );
  });

  it("Enter w tytule zapisuje blok, a pusty tytuł tylko pokazuje błąd", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    const { onSaved } = wyrenderuj();
    await userEvent.type(screen.getByLabelText("Tytuł"), "{Enter}");
    expect(screen.getByText("Podaj tytuł bloku.")).toBeInTheDocument();
    expect(createBlock).not.toHaveBeenCalled();
    await userEvent.type(screen.getByLabelText("Tytuł"), "Algebra{Enter}");
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(createBlock).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ title: "Algebra", remind: true }));
  });

  it("zwinięcie „Więcej opcji” nie gubi notatki, a blok z notatką otwiera się rozwinięty", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj("edit", { ...NOWY, title: "X", note: "stara", blockId: "b1", occurrenceDate: "2026-11-17" });
    await userEvent.type(screen.getByLabelText(/Notatka/), "!");
    await wiecejOpcji();
    expect(screen.queryByLabelText(/Notatka/)).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(changeOccurrence).toHaveBeenCalledWith(expect.objectContaining({ patch: { note: "stara!" } }));
  });

  it("„Cofnij” w toaście po dodaniu usuwa nowy blok i woła onUndone", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    changeOccurrence.mockResolvedValue({ ok: true });
    const onUndone = vi.fn();
    render(
      <BlockDialog
        mode="create"
        initial={{ ...NOWY, title: "Algebra", recurrence: { freq: "weekdays" }, date: "2026-11-21" }}
        categories={KATEGORIE}
        projects={[]}
        clock="24"
        weekStart="mon"
        today="2026-11-17"
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        onUndone={onUndone}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [tekst, opcje] = toast.mock.calls[0];
    expect(tekst).toBe("Dodano „Algebra” · sob. 21 lis 10:00 · powtarza się");
    // To samo id co toast edycji: późniejsza edycja albo przeciągnięcie zabiera to „Cofnij”
    expect(opcje.id).toBe("edycja-bloku-b9");
    opcje.action.onClick();
    // Seria dni roboczych z soboty startuje w poniedziałek: usuwamy cały blok od tego dnia
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b9",
      date: "2026-11-23",
      scope: "all",
      delete: true, discard: true,
    });
    await waitFor(() => expect(onUndone).toHaveBeenCalled());
  });

  it("zapis w ukrytej kategorii pokazuje toast, bo blok zniknie z kalendarza", async () => {
    createBlock.mockResolvedValue({ ok: true, id: "b9" });
    const onSaved = vi.fn();
    render(
      <BlockDialog
        mode="create"
        initial={NOWY}
        categories={[{ ...KATEGORIE[0], hidden: true }, KATEGORIE[1]]}
        projects={[]}
        clock="24"
        weekStart="mon"
        today="2026-11-17"
        onSaved={onSaved}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Tytuł"), "Algebra");
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
    expect(toast).toHaveBeenCalledWith(
      "Blok zapisany w ukrytej kategorii „Studia”.",
      expect.objectContaining({ action: expect.objectContaining({ label: "Cofnij" }) }),
    );
  });

  it("błąd akcji pokazuje komunikat i nie zamyka okna", async () => {
    createBlock.mockResolvedValue({
      ok: false,
      message: "Nowe powtarzanie musi obejmować ten dzień.",
    });
    const { onSaved } = wyrenderuj("create", { ...NOWY, title: "X" });
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(
      await screen.findByText("Nowe powtarzanie musi obejmować ten dzień."),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("„+ Nowa” otwiera okno kategorii; po dodaniu wraca okno bloku z nową kategorią i tytułem", async () => {
    createCategory.mockResolvedValue({ ok: true, id: "c9" });
    wyrenderuj();
    await userEvent.type(screen.getByLabelText("Tytuł"), "Hiszpański");
    await userEvent.click(screen.getByRole("button", { name: "+ Nowa" }));
    expect(
      screen.getByRole("dialog", { name: "Nowa kategoria" }),
    ).toBeInTheDocument();
    await userEvent.type(screen.getByLabelText("Nazwa"), "Języki");
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj kategorię" }),
    );
    expect(
      await screen.findByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tytuł")).toHaveValue("Hiszpański");
    expect(screen.getByRole("radio", { name: "Języki" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("Anuluj w oknie kategorii wraca do okna bloku", async () => {
    wyrenderuj("create", { ...NOWY, title: "Zostaje" });
    await userEvent.click(screen.getByRole("button", { name: "+ Nowa" }));
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(
      await screen.findByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Tytuł")).toHaveValue("Zostaje");
  });

  it("edycja bloku cyklicznego: „Zapisz zmiany” otwiera zakres; „To i następne” woła changeOccurrence", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const { onSaved } = wyrenderuj("edit", CYKLICZNY);
    expect(
      screen.getByRole("dialog", { name: "Edytuj blok" }),
    ).toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Tytuł"));
    await userEvent.type(screen.getByLabelText("Tytuł"), "rhytm — UI");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(
      screen.getByRole("dialog", {
        name: "Zapisać zmianę w bloku cyklicznym?",
      }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByLabelText(/To i następne/));
    await userEvent.click(
      screen.getByRole("button", { name: "Zapisz" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      scope: "following",
      patch: { title: "rhytm — UI" },
    });
    await waitFor(() => expect(onSaved).toHaveBeenCalled());
  });

  it("Anuluj w oknie zakresu nic nie zapisuje i wraca do formularza", async () => {
    wyrenderuj("edit", CYKLICZNY);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    expect(changeOccurrence).not.toHaveBeenCalled();
    expect(
      await screen.findByRole("dialog", { name: "Edytuj blok" }),
    ).toBeInTheDocument();
  });

  it("zmiana kategorii, notatki lub przypomnienia wyłącza „Tylko to wystąpienie”", async () => {
    wyrenderuj("edit", CYKLICZNY);
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeDisabled();
    expect(
      screen.getByText(
        "Kategoria, notatka i przypomnienie zmieniają się dla całej serii.",
      ),
    ).toBeInTheDocument();
  });

  it("sama zmiana godzin zostawia „Tylko to wystąpienie” dostępne", async () => {
    wyrenderuj("edit", CYKLICZNY);
    await userEvent.click(screen.getByRole("button", { name: "Od" }));
    await userEvent.click(screen.getByRole("button", { name: "11" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeEnabled();
  });

  it("„Cofnij” po edycji bloku jednorazowego zapisuje z powrotem poprzednie wartości", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    const onUndone = vi.fn();
    render(
      <BlockDialog
        mode="edit"
        initial={{ ...NOWY, title: "Algebra", categoryId: "c1", note: "stara", blockId: "b2", occurrenceDate: "2026-11-17" }}
        categories={KATEGORIE}
        projects={[]}
        clock="24"
        weekStart="mon"
        today="2026-11-17"
        onSaved={vi.fn()}
        onCancel={vi.fn()}
        onUndone={onUndone}
      />,
    );
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await userEvent.click(screen.getByRole("radio", { name: "Projekty" }));
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: "Jutro" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [tekst, opcje] = toast.mock.calls[0];
    expect(tekst).toBe("Zapisano „Algebra!”");
    changeOccurrence.mockClear();
    opcje.action.onClick();
    // Blok jednorazowy po przesunięciu ma wystąpienie pod nową datą
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b2",
      date: "2026-11-18",
      scope: "all",
      patch: { title: "Algebra", categoryId: "c1", date: "2026-11-17" },
    });
    await waitFor(() => expect(onUndone).toHaveBeenCalled());
  });

  it("„Cofnij” po zmianie „Tylko to wystąpienie” przywraca wyjątek pod oryginalną datą", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj("edit", CYKLICZNY);
    await userEvent.click(screen.getByRole("button", { name: "Od" }));
    await userEvent.click(screen.getByRole("button", { name: "11" }));
    await userEvent.click(screen.getByRole("button", { name: ":00" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const [tekst, opcje] = toast.mock.calls[0];
    expect(tekst).toBe("Zapisano „rhytm — kod” · tylko wt. 17 lis");
    changeOccurrence.mockClear();
    opcje.action.onClick();
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b1",
      date: "2026-11-17",
      scope: "this",
      patch: { startMin: 600 },
    });
  });

  it("toast edycji ma jedno id na blok, więc nowa edycja zastępuje stare „Cofnij”", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj("edit", { ...NOWY, title: "Algebra", blockId: "b2", occurrenceDate: "2026-11-17" });
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toEqual(expect.objectContaining({ id: "edycja-bloku-b2" }));
  });

  it.each([
    ["To i następne", "following"],
    ["Wszystkie wystąpienia", "all"],
  ])("„%s”: toast bez „Cofnij” (podział serii albo usunięte zadania)", async (opcja) => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj("edit", CYKLICZNY);
    await userEvent.clear(screen.getByLabelText("Tytuł"));
    await userEvent.type(screen.getByLabelText("Tytuł"), "rhytm — UI");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByLabelText(new RegExp(opcja)));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(toast.mock.calls[0][1]).toEqual({ id: "edycja-bloku-b1", action: undefined });
  });

  it("edycja bloku jednorazowego zapisuje od razu, bez okna zakresu", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj("edit", {
      ...NOWY,
      title: "Algebra",
      blockId: "b2",
      occurrenceDate: "2026-11-17",
    });
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(changeOccurrence).toHaveBeenCalledWith({
      blockId: "b2",
      date: "2026-11-17",
      scope: "all",
      patch: { title: "Algebra!" },
    });
  });

  it("Dzień: dymek z kalendarzem i skrótami Dziś / Jutro; Od / Do co 15 minut z długością bloku", async () => {
    wyrenderuj("create", { ...NOWY, durationMin: 90 });
    expect(screen.getByText("1 h 30 min")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    expect(screen.getByRole("dialog", { name: "Wybierz dzień" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Jutro" }));
    expect(screen.getByRole("button", { name: "Dzień" })).toHaveTextContent("śr. 18 lis");
    await userEvent.click(screen.getByRole("button", { name: "Do" }));
    // Krok minut 15: :00 :15 :30 :45; stopka z długością bloku
    expect(screen.getByRole("button", { name: ":45" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: ":05" })).not.toBeInTheDocument();
    expect(screen.getByText("Długość: 1 h 30 min")).toBeInTheDocument();
  });

  it("Anuluj i ✕ wołają onCancel", async () => {
    const { onCancel } = wyrenderuj();
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("blok 23:00–24:00 pokazuje „Do” 24:00 i zapisuje 60 minut", async () => {
    createBlock.mockResolvedValue({ ok: true });
    wyrenderuj("create", {
      ...NOWY,
      title: "Noc",
      startMin: 23 * 60,
      durationMin: 60,
    });
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "24:00",
    );
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith(
      expect.objectContaining({ startMin: 1380, durationMin: 60 }),
    );
  });

  it("edycja bloku 23:00–24:00 pokazuje 24:00", () => {
    wyrenderuj("edit", {
      ...NOWY,
      title: "Noc",
      startMin: 1380,
      durationMin: 60,
      blockId: "b3",
      occurrenceDate: "2026-11-17",
    });
    expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent(
      "24:00",
    );
  });

  it("zmiana dnia + „Wszystkie wystąpienia” przekazuje nową datę w patchu", async () => {
    changeOccurrence.mockResolvedValue({ ok: true });
    wyrenderuj("edit", CYKLICZNY);
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await userEvent.click(screen.getByLabelText(/Wszystkie wystąpienia/));
    await userEvent.click(
      screen.getByRole("button", { name: "Zapisz" }),
    );
    expect(changeOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({
        scope: "all",
        date: "2026-11-17",
        patch: expect.objectContaining({ date: "2026-11-18" }),
      }),
    );
  });

  it("podwójne kliknięcie „Dodaj blok” woła createBlock raz", async () => {
    let koniec: (v: { ok: true }) => void = () => {};
    createBlock.mockReturnValue(new Promise((r) => (koniec = r)));
    wyrenderuj("create", { ...NOWY, title: "X" });
    const zapisz = screen.getByRole("button", { name: "Dodaj blok" });
    await userEvent.dblClick(zapisz);
    expect(createBlock).toHaveBeenCalledTimes(1);
    koniec({ ok: true });
  });

  it("zmiana dnia poza pierwszym wystąpieniem wyłącza „To i następne” z podpowiedzią", async () => {
    wyrenderuj("edit", CYKLICZNY);
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/To i następne/)).toBeDisabled();
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeEnabled();
    expect(
      screen.getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii.",
      ),
    ).toBeInTheDocument();
  });

  it("zmiana dnia na pierwszym wystąpieniu zostawia „To i następne” dostępne", async () => {
    wyrenderuj("edit", { ...CYKLICZNY, firstOccurrence: true });
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/To i następne/)).toBeEnabled();
  });
  it("zmiana dnia w serii codziennej wyłącza „To i następne” i „Wszystkie” z podpowiedzią", async () => {
    wyrenderuj("edit", {
      ...CYKLICZNY,
      recurrence: { freq: "daily" },
      firstOccurrence: true,
    });
    await userEvent.click(screen.getByRole("button", { name: "Dzień" }));
    await userEvent.click(screen.getByRole("button", { name: /18 listopada/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(screen.getByLabelText(/Tylko to wystąpienie/)).toBeEnabled();
    expect(screen.getByLabelText(/To i następne/)).toBeDisabled();
    expect(screen.getByLabelText(/Wszystkie wystąpienia/)).toBeDisabled();
    expect(
      screen.getByText(
        "Zmiana dnia działa dla tego wystąpienia albo dla całej serii tygodniowej.",
      ),
    ).toBeInTheDocument();
  });

  describe("ostrzeżenie o porze", () => {
    it("start ≥ 18:00 przy insight.ready i evening → ostrzeżenie z „Ustaw HH:MM–HH:MM”, klik ustawia godziny", async () => {
      loadBlockInsight.mockResolvedValue({ ok: true, insight: WNIOSEK });
      wyrenderuj("create", { ...NOWY, startMin: 19 * 60, durationMin: 90 });
      const hint = await screen.findByRole("status");
      expect(hint).toHaveTextContent("55%");
      expect(hint).toHaveTextContent("90%");
      await userEvent.click(within(hint).getByRole("button", { name: "Ustaw 10:00–11:30" }));
      expect(screen.getByRole("button", { name: "Od" })).toHaveTextContent("10:00");
      expect(screen.getByRole("button", { name: "Do" })).toHaveTextContent("11:30");
      // Po przestawieniu start leży w najlepszym oknie
      expect(screen.getByRole("status")).toHaveTextContent(/^Dobra pora/);
    });

    it("start w najlepszym oknie → „Dobra pora…”", async () => {
      loadBlockInsight.mockResolvedValue({ ok: true, insight: WNIOSEK });
      wyrenderuj("create", { ...NOWY, startMin: 11 * 60 });
      const hint = await screen.findByRole("status");
      expect(hint).toHaveTextContent(/^Dobra pora/);
      expect(within(hint).queryByRole("button")).not.toBeInTheDocument();
    });

    it("bez ready → nic", async () => {
      loadBlockInsight.mockResolvedValue({ ok: true, insight: { ...WNIOSEK, ready: false } });
      wyrenderuj("create", { ...NOWY, startMin: 19 * 60 });
      await waitFor(() => expect(loadBlockInsight).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });

    it("wieczór kończony równie dobrze jak najlepsze okno → bez ostrzeżenia", async () => {
      loadBlockInsight.mockResolvedValue({
        ok: true,
        insight: { ...WNIOSEK, evening: { done: 9, n: 10, rate: 90 } },
      });
      wyrenderuj("create", { ...NOWY, startMin: 19 * 60 });
      await waitFor(() => expect(loadBlockInsight).toHaveBeenCalled());
      await act(async () => {});
      expect(screen.queryByRole("status")).not.toBeInTheDocument();
    });
  });
});
