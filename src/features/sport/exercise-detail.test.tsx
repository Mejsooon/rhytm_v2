import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { refresh, push, openGymLog, saveExercise, setExerciseBodyweight, toastError } = vi.hoisted(() => ({
  push: vi.fn(),
  openGymLog: vi.fn(),
  refresh: vi.fn(),
  saveExercise: vi.fn(),
  setExerciseBodyweight: vi.fn(),
  toastError: vi.fn(),
}));
const router = { refresh, push };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("./actions", () => ({ setExerciseBodyweight }));
vi.mock("./exercise-actions", () => ({ saveExercise }));
vi.mock("./gym-actions", () => ({ openGymLog }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: toastError }) }));

import { ExerciseDetail } from "./exercise-detail";
import type { ExerciseData, SessionSets } from "./load-sport";
import { workoutSet } from "./gym-test-data";
import { BENCH_PRESS } from "./sport-test-data";

const session = (id: string, day: string, sets: SessionSets["sets"], changes: Partial<SessionSets> = {}): SessionSets => ({
  sessionId: id,
  startLocal: `${day}T16:00:00`,
  title: "Push",
  completed: true,
  sets,
  ...changes,
});

// Today = Thu 19.11.2026. E 10.02 50×10 (1RM 66.5) · A 10.09 60×10 (80.0) · B 15.10 70×5 (81.5, record) · C 05.11
// 72.5×5 (84.5, record) + 60×12 · D 12.11 70×6 (84.0) + not completed 80×5
function data(changes: Partial<ExerciseData> = {}): ExerciseData {
  return {
    today: "2026-11-19",
    profile: {
      timezone: "Europe/Warsaw",
      weekStart: "mon",
      clock: "24",
      weightKg: 72,
      workoutsGoalOn: true,
      weeklyWorkoutsGoal: 3,
      kmGoalOn: true,
      weeklyKmGoal: 25,
    },
    exercise: {
      id: BENCH_PRESS,
      user_id: "u1",
      name: "Wyciskanie na ławce",
      muscle_group: "Klatka",
      created_at: null,
      bodyweight: false,
      kind: null,
      equipment: null,
      note: null,
      rest_s: null,
      hidden: false,
    },
    history: [
      session("se", "2026-02-10", [workoutSet("e1", "se", BENCH_PRESS, 1, 1, 50, 10, true)]),
      session("sa", "2026-09-10", [workoutSet("a1", "sa", BENCH_PRESS, 1, 1, 60, 10, true)]),
      session("sb", "2026-10-15", [workoutSet("b1", "sb", BENCH_PRESS, 1, 1, 70, 5, true)]),
      session("sc", "2026-11-05", [workoutSet("c1", "sc", BENCH_PRESS, 1, 1, 72.5, 5, true), workoutSet("c2", "sc", BENCH_PRESS, 1, 2, 60, 12, true)], {
        note: "Ostatnia seria ciężko",
      }),
      session("sd", "2026-11-12", [workoutSet("d1", "sd", BENCH_PRESS, 1, 1, 70, 6, true), workoutSet("d2", "sd", BENCH_PRESS, 1, 2, 80, 5, false)]),
    ],
    templateName: "Push",
    templateId: null,
    repsText: "5–8",
    next: null,
    nextLive: false,
    ...changes,
  };
}

const readout = (k: string) => screen.getByRole("group", { name: k });
const section = (name: RegExp) => screen.getByRole("region", { name });
const historyRows = () => screen.getAllByRole("button", { name: /^Pokaż serie/ });
const button = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  vi.clearAllMocks();
  setExerciseBodyweight.mockResolvedValue({ ok: true });
});

describe("ExerciseDetail", () => {
  it("changing the metric and the range changes the chart value", async () => {
    render(<ExerciseDetail data={data()} />);
    // 3 months: A 80.0 → D 84.0
    expect(screen.getByTestId("chart-value")).toHaveTextContent("84,0");
    expect(screen.getByTestId("chart-change")).toHaveTextContent("+4,0 od 10.09");
    expect(screen.getAllByTestId("chart-point")).toHaveLength(4);
    await userEvent.click(button("Wszystko"));
    expect(screen.getByTestId("chart-change")).toHaveTextContent("+17,5 od 10.02");
    expect(screen.getAllByTestId("chart-point")).toHaveLength(5);
    await userEvent.click(button("Najcięższa seria"));
    expect(screen.getByTestId("chart-value")).toHaveTextContent("70");
    await userEvent.click(button("Objętość"));
    expect(screen.getByTestId("chart-value")).toHaveTextContent("420");
  });

  it("the point tooltip shows the sets of the workout", async () => {
    render(<ExerciseDetail data={data()} />);
    await userEvent.hover(screen.getByRole("button", { name: "05.11: 84,5 kg" }));
    expect(screen.getByRole("tooltip")).toHaveTextContent("czw. 05.11");
    expect(screen.getByRole("tooltip")).toHaveTextContent("72,5×5 · 60×12");
  });

  it("a range without workouts falls back to the whole history with a notice", async () => {
    render(<ExerciseDetail data={data({ today: "2027-06-01" })} />);
    expect(screen.getByText(/Brak treningów w ostatnich 3 miesiącach/)).toBeInTheDocument();
    expect(screen.getAllByTestId("chart-point")).toHaveLength(5);
    await userEvent.click(button("Wszystko"));
    expect(screen.queryByText(/Brak treningów w ostatnich/)).not.toBeInTheDocument();
  });

  it("one workout: chart and readout without comparisons", () => {
    const d = data();
    const { container } = render(<ExerciseDetail data={{ ...d, history: d.history.slice(4) }} />);
    expect(screen.getAllByTestId("chart-point")).toHaveLength(1);
    expect(screen.getByTestId("chart-value")).toHaveTextContent("84,0");
    expect(screen.queryByTestId("chart-change")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: /^Postęp od/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /niż|Tyle samo/ })).not.toBeInTheDocument();
    expect(readout("Objętość ostatnio")).toHaveTextContent("pierwszy trening");
    expect(container.innerHTML).not.toMatch(/NaN/);
    // a record without a comparison is not new
    expect(screen.queryByText("nowy")).not.toBeInTheDocument();
  });

  it("readout: badge against the previous workout and progress since the first one", () => {
    render(<ExerciseDetail data={data()} />);
    expect(readout("Szac. 1RM")).toHaveTextContent("84,0");
    expect(within(readout("Szac. 1RM")).getByRole("img", { name: /^−0,5 kg mniej|0,5 kg mniej niż 05.11/ })).toBeInTheDocument();
    expect(readout("Postęp od lutego")).toHaveTextContent("+20");
  });

  it("the history shows 5 rows and expands to all", async () => {
    const history = [1, 2, 3, 4, 5, 6].map((n) =>
      session(`s${n}`, `2026-10-0${n}`, [workoutSet(`x${n}`, `s${n}`, BENCH_PRESS, 1, 1, 60, 5, true)], n === 6 ? { note: "Po przerwie" } : {}),
    );
    render(<ExerciseDetail data={data({ history })} />);
    expect(historyRows()).toHaveLength(5);
    // the first row (newest) is expanded: set table, note and a link to the workout
    expect(historyRows()[0]).toHaveAttribute("aria-expanded", "true");
    expect(historyRows()[1]).toHaveAttribute("aria-expanded", "false");
    expect(screen.getByText(/Po przerwie/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "pokaż trening" })).toHaveAttribute("href", "/sport/trening/s6");
    await userEvent.click(button("Pokaż wszystkie (6)"));
    expect(historyRows()).toHaveLength(6);
    await userEvent.click(button("Pokaż mniej"));
    expect(historyRows()).toHaveLength(5);
    await userEvent.click(historyRows()[1]);
    expect(historyRows()[1]).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(historyRows()[0]);
    expect(historyRows()[0]).toHaveAttribute("aria-expanded", "false");
  });

  it("a warm-up is visible in the history as R and does not count for records", async () => {
    const warmup = { ...workoutSet("r1", "sa", BENCH_PRESS, 1, 1, 100, 5, true), set_type: "W" };
    const history = [session("sa", "2026-11-12", [warmup, workoutSet("r2", "sa", BENCH_PRESS, 1, 2, 70, 6, true)])];
    render(<ExerciseDetail data={data({ history })} />);
    expect(historyRows()[0].closest("tr")).toHaveTextContent("R 100×5");
    expect(section(/Rekordy/)).not.toHaveTextContent("100");
  });

  it("a record has the \"nowy\" badge only when it comes from the last workout", () => {
    const { unmount } = render(<ExerciseDetail data={data()} />);
    expect(screen.queryByText("nowy")).not.toBeInTheDocument();
    unmount();
    const d = data();
    const history = [...d.history, session("sf", "2026-11-18", [workoutSet("f1", "sf", BENCH_PRESS, 1, 1, 100, 5, true)])];
    render(<ExerciseDetail data={{ ...d, history }} />);
    expect(within(section(/Rekordy/)).getAllByText("nowy").length).toBeGreaterThan(0);
  });

  it("an unfinished workout does not count anywhere", () => {
    const d = data();
    const history = [...d.history, session("sz", "2026-11-19", [workoutSet("z1", "sz", BENCH_PRESS, 1, 1, 100, 5, true)], { completed: false })];
    render(<ExerciseDetail data={{ ...d, history }} />);
    expect(historyRows()).toHaveLength(5);
    expect(section(/Rekordy/)).not.toHaveTextContent("100");
  });

  it("the numbers of the right column continue the left one, also with an empty history", () => {
    const next = { date: "2026-11-26", startMin: 900, title: "Push", sessionId: null, templateId: "t1" } as ExerciseData["next"];
    const { unmount } = render(<ExerciseDetail data={data({ next })} />);
    expect(section(/Historia/)).toHaveTextContent(":: 03");
    expect(section(/Następny trening/)).toHaveTextContent(":: 04");
    expect(section(/Rekordy/)).toHaveTextContent(":: 05");
    expect(section(/Jak liczymy/)).toHaveTextContent(":: 06");
    unmount();
    render(<ExerciseDetail data={data({ next, history: [] })} />);
    expect(section(/Historia/)).toHaveTextContent(":: 02");
    expect(section(/Następny trening/)).toHaveTextContent(":: 03");
  });

  it("a live workout has the \"trwa\" badge", () => {
    const next = { date: "2026-11-19", startMin: 900, title: "Push", sessionId: "s9", templateId: "t1" } as ExerciseData["next"];
    render(<ExerciseDetail data={data({ next, nextLive: true })} />);
    expect(section(/Następny trening/)).toHaveTextContent("trwa");
    expect(section(/Następny trening/)).not.toHaveTextContent("zaplanowany");
  });

  it("a change rounded to zero has no sign and no badge", () => {
    const history = [
      session("sa", "2026-11-05", [workoutSet("a1", "sa", BENCH_PRESS, 1, 1, 70, 6, true)]),
      session("sb", "2026-11-12", [workoutSet("b1", "sb", BENCH_PRESS, 1, 1, 70, 6, true)]),
    ];
    const { container } = render(<ExerciseDetail data={data({ history })} />);
    expect(screen.getByTestId("chart-change")).toHaveTextContent("bez zmian od 05.11");
    expect(container.textContent).not.toMatch(/\+0,0|\+0 /);
    expect(within(readout("Szac. 1RM")).getByRole("img", { name: /Tyle samo/ })).toBeInTheDocument();
  });

  it("most reps: the heavier set wins a tie", () => {
    const history = [
      session("sa", "2026-08-20", [workoutSet("a1", "sa", BENCH_PRESS, 1, 1, 57.5, 6, true)]),
      session("sb", "2026-11-12", [workoutSet("b1", "sb", BENCH_PRESS, 1, 1, 70, 6, true)]),
    ];
    render(<ExerciseDetail data={data({ history })} />);
    expect(section(/Rekordy/)).toHaveTextContent("Najwięcej powtórzeń70 × 6nowy12.11");
  });

  it("a warm-up in the set table has \"—\" as its volume", () => {
    const warmup = { ...workoutSet("r1", "sa", BENCH_PRESS, 1, 1, 100, 5, true), set_type: "W" };
    render(<ExerciseDetail data={data({ history: [session("sa", "2026-11-12", [warmup, workoutSet("r2", "sa", BENCH_PRESS, 1, 2, 70, 6, true)])] })} />);
    expect(screen.getByText("100 kg").closest("tr")).toHaveTextContent("R100 kg5—");
  });

  it("\"Zapisz trening\" in the header opens a log from the template with this exercise", async () => {
    openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    render(<ExerciseDetail data={data({ templateId: "t1" })} />);
    await userEvent.click(button("Zapisz trening"));
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-19", templateId: "t1" });
  });

  it("without workouts: a calm empty state with \"Zapisz trening\"", async () => {
    openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    const { container } = render(<ExerciseDetail data={data({ history: [] })} />);
    expect(container.innerHTML).not.toMatch(/NaN/);
    expect(screen.queryByTestId("chart-value")).not.toBeInTheDocument();
    await userEvent.click(button("Zapisz trening"));
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-19" });
    expect(push).toHaveBeenCalledWith("/sport/trening/nowy");
  });
});

describe("ExerciseDetail: exercise kinds", () => {
  const renderWith = (kind: string, bodyweight: boolean, history: SessionSets[], profile: Partial<ExerciseData["profile"]> = {}) => {
    const d = data();
    return { ...d, history, profile: { ...d.profile, ...profile }, exercise: { ...d.exercise, kind, bodyweight } };
  };

  it("bodyweight: only reps, without kilograms, 1RM and the switch", () => {
    const history = [
      session("sa", "2026-11-05", [workoutSet("a1", "sa", BENCH_PRESS, 1, 1, null, 10, true)]),
      session("sb", "2026-11-12", [workoutSet("b1", "sb", BENCH_PRESS, 1, 1, null, 12, true)]),
    ];
    const { container } = render(<ExerciseDetail data={renderWith("bw", true, history)} />);
    expect(readout("Najwięcej powtórzeń")).toHaveTextContent("12powt.");
    expect(screen.queryByRole("group", { name: "Szac. 1RM" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Szac. 1RM" })).not.toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.queryByText(/Jak liczymy 1RM/)).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/\bkg\b|NaN/);
  });

  it("time and distance have their own metrics", async () => {
    const timed = [session("sa", "2026-11-12", [{ ...workoutSet("a1", "sa", BENCH_PRESS, 1, 1, null, null, true), duration_s: 75 }])];
    const { unmount } = render(<ExerciseDetail data={renderWith("dur", false, timed)} />);
    expect(readout("Najdłuższa seria")).toHaveTextContent("01:15");
    expect(screen.getByRole("button", { name: "Łączny czas" })).toBeInTheDocument();
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    unmount();
    const distance = [session("sa", "2026-11-12", [{ ...workoutSet("a1", "sa", BENCH_PRESS, 1, 1, null, null, true), distance_km: 5, duration_s: 1500 }])];
    render(<ExerciseDetail data={renderWith("dist", false, distance)} />);
    expect(readout("Najdłuższy dystans")).toHaveTextContent("5km");
    expect(screen.getByRole("button", { name: "Dystans" })).toBeInTheDocument();
  });

  it("weighted bodyweight without a profile weight: a hint with a link to the profile, no NaN", () => {
    const history = [session("sa", "2026-11-12", [workoutSet("a1", "sa", BENCH_PRESS, 1, 1, 10, 8, true)])];
    const { container } = render(<ExerciseDetail data={renderWith("wbw", true, history, { weightKg: null })} />);
    expect(screen.getByRole("link", { name: "profilu" })).toHaveAttribute("href", "/ustawienia/ogolne");
    expect(screen.queryByRole("group", { name: "Szac. 1RM" })).not.toBeInTheDocument();
    expect(readout("Najwięcej powtórzeń")).toHaveTextContent("8");
    expect(container.innerHTML).not.toMatch(/NaN/);
  });
});

describe("ExerciseDetail: \"Z masą ciała\"", () => {
  it("the switch shows the flag of the exercise", () => {
    render(<ExerciseDetail data={data()} />);
    expect(screen.getByRole("switch", { name: "Z masą ciała" })).toHaveAttribute("aria-checked", "false");
  });

  it("\"Z masą ciała\" recalculates 1RM and saves the setting", async () => {
    render(<ExerciseDetail data={data()} />);
    expect(screen.getByTestId("chart-value")).toHaveTextContent("84,0");
    await userEvent.click(screen.getByRole("switch", { name: "Z masą ciała" }));
    // D: (72 + 70) × (1 + 6/30) = 170.5; the chart, readout and subtitle use the profile weight (the readout counter
    // reaches the value with an animation)
    expect(screen.getByTestId("chart-value")).toHaveTextContent("170,5");
    expect(readout("Szac. 1RM")).toHaveTextContent("z serii +70 × 6");
    expect(screen.getByText(/liczone z masą ciała \(72 kg\)/)).toBeInTheDocument();
    expect(setExerciseBodyweight).toHaveBeenCalledWith(BENCH_PRESS, true);
    expect(refresh).toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it("a click on the label toggles it too", async () => {
    render(<ExerciseDetail data={data()} />);
    await userEvent.click(screen.getByText("Z masą ciała"));
    expect(setExerciseBodyweight).toHaveBeenCalledWith(BENCH_PRESS, true);
  });

  it("a save error reverts the switch and the numbers, and shows a toast", async () => {
    setExerciseBodyweight.mockResolvedValue({ ok: false, message: "Nie znaleziono ćwiczenia." });
    render(<ExerciseDetail data={data()} />);
    const sw = screen.getByRole("switch", { name: "Z masą ciała" });
    await userEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(screen.getByTestId("chart-value")).toHaveTextContent("84,0");
    expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });

  it("an exception in the action reverts the switch too", async () => {
    setExerciseBodyweight.mockRejectedValue(new Error("sieć"));
    render(<ExerciseDetail data={data()} />);
    const sw = screen.getByRole("switch", { name: "Z masą ciała" });
    await userEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(toastError).toHaveBeenCalled();
  });

  it("a second click while saving is ignored", async () => {
    let finish: (v: { ok: true }) => void = () => {};
    setExerciseBodyweight.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    render(<ExerciseDetail data={data()} />);
    const sw = screen.getByRole("switch", { name: "Z masą ciała" });
    await userEvent.click(sw);
    await userEvent.click(sw);
    expect(setExerciseBodyweight).toHaveBeenCalledTimes(1);
    expect(sw).toHaveAttribute("aria-checked", "true");
    finish({ ok: true });
  });
});

describe("ExerciseDetail: next workout", () => {
  const occurrence = { date: "2026-11-26", startMin: 900, title: "Push", sessionId: null, templateId: "t1" } as ExerciseData["next"];

  it("template occurrence: the target and \"Zapisz trening\" open a log of that template", async () => {
    openGymLog.mockResolvedValue({ ok: true, id: "nowy" });
    render(<ExerciseDetail data={data({ next: occurrence })} />);
    // Last time 70 × 6 in the range 5–8 → +1 rep
    expect(screen.getByTestId("target")).toHaveTextContent("70 × 7");
    expect(screen.getByTestId("target")).toHaveTextContent("ostatnio 70 × 6 · +1 powtórzenie");
    await userEvent.click(within(section(/Następny trening/)).getByRole("button", { name: "Zapisz trening" }));
    expect(openGymLog).toHaveBeenCalledWith({ date: "2026-11-26", start: "15:00", templateId: "t1", occurrenceDate: "2026-11-26" });
    expect(push).toHaveBeenCalledWith("/sport/trening/nowy");
  });

  it("existing session: a link to its log", () => {
    render(<ExerciseDetail data={data({ next: { ...occurrence!, sessionId: "s9" } })} />);
    expect(within(section(/Następny trening/)).getByRole("link", { name: "Zapisz trening" })).toHaveAttribute("href", "/sport/trening/s9");
    expect(openGymLog).not.toHaveBeenCalled();
  });

  it("an error while opening the log shows a toast and unlocks the button", async () => {
    openGymLog.mockResolvedValue({ ok: false, message: "Nie znaleziono szablonu." });
    render(<ExerciseDetail data={data({ next: occurrence })} />);
    const b = within(section(/Następny trening/)).getByRole("button", { name: "Zapisz trening" });
    await userEvent.click(b);
    expect(toastError).toHaveBeenCalledWith("Nie znaleziono szablonu.");
    expect(push).not.toHaveBeenCalled();
    expect(b).toBeEnabled();
  });

  it("without a planned workout there is no card", () => {
    render(<ExerciseDetail data={data()} />);
    expect(screen.queryByRole("region", { name: /Następny trening/ })).not.toBeInTheDocument();
  });
});

describe("ExerciseDetail: \"Edytuj\"", () => {
  it("built-in exercise: only the rest and the note", async () => {
    saveExercise.mockResolvedValue({ ok: true, id: BENCH_PRESS });
    render(<ExerciseDetail data={data()} />);
    await userEvent.click(button("Edytuj"));
    const dialog = within(screen.getByRole("dialog", { name: "Wyciskanie na ławce" }));
    expect(dialog.queryByRole("textbox", { name: "Nazwa" })).toBeNull();
    await userEvent.clear(dialog.getByRole("textbox", { name: "Przerwa po serii" }));
    await userEvent.type(dialog.getByRole("textbox", { name: "Przerwa po serii" }), "2:30");
    await userEvent.type(dialog.getByRole("textbox", { name: /^Notatka/ }), "ławka na 3{Enter}");
    expect(saveExercise).toHaveBeenCalledWith(expect.objectContaining({ id: BENCH_PRESS, restS: 150, note: "ławka na 3" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(refresh).toHaveBeenCalled();
  });
});
