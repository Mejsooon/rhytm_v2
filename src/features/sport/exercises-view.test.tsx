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

const moje = (id: string, name: string, o: Partial<ExerciseRow> = {}): ExerciseRow => ({ ...sportData().exercises[0], id, name, muscle_group: "Nogi", equipment: null, kind: "dur", ...o });

function dane(zmiany: Partial<ExercisesData> = {}): ExercisesData {
  const s = sportData();
  return { today: s.today, profile: s.profile, templates: s.templates, setsHistory: s.setsHistory, draftSets: [], exercises: [...s.exercises, moje("m1", "Rozciąganie bioder")], ...zmiany };
}
const wiersz = (nazwa: string) => screen.getByRole("row", { name: nazwa });
const opcje = async (nazwa: string) => userEvent.click(screen.getByRole("button", { name: `Opcje: ${nazwa}` }));
const cofnij = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());

beforeEach(() => {
  vi.clearAllMocks();
  m.saveExercise.mockResolvedValue({ ok: true, id: "n1" });
  m.setExerciseHidden.mockResolvedValue({ ok: true, id: BENCH_PRESS });
  m.deleteExercise.mockResolvedValue({ ok: true });
});

describe("ExercisesView", () => {
  it("ostatni trening, rekord i szablony; ćwiczenie bez historii nie ma linku do historii", () => {
    render(<ExercisesView data={dane()} />);
    expect(wiersz("Wyciskanie na ławce")).toHaveTextContent("12.1172,5 kg × 5Push");
    expect(within(wiersz("Wyciskanie na ławce")).getByRole("link", { name: "Wyciskanie na ławce" })).toHaveAttribute("href", `/sport/cwiczenia/${BENCH_PRESS}`);
    expect(within(wiersz("Deska")).queryByRole("link")).toBeNull();
  });

  it("użyte ćwiczenie można tylko ukryć, a Cofnij je przywraca", async () => {
    render(<ExercisesView data={dane()} />);
    await opcje("Wyciskanie na ławce");
    expect(screen.queryByRole("menuitem", { name: "Usuń" })).toBeNull();
    await userEvent.click(screen.getByRole("menuitem", { name: /^Ukryj z wyboru/ }));
    expect(m.setExerciseHidden).toHaveBeenCalledWith({ id: BENCH_PRESS }, true);
    await cofnij();
    expect(m.setExerciseHidden).toHaveBeenLastCalledWith({ id: BENCH_PRESS }, false);
  });

  it("ukryte są w swojej zakładce z „Przywróć”; podwójny klik zapisuje raz", async () => {
    m.setExerciseHidden.mockReturnValue(new Promise(() => {}));
    render(<ExercisesView data={dane({ exercises: [moje("m1", "Rozciąganie bioder", { hidden: true })] })} />);
    expect(screen.queryByRole("row", { name: "Rozciąganie bioder" })).toBeNull();
    await userEvent.click(screen.getByRole("tab", { name: /^Ukryte/ }));
    await userEvent.dblClick(screen.getByRole("button", { name: "Przywróć: Rozciąganie bioder" }));
    expect(m.setExerciseHidden.mock.calls).toEqual([[{ id: "m1" }, false]]);
  });

  it("nieużyte własne znika od razu i wraca po Cofnij, bez usuwania na serwerze", async () => {
    render(<ExercisesView data={dane()} />);
    await opcje("Rozciąganie bioder");
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń" }));
    expect(screen.queryByRole("row", { name: "Rozciąganie bioder" })).toBeNull();
    await cofnij();
    expect(wiersz("Rozciąganie bioder")).toBeInTheDocument();
    expect(m.deleteExercise).not.toHaveBeenCalled();
  });

  it("nowe ćwiczenie z szukanej nazwy: walidacja, zapis i przejście na „Moje”", async () => {
    render(<ExercisesView data={dane()} />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj ćwiczenia" }), "Wioślarz");
    await userEvent.click(screen.getByRole("button", { name: /^Utwórz „Wioślarz”/ }));
    const okno = within(screen.getByRole("dialog", { name: "Nowe ćwiczenie" }));
    const nazwa = okno.getByRole("textbox", { name: "Nazwa" });
    expect(nazwa).toHaveValue("Wioślarz");
    await userEvent.clear(nazwa);
    await userEvent.type(nazwa, "deska");
    await userEvent.click(okno.getByRole("button", { name: "Dodaj ćwiczenie" }));
    expect(okno.getAllByRole("alert").map((a) => a.textContent)).toEqual(["Takie ćwiczenie już jest.", "Wybierz partię mięśni."]);
    expect(m.saveExercise).not.toHaveBeenCalled();
    await userEvent.clear(nazwa);
    await userEvent.type(nazwa, "Wioślarz");
    await userEvent.click(okno.getByRole("radio", { name: "Plecy" }));
    await userEvent.click(okno.getByRole("button", { name: "Dodaj ćwiczenie" }));
    expect(screen.getByRole("tab", { name: /^Moje/ })).toHaveAttribute("aria-selected", "true");
    await cofnij();
    expect(m.deleteExercise).toHaveBeenCalledWith("n1");
  });

  it("Cofnij po edycji zapisuje stan sprzed zmiany", async () => {
    m.saveExercise.mockResolvedValue({ ok: true, id: "m1" });
    render(<ExercisesView data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Edytuj: Rozciąganie bioder" }));
    const okno = within(screen.getByRole("dialog", { name: "Edytuj ćwiczenie" }));
    await userEvent.click(okno.getByRole("radio", { name: "Guma" }));
    const przerwa = okno.getByRole("textbox", { name: "Przerwa po serii" });
    await userEvent.clear(przerwa);
    await userEvent.type(przerwa, "2{Enter}");
    expect(okno.getByRole("alert")).toHaveTextContent("Przerwę wpisz jako m:ss, np. 1:30.");
    await userEvent.type(przerwa, ":00{Enter}");
    expect(m.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ id: "m1", equipment: "Guma", restS: 120 }));
    await cofnij();
    expect(m.saveExercise).toHaveBeenLastCalledWith({ id: "m1", name: "Rozciąganie bioder", group: "Nogi", equipment: "", kind: "dur", restS: null, note: "" });
  });

  it("ćwiczenie z niedokończonego wpisu jest użyte: bez „Usuń” i bez zmiany pomiaru; „Utwórz nowe” zaczyna bez notatki", async () => {
    render(<ExercisesView data={dane({ exercises: [moje("m1", "Rozciąganie bioder", { note: "mata" })], draftSets: [{ exercise_id: "m1", done: true }] })} />);
    await opcje("Rozciąganie bioder");
    expect(screen.queryByRole("menuitem", { name: "Usuń" })).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(screen.getByRole("button", { name: "Edytuj: Rozciąganie bioder" }));
    await userEvent.click(screen.getByRole("button", { name: "Utwórz nowe" }));
    const okno = within(screen.getByRole("dialog", { name: "Nowe ćwiczenie" }));
    await userEvent.type(okno.getByRole("textbox", { name: "Nazwa" }), "Mostek{Enter}");
    expect(m.saveExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Mostek", group: "Nogi", note: "" }));
  });

  it("Cofnij zmiany pomiaru oddaje serwerowi dawne cele serii", async () => {
    const targets = [{ id: "p1", repsText: "8–12" }];
    m.saveExercise.mockResolvedValue({ ok: true, id: "m1", targets });
    render(<ExercisesView data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Edytuj: Rozciąganie bioder" }));
    await userEvent.click(screen.getByRole("radio", { name: /^Masa ciała np\. pompki/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    await cofnij();
    expect(m.saveExercise).toHaveBeenLastCalledWith(expect.objectContaining({ id: "m1", kind: "dur", targets }));
  });
});
