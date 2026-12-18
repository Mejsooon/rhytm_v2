import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { akcje, gym, sesje, router, toast } = vi.hoisted(() => ({
  akcje: {
    updateSet: vi.fn(),
    addSet: vi.fn(),
    deleteSets: vi.fn(),
    addExercise: vi.fn(),
    moveExercise: vi.fn(),
    copyWorkout: vi.fn(),
    saveExercise: vi.fn(),
    updateExercise: vi.fn(),
    saveSessionAsTemplate: vi.fn(),
    deleteTemplate: vi.fn(),
  },
  gym: { openGymLog: vi.fn(), saveGymLog: vi.fn(), cancelGymLog: vi.fn(), switchDraftTemplate: vi.fn() },
  sesje: { undoSession: vi.fn(), deleteItems: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("./actions", () => akcje);
vi.mock("./gym-actions", () => gym);
vi.mock("./session-actions", () => sesje);

import { workoutData, workoutSet, SESSION, TEMPLATE_PULL } from "./gym-test-data";
import { GymSummary } from "./gym-summary";
import { GymView } from "./gym-view";
import type { WorkoutData } from "./load-sport";
import type { SportItem } from "./model";
import { TEMPLATE_PUSH, BENCH_PRESS } from "./sport-test-data";

const NOWA = "a1000000-0000-4000-8000-000000000099";
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });

// Push z czw. 19.11 (15:00–16:02): wyciskanie 70×6, 70×6, 72,5×5; poprzednio 12.11 maks. 70 kg → rekord +2,5 kg
function zakonczony(zmiany: Partial<WorkoutData> = {}): WorkoutData {
  const d = workoutData();
  d.session = { ...d.session, completed: true, end_local: "2026-11-19T16:02:00", difficulty: 7, note: "dobra energia" };
  d.sets = d.sets.filter((s) => s.done);
  d.history = d.history.map((h) => (h.sessionId === SESSION ? { ...h, completed: true, sets: d.sets } : h));
  return { ...d, ...zmiany };
}
// Pierwszy trening w historii: nie ma z czym porównać
function pierwszy(): WorkoutData {
  const d = zakonczony();
  return { ...d, history: d.history.filter((h) => h.sessionId === SESSION) };
}
const wMenu = async (pozycja: RegExp) => {
  await userEvent.click(przycisk("Więcej"));
  await userEvent.click(await screen.findByRole("menuitem", { name: pozycja }));
};

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of [...Object.values(akcje), ...Object.values(gym), ...Object.values(sesje)]) a.mockResolvedValue({ ok: true, id: NOWA });
});

describe("podsumowanie treningu", () => {
  // Cofnij żyje na ekranie Sportu (sport-view.test: „?usun= i Cofnij zostawia trening”): stąd tylko wyjście z adresem
  it("Usuń trening przechodzi na ekran Sportu z kluczem treningu, bez wołania serwera", async () => {
    render(<GymSummary data={zakonczony()} onEdit={() => {}} />);
    await wMenu(/Usuń trening/);
    expect(router.push).toHaveBeenCalledWith(`/sport?miesiac=2026-11&usun=s:${SESSION}`);
    expect(sesje.deleteItems).not.toHaveBeenCalled();
  });

  it("Duplikuj planuje kopię na wybrany dzień", async () => {
    render(<GymSummary data={zakonczony()} onEdit={() => {}} />);
    await wMenu(/Duplikuj na inny dzień/);
    const okno = within(screen.getByRole("dialog", { name: "Duplikuj na inny dzień" }));
    // Domyślnie jutro; skrót „Dziś” zmienia dzień
    await userEvent.click(okno.getByRole("button", { name: /^Data:/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Dziś" }));
    await userEvent.click(okno.getByRole("button", { name: "Duplikuj" }));
    expect(akcje.copyWorkout).toHaveBeenCalledWith(SESSION, "2026-11-19");
    expect(router.push).not.toHaveBeenCalled();
    expect(toast.mock.calls.at(-1)![0]).toContain("Zaplanowano „Push”");
    await act(async () => toast.mock.calls.at(-1)![1].action.onClick());
    expect(sesje.undoSession).toHaveBeenCalledWith(NOWA, null);
  });

  it("pierwszy trening nie ma porównania ani znaczka", () => {
    const { unmount } = render(<GymSummary data={zakonczony()} onEdit={() => {}} />);
    expect(screen.getByRole("img", { name: /więcej niż poprzedni Push/ })).toBeInTheDocument();
    expect(screen.getByText(/poprzedni Push \(12\.11\)/)).toBeInTheDocument();
    unmount();

    render(<GymSummary data={pierwszy()} onEdit={() => {}} />);
    expect(screen.queryByText(/poprzedni/i)).toBeNull();
    expect(screen.queryByRole("img", { name: /niż poprzedni/ })).toBeNull();
    expect(screen.getAllByText("dziś").length).toBeGreaterThan(0);
  });

  it("poprzedni trening bez objętości nie daje porównania ani „pierwszy taki trening”", () => {
    const d = zakonczony();
    d.history = d.history.map((h) => (h.sessionId === SESSION ? h : { ...h, sets: h.sets.map((s) => ({ ...s, weight_kg: null })) }));
    render(<GymSummary data={d} onEdit={() => {}} />);
    expect(screen.queryByText(/poprzedni Push/)).toBeNull();
    expect(screen.queryByText(/pierwszy taki trening/)).toBeNull();
    expect(screen.queryByRole("img", { name: /niż poprzedni/ })).toBeNull();
  });

  it("poprzedni trening z innego szablonu nie jest porównywany", () => {
    const d = zakonczony();
    d.history = d.history.map((h) => (h.sessionId === SESSION ? h : { ...h, templateId: TEMPLATE_PULL }));
    render(<GymSummary data={d} onEdit={() => {}} />);
    expect(screen.queryByText(/poprzedni/i)).toBeNull();
    expect(screen.getByText("pierwszy taki trening")).toBeInTheDocument();
  });

  it("bez szablonu porównuje po nazwie", () => {
    const d = zakonczony({ templateName: null });
    d.session = { ...d.session, template_id: null };
    d.history = d.history.map((h) => ({ ...h, templateId: null }));
    render(<GymSummary data={d} onEdit={() => {}} />);
    expect(screen.getByRole("img", { name: /więcej niż poprzedni Push/ })).toBeInTheDocument();
  });

  it("ćwiczenie bez wiersza ma nazwę zastępczą", () => {
    render(<GymSummary data={zakonczony({ exercises: [] })} onEdit={() => {}} />);
    expect(screen.getAllByText("Usunięte ćwiczenie").length).toBeGreaterThan(0);
  });

  it("pierwszy wynik ćwiczenia nie jest rekordem, a kolejny ma przyrost", () => {
    const { unmount } = render(<GymSummary data={zakonczony()} onEdit={() => {}} />);
    const rekordy = within(screen.getByRole("region", { name: /Rekordy/ }));
    expect(rekordy.getByText("+2,5 kg")).toBeInTheDocument();
    unmount();

    render(<GymSummary data={pierwszy()} onEdit={() => {}} />);
    expect(screen.queryByRole("region", { name: /Rekordy/ })).toBeNull();
    expect(screen.queryByText("rekord")).toBeNull();
  });

  it("serie bez wartości nie pojawiają się", () => {
    const d = zakonczony();
    d.sets = [...d.sets, workoutSet("puste", SESSION, BENCH_PRESS, 1, 4, null, null, false)];
    render(<GymSummary data={d} onEdit={() => {}} />);
    const wiersz = within(screen.getByRole("row", { name: /Wyciskanie na ławce/ }));
    expect(wiersz.getAllByText(/×/)).toHaveLength(3);
  });

  it("ćwiczenie rozwija się ze szczegółem z danych", async () => {
    const d = zakonczony({ templateItems: [{ id: "i1", user_id: "u1", template_id: TEMPLATE_PUSH, exercise_id: BENCH_PRESS, position: 1, sets_count: 3, reps_text: "5–6", rest_s: 150 }] });
    render(<GymSummary data={d} onEdit={() => {}} />);
    await userEvent.click(przycisk("Szczegóły: Wyciskanie na ławce"));
    expect(screen.getByText(/szac\. 1RM 84,5 kg · przerwy 2:30/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /historia i rekordy/ })).toHaveAttribute("href", expect.stringContaining(BENCH_PRESS));
  });

  it("Następny pokazuje cel z ostatniej serii, a bez następnego treningu go nie ma", () => {
    const pozycje = [{ id: "i1", user_id: "u1", template_id: TEMPLATE_PUSH, exercise_id: BENCH_PRESS, position: 1, sets_count: 3, reps_text: "8", rest_s: 90 }];
    const next = { key: `t:${TEMPLATE_PUSH}:2026-11-26`, date: "2026-11-26", title: "Push" } as SportItem;
    const { unmount } = render(<GymSummary data={zakonczony({ templateItems: pozycje, next })} onEdit={() => {}} />);
    expect(within(screen.getByRole("region", { name: /Następny Push/ })).getByText("72,5 × 6")).toBeInTheDocument();
    unmount();

    render(<GymSummary data={zakonczony({ templateItems: pozycje })} onEdit={() => {}} />);
    expect(screen.queryByRole("region", { name: /Następny/ })).toBeNull();
  });

  it("Zapisz kolejny trening otwiera nowy wpis z tego samego szablonu", async () => {
    gym.openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    render(<GymSummary data={zakonczony()} onEdit={() => {}} />);
    await userEvent.click(przycisk("Zapisz kolejny trening"));
    expect(gym.openGymLog).toHaveBeenCalledWith({ date: "2026-11-19", templateId: TEMPLATE_PUSH });
    expect(router.push).toHaveBeenCalledWith("/sport/trening/nowy");
  });

  it("Zapisz jako szablon zapisuje szablon i da się cofnąć", async () => {
    render(<GymSummary data={zakonczony()} onEdit={() => {}} />);
    await wMenu(/Zapisz jako szablon/);
    expect(akcje.saveSessionAsTemplate).toHaveBeenCalledWith(SESSION, "Push (19.11)");
    await act(async () => toast.mock.calls.at(-1)![1].action.onClick());
    expect(akcje.deleteTemplate).toHaveBeenCalledWith(NOWA);
  });

  it("Edytuj otwiera wpis zakończonego treningu", async () => {
    render(<GymView data={zakonczony()} />);
    await userEvent.click(przycisk("Edytuj"));
    expect(await screen.findByRole("button", { name: "Gotowe" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Edytuj" })).toBeNull();
  });
});
