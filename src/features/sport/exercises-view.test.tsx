import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  saveExercise: vi.fn(),
  setExerciseHidden: vi.fn(),
  deleteExercise: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: m.refresh }) }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("./exercise-actions", () => ({ saveExercise: m.saveExercise, setExerciseHidden: m.setExerciseHidden, deleteExercise: m.deleteExercise }));

import { ExercisesView } from "./exercises-view";
import type { ExercisesData } from "./load-sport";
import type { ExerciseRow } from "./model";
import { sportData, BENCH_PRESS } from "./sport-test-data";

const ownExercise = (id: string, name: string, o: Partial<ExerciseRow> = {}): ExerciseRow => ({ ...sportData().exercises[0], id, name, muscle_group: "Nogi", equipment: null, kind: "dur", ...o });

function data(changes: Partial<ExercisesData> = {}): ExercisesData {
  const s = sportData();
  return { today: s.today, profile: s.profile, templates: s.templates, setsHistory: s.setsHistory, draftSets: [], exercises: [...s.exercises, ownExercise("m1", "Rozciąganie bioder")], ...changes };
}
const row = (name: string) => screen.getByRole("row", { name });
const openOptions = async (name: string) => userEvent.click(screen.getByRole("button", { name: `Opcje: ${name}` }));
const undo = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());

beforeEach(() => {
  vi.clearAllMocks();
  m.saveExercise.mockResolvedValue({ ok: true, id: "n1" });
  m.setExerciseHidden.mockResolvedValue({ ok: true, id: BENCH_PRESS });
  m.deleteExercise.mockResolvedValue({ ok: true });
});

describe("ExercisesView", () => {
  it("last workout, record and templates; an exercise without history has no history link", () => {
    render(<ExercisesView data={data()} />);
    expect(row("Wyciskanie na ławce")).toHaveTextContent("12.1172,5 kg × 5Push");
    expect(within(row("Wyciskanie na ławce")).getByRole("link", { name: "Wyciskanie na ławce" })).toHaveAttribute("href", `/sport/cwiczenia/${BENCH_PRESS}`);
    expect(within(row("Deska")).queryByRole("link")).toBeNull();
  });

  it("a used exercise can only be hidden, and \"Cofnij\" brings it back", async () => {
    render(<ExercisesView data={data()} />);
    await openOptions("Wyciskanie na ławce");
    expect(screen.queryByRole("menuitem", { name: "Usuń" })).toBeNull();
    await userEvent.click(screen.getByRole("menuitem", { name: /^Ukryj z wyboru/ }));
    expect(m.setExerciseHidden).toHaveBeenCalledWith({ id: BENCH_PRESS }, true);
    await undo();
    expect(m.setExerciseHidden).toHaveBeenLastCalledWith({ id: BENCH_PRESS }, false);
  });

  it("hidden ones are in their own tab with \"Przywróć\"; a double click saves once", async () => {
    m.setExerciseHidden.mockReturnValue(new Promise(() => {}));
    render(<ExercisesView data={data({ exercises: [ownExercise("m1", "Rozciąganie bioder", { hidden: true })] })} />);
    expect(screen.queryByRole("row", { name: "Rozciąganie bioder" })).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: /^Ukryte/ }));
    await userEvent.dblClick(screen.getByRole("button", { name: "Przywróć: Rozciąganie bioder" }));
    expect(m.setExerciseHidden.mock.calls).toEqual([[{ id: "m1" }, false]]);
  });

  it("an unused custom one disappears at once and comes back after \"Cofnij\", without a server deletion", async () => {
    render(<ExercisesView data={data()} />);
    await openOptions("Rozciąganie bioder");
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń" }));
    expect(screen.queryByRole("row", { name: "Rozciąganie bioder" })).toBeNull();
    await undo();
    expect(row("Rozciąganie bioder")).toBeInTheDocument();
    expect(m.deleteExercise).not.toHaveBeenCalled();
  });

  it("new exercise from the searched name: validation, save and switch to \"Moje\"", async () => {
    render(<ExercisesView data={data()} />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj ćwiczenia" }), "Wioślarz");
    await userEvent.click(screen.getByRole("button", { name: /^Utwórz „Wioślarz”/ }));
    const dialog = within(screen.getByRole("dialog", { name: "Jakie to ćwiczenie?" }));
    const name = dialog.getByRole("textbox", { name: "Nazwa" });
    expect(name).toHaveValue("Wioślarz");
    await userEvent.clear(name);
    await userEvent.type(name, "deska");
    await userEvent.click(dialog.getByRole("button", { name: "Dalej" }));
    expect(dialog.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Takie ćwiczenie już jest.", "Wybierz partię mięśni."]);
    expect(m.saveExercise).not.toHaveBeenCalled();
    await userEvent.clear(name);
    await userEvent.type(name, "Wioślarz");
    await userEvent.click(dialog.getByRole("radio", { name: "Plecy" }));
    await userEvent.type(name, "{Enter}");
    expect(m.saveExercise).not.toHaveBeenCalled();
    // The second step keeps the first one as a crumb that leads back
    await userEvent.click(screen.getByRole("button", { name: "Zmień: Wioślarz · Plecy" }));
    await userEvent.click(screen.getByRole("button", { name: "Dalej" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj ćwiczenie" }));
    expect(screen.getByRole("tab", { name: /^Moje/ })).toHaveAttribute("aria-selected", "true");
    await undo();
    expect(m.deleteExercise).toHaveBeenCalledWith("n1");
  });

  it("a name taken on the server leads back to the first step", async () => {
    m.saveExercise.mockResolvedValue({ ok: false, field: "name", message: "Takie ćwiczenie już jest." });
    render(<ExercisesView data={data()} />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj ćwiczenia" }), "Wioślarz");
    await userEvent.click(screen.getByRole("button", { name: /^Utwórz „Wioślarz”/ }));
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("radio", { name: "Plecy" }));
    await userEvent.click(screen.getByRole("button", { name: "Dalej" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj ćwiczenie" }));
    expect(await screen.findByRole("textbox", { name: "Nazwa" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("Takie ćwiczenie już jest.");
  });

  it("\"Cofnij\" after an edit saves the state from before the change", async () => {
    m.saveExercise.mockResolvedValue({ ok: true, id: "m1" });
    render(<ExercisesView data={data()} />);
    await userEvent.click(screen.getByRole("button", { name: "Edytuj: Rozciąganie bioder" }));
    const dialog = within(screen.getByRole("dialog", { name: "Edytuj ćwiczenie" }));
    await userEvent.click(dialog.getByRole("radio", { name: "Guma" }));
    const rest = dialog.getByRole("textbox", { name: "Przerwa po serii" });
    await userEvent.clear(rest);
    await userEvent.type(rest, "2{Enter}");
    expect(dialog.getByRole("alert")).toHaveTextContent("Przerwę wpisz jako m:ss, np. 1:30.");
    await userEvent.type(rest, ":00{Enter}");
    expect(m.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ id: "m1", equipment: "Guma", restS: 120 }));
    await undo();
    expect(m.saveExercise).toHaveBeenLastCalledWith({ id: "m1", name: "Rozciąganie bioder", group: "Nogi", equipment: "", kind: "dur", restS: null, note: "" });
  });

  it("an exercise from an unfinished log is used: no \"Usuń\" and no change of measurement; \"Utwórz nowe\" starts without a note", async () => {
    render(<ExercisesView data={data({ exercises: [ownExercise("m1", "Rozciąganie bioder", { note: "mata" })], draftSets: [{ exercise_id: "m1", done: true }] })} />);
    await openOptions("Rozciąganie bioder");
    expect(screen.queryByRole("menuitem", { name: "Usuń" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Edytuj: Rozciąganie bioder" }));
    await userEvent.click(screen.getByRole("button", { name: "Utwórz nowe" }));
    const dialog = within(screen.getByRole("dialog", { name: "Jakie to ćwiczenie?" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Nazwa" }), "Mostek{Enter}");
    await userEvent.click(screen.getByRole("button", { name: "Dodaj ćwiczenie" }));
    expect(m.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Mostek", group: "Nogi", note: "" }));
  });

  it("undoing a change of measurement sends the former set targets back to the server", async () => {
    const targets = [{ id: "p1", repsText: "8–12" }];
    m.saveExercise.mockResolvedValue({ ok: true, id: "m1", targets });
    render(<ExercisesView data={data()} />);
    await userEvent.click(screen.getByRole("button", { name: "Edytuj: Rozciąganie bioder" }));
    await userEvent.click(screen.getByRole("radio", { name: /^Masa ciała np\. pompki/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await undo();
    expect(m.saveExercise).toHaveBeenLastCalledWith(expect.objectContaining({ id: "m1", kind: "dur", targets }));
  });
});
