import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { refresh, push, renameExercise, setExerciseBodyweight, createGymSession, toastError } = vi.hoisted(() => ({
  refresh: vi.fn(),
  push: vi.fn(),
  renameExercise: vi.fn(),
  setExerciseBodyweight: vi.fn(),
  createGymSession: vi.fn(),
  toastError: vi.fn(),
}));
const router = { refresh, push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("../actions", () => ({ renameExercise, setExerciseBodyweight, createGymSession }));
vi.mock("sonner", () => ({ toast: { error: toastError } }));

import { ExerciseDetail } from "../exercise-detail";
import { seriaTreningu } from "../gym-test-data";
import type { ExerciseData, SessionSets } from "../load-sport";
import { bieg, SZABLON_PUSH, WYCISKANIE } from "../sport-test-data";

const sesja = (id: string, dzien: string, sets: SessionSets["sets"]): SessionSets => ({
  sessionId: id,
  startLocal: `${dzien}T16:00:00`,
  title: "Push",
  completed: true,
  sets,
});

// Dziś = czw 19.11.2026. A 10.09 poza oknem 8 tygodni, B 15.10, C 05.11 (+60×12), D 12.11, E 17.11.
function dane(zmiany: Partial<ExerciseData> = {}): ExerciseData {
  return {
    today: "2026-11-19",
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", weightKg: 72, workoutsGoalOn: true, weeklyWorkoutsGoal: 3, kmGoalOn: true, weeklyKmGoal: 25 },
    exercise: { id: WYCISKANIE, user_id: "u1", name: "Wyciskanie na ławce", muscle_group: "Klatka", created_at: null, bodyweight: false, kind: null, equipment: null, note: null, rest_s: null },
    history: [
      sesja("sa", "2026-09-10", [seriaTreningu("a1", "sa", WYCISKANIE, 1, 1, 60, 10, true)]),
      sesja("sb", "2026-10-15", [seriaTreningu("b1", "sb", WYCISKANIE, 1, 1, 70, 5, true)]),
      sesja("sc", "2026-11-05", [seriaTreningu("c1", "sc", WYCISKANIE, 1, 1, 72.5, 5, true), seriaTreningu("c2", "sc", WYCISKANIE, 1, 2, 60, 12, true)]),
      sesja("sd", "2026-11-12", [seriaTreningu("d1", "sd", WYCISKANIE, 1, 1, 70, 6, true), seriaTreningu("d2", "sd", WYCISKANIE, 1, 2, 80, 5, false)]),
      sesja("se", "2026-11-17", [seriaTreningu("e1", "se", WYCISKANIE, 1, 1, 70, 7, true)]),
    ],
    templateName: "Push",
    repsText: "5–8",
    next: null,
    ...zmiany,
  };
}

// Układ telefonu jest w DOM obok webu
const t = () => within(screen.getByTestId("m-cwiczenie"));
const region = (name: string) => within(t().getByRole("region", { name }));
const kafel = (k: string) => region("Liczby").getByText(k).parentElement;

beforeEach(() => {
  vi.clearAllMocks();
  renameExercise.mockResolvedValue({ ok: true });
  setExerciseBodyweight.mockResolvedValue({ ok: true });
  createGymSession.mockResolvedValue({ ok: true, id: "nowa" });
  window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("MExerciseDetail (telefon, MNExerciseDetail)", () => {
  it("nagłówek, czipy, karta „Szacowany 1RM” ze zmianą i cztery kafle", () => {
    render(<ExerciseDetail data={dane()} />);
    expect(screen.getByTestId("m-cwiczenie")).toHaveClass("min-[800px]:hidden");
    expect(t().getByRole("link", { name: "Wstecz" })).toHaveAttribute("href", "/sport");
    expect(t().getByRole("heading", { name: "Wyciskanie na ławce", level: 1 })).toBeInTheDocument();
    expect(within(t().getByRole("list", { name: "Cechy" })).getAllByRole("listitem").map((c) => c.textContent)).toEqual(["Klatka", "Sztanga", "Push"]);
    const wykres = region("Wykres");
    expect(wykres.getByText("Szacowany 1RM")).toBeInTheDocument();
    expect(wykres.getByTestId("m-liczba")).toHaveTextContent(/kg$/);
    expect(wykres.getByTestId("m-zmiana")).toHaveTextContent(/^\+/);
    expect(wykres.getByRole("radio", { name: "3 mies." })).toHaveAttribute("aria-checked", "true");
    expect(kafel("Najcięższa seria")).toHaveTextContent("72,5× 5");
    expect(kafel("Najwięcej powt.")).toHaveTextContent("60× 12");
    expect(kafel("Objętość / trening")).toHaveTextContent(/kg$/);
    expect(kafel("Wykonano")).toHaveTextContent("5razy");
  });

  it("render serwera ma zakres webu (8 tyg.), żeby hydratacja na telefonie się zgadzała", () => {
    // matchMedia z beforeEach mówi „telefon”, ale serwer go nie zna
    expect(renderToString(<ExerciseDetail data={dane()} />)).toContain("w 8 tyg.");
  });

  it("zakres 1 mies. / Rok zmienia kafle; stuknięcie punktu pokazuje trening", async () => {
    render(<ExerciseDetail data={dane()} />);
    await userEvent.click(region("Wykres").getByRole("radio", { name: "1 mies." }));
    expect(kafel("Wykonano")).toHaveTextContent("3razy");
    await userEvent.click(region("Wykres").getByRole("radio", { name: "Rok" }));
    expect(kafel("Wykonano")).toHaveTextContent("5razy");
    await userEvent.click(region("Wykres").getByRole("button", { name: /^czw 05\.11/ }));
    expect(region("Wykres").getByText(/^czw 05\.11\.2026 ·/)).toBeInTheDocument();
  });

  it("„Następny trening” z celem; „Rozpocznij trening” startuje wystąpienie", async () => {
    render(<ExerciseDetail data={dane({ next: bieg("x", "2026-11-19", { kind: "gym", title: "Push", startMin: 900, templateId: SZABLON_PUSH, sessionId: null, planned: true }) })} />);
    const karta = region("Następny trening");
    expect(karta.getByText("Cel na ostatnią serię")).toBeInTheDocument();
    await userEvent.click(karta.getByRole("button", { name: "Rozpocznij trening" }));
    expect(createGymSession).toHaveBeenCalledWith({ date: "2026-11-19", start: "15:00", templateId: SZABLON_PUSH });
  });

  it("„Historia”: dzień z nazwą treningu, „Pokaż wszystkie”, rozwinięcie z tabelą serii", async () => {
    render(<ExerciseDetail data={dane()} />);
    const h = region("Historia");
    expect(h.getByText("wt 17.11 · Push")).toBeInTheDocument();
    expect(h.queryByText("czw 10.09 · Push")).not.toBeInTheDocument();
    await userEvent.click(h.getByRole("button", { name: "Pokaż wszystkie (5)" }));
    expect(h.getByText("czw 10.09 · Push")).toBeInTheDocument();
    await userEvent.click(h.getByRole("button", { name: /czw 05\.11/ }));
    expect(h.getByRole("table")).toBeInTheDocument();
    expect(h.getByRole("link", { name: "Otwórz trening" })).toHaveAttribute("href", "/sport/trening/sc");
  });

  it("ćwiczenie na czas: duża liczba z czasem", () => {
    const d = dane();
    const seria = { ...seriaTreningu("p1", "sp", WYCISKANIE, 1, 1, null, 0, true), reps: null, duration_s: 90 };
    render(<ExerciseDetail data={dane({ exercise: { ...d.exercise, kind: "dur" }, history: [sesja("sp", "2026-11-12", [seria])] })} />);
    expect(region("Wykres").getByText("Najdłuższa seria")).toBeInTheDocument();
    expect(region("Wykres").getByTestId("m-liczba")).toHaveTextContent("1:30");
  });

  it("„Z masą ciała” i „Zmień nazwę ćwiczenia” działają jak na webie", async () => {
    render(<ExerciseDetail data={dane()} />);
    await userEvent.click(t().getByRole("switch", { name: "Z masą ciała" }));
    expect(setExerciseBodyweight).toHaveBeenCalledWith(WYCISKANIE, true);
    await userEvent.click(t().getByRole("button", { name: "Zmień nazwę ćwiczenia" }));
    const okno = screen.getByRole("dialog", { name: "Zmień nazwę" });
    const pole = within(okno).getByLabelText("Nazwa ćwiczenia");
    await userEvent.clear(pole);
    await userEvent.type(pole, "Wyciskanie sztangi");
    await userEvent.click(within(okno).getByRole("button", { name: "Zapisz" }));
    expect(renameExercise).toHaveBeenCalledWith(WYCISKANIE, "Wyciskanie sztangi");
  });

  it("bez treningów: komunikaty zamiast wykresu", () => {
    render(<ExerciseDetail data={dane({ history: [] })} />);
    expect(t().getByText("Brak zrobionych serii tego ćwiczenia.")).toBeInTheDocument();
    expect(t().getByText("Brak danych w tym okresie.")).toBeInTheDocument();
    expect(region("Wykres").queryByRole("button", { name: /\d\d\.\d\d/ })).not.toBeInTheDocument();
  });
});
