import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { saveGoals, saveFoodGoal } = vi.hoisted(() => ({ saveGoals: vi.fn(), saveFoodGoal: vi.fn() }));
vi.mock("./actions", () => ({ saveGoals }));
vi.mock("@/features/food/goal-actions", () => ({ saveFoodGoal }));

import { GoalsCard } from "./goals-card";

const zapisane = {
  sleep: 480,
  trOn: true,
  kmOn: false,
  tr: "3",
  km: "25",
  cur: "PLN" as const,
  week: "mon" as const,
  learn: 5,
  kcal: 2400,
  goal: "keep" as const,
  ownMacro: false,
  protein: 130,
  fat: 70,
};

function zapisz() {
  return screen.getByRole("button", { name: "Zapisz" });
}

describe("GoalsCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    saveGoals.mockResolvedValue({ ok: true });
    saveFoodGoal.mockResolvedValue({ ok: true });
  });

  it("pokazuje opis, cel snu 8:00 i stopkę o walucie", () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    expect(
      screen.getByText("Pokazywane na ekranie Dziś, w Sporcie, Nauce, Odżywianiu i przy śnie."),
    ).toBeInTheDocument();
    expect(screen.getByText("8:00")).toBeInTheDocument();
    expect(
      screen.getByText("Waluta dotyczy pól „Kwota cykliczna”."),
    ).toBeInTheDocument();
    expect(zapisz()).toBeDisabled();
  });

  it("„Cele treningowe”: dwa pola wyboru, włączony ma pole liczby, wyłączony „wył.”", () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    expect(screen.getByText("Cele treningowe")).toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", { name: "Treningi w tygodniu" }),
    ).toHaveAttribute("aria-checked", "true");
    expect(
      screen.getByRole("checkbox", { name: "Kilometry biegu w tygodniu" }),
    ).toHaveAttribute("aria-checked", "false");
    expect(
      screen.getByRole("textbox", { name: "Treningi w tygodniu" }),
    ).toHaveValue("3");
    expect(
      screen.queryByRole("textbox", { name: "Kilometry biegu w tygodniu" }),
    ).not.toBeInTheDocument();
    expect(screen.getByText("wył.")).toBeInTheDocument();
  });

  it("włączenie km pokazuje pole z zapisaną liczbą; oba cele naraz da się zapisać", async () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Kilometry biegu w tygodniu" }),
    );
    const pole = screen.getByRole("textbox", {
      name: "Kilometry biegu w tygodniu",
    });
    expect(pole).toHaveValue("25");
    await userEvent.clear(pole);
    await userEvent.type(pole, "30");
    await userEvent.click(zapisz());
    expect(saveGoals).toHaveBeenCalledWith({
      sleep_goal_min: 480,
      workouts_goal_on: true,
      km_goal_on: true,
      weekly_workouts_goal: 3,
      weekly_km_goal: 30,
      currency: "PLN",
      week_start: "mon",
      learn_goal_hours: 5,
    });
    expect(
      await screen.findByText(
        "Zapisano. Cele na ekranie Dziś są zaktualizowane.",
      ),
    ).toBeInTheDocument();
  });

  it("oba cele wyłączone → „Włącz co najmniej jeden cel.” i Zapisz nieaktywne", async () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Treningi w tygodniu" }),
    );
    expect(
      screen.getByText("Włącz co najmniej jeden cel."),
    ).toBeInTheDocument();
    expect(zapisz()).toBeDisabled();
  });

  it("treningi „15” i „2,5” → błąd i Zapisz nieaktywne", async () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    const pole = screen.getByRole("textbox", { name: "Treningi w tygodniu" });
    await userEvent.clear(pole);
    await userEvent.type(pole, "15");
    expect(
      screen.getByText("Treningi: Podaj liczbę 1–14."),
    ).toBeInTheDocument();
    expect(pole).toHaveAttribute("aria-invalid", "true");
    expect(zapisz()).toBeDisabled();
    await userEvent.clear(pole);
    await userEvent.type(pole, "2,5");
    expect(
      screen.getByText("Treningi: Podaj liczbę 1–14."),
    ).toBeInTheDocument();
    await userEvent.clear(pole);
    await userEvent.type(pole, "14");
    expect(
      screen.queryByText("Treningi: Podaj liczbę 1–14."),
    ).not.toBeInTheDocument();
    expect(zapisz()).toBeEnabled();
  });

  it("wyłączenie celu ze złą liczbą przywraca zapisaną (bez ukrytego błędu)", async () => {
    render(<GoalsCard weightKg={72} saved={{ ...zapisane, kmOn: true }} />);
    const pole = screen.getByRole("textbox", { name: "Treningi w tygodniu" });
    await userEvent.clear(pole);
    await userEvent.type(pole, "20");
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Treningi w tygodniu" }),
    );
    expect(screen.queryByText(/Podaj liczbę/)).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("checkbox", { name: "Treningi w tygodniu" }),
    );
    expect(
      screen.getByRole("textbox", { name: "Treningi w tygodniu" }),
    ).toHaveValue("3");
  });

  it("km „0” → błąd i Zapisz nieaktywne", async () => {
    render(<GoalsCard weightKg={72} saved={{ ...zapisane, kmOn: true }} />);
    const pole = screen.getByRole("textbox", {
      name: "Kilometry biegu w tygodniu",
    });
    await userEvent.clear(pole);
    await userEvent.type(pole, "0");
    expect(
      screen.getByText("Kilometry: Podaj liczbę 1–300."),
    ).toBeInTheDocument();
    expect(zapisz()).toBeDisabled();
  });

  it("„−” przy 5:00 jest nieaktywne, „+” przy 11:00 też", () => {
    const { unmount } = render(
      <GoalsCard weightKg={72} saved={{ ...zapisane, sleep: 300 }} />,
    );
    expect(
      screen.getByRole("button", { name: /Zmniejsz Cel snu/ }),
    ).toBeDisabled();
    unmount();
    render(<GoalsCard weightKg={72} saved={{ ...zapisane, sleep: 660 }} />);
    expect(
      screen.getByRole("button", { name: /Zwiększ Cel snu/ }),
    ).toBeDisabled();
  });

  it("zmiana snu i zapis → saveGoals i komunikat o Dziś; Cofnij działa przed zapisem", async () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    await userEvent.click(
      screen.getByRole("button", { name: /Zwiększ Cel snu/ }),
    );
    expect(screen.getByText("8:15")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Cofnij" }));
    expect(screen.getByText("8:00")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: /Zwiększ Cel snu/ }),
    );
    await userEvent.click(zapisz());
    expect(saveGoals).toHaveBeenCalledWith({
      sleep_goal_min: 495,
      workouts_goal_on: true,
      km_goal_on: false,
      weekly_workouts_goal: 3,
      weekly_km_goal: 25,
      currency: "PLN",
      week_start: "mon",
      learn_goal_hours: 5,
    });
    expect(
      await screen.findByText(
        "Zapisano. Cele na ekranie Dziś są zaktualizowane.",
      ),
    ).toBeInTheDocument();
  });

  it("cel snu: szeroki stepper, granice 5:00 i 11:00 wyłączają przyciski", () => {
    const { unmount } = render(<GoalsCard weightKg={72} saved={{ ...zapisane, sleep: 300 }} />);
    expect(screen.getByRole("group", { name: "Cel snu" })).toHaveClass("w-full");
    expect(screen.getByText("5:00")).not.toHaveClass("font-mono");
    expect(screen.getByRole("button", { name: "Zmniejsz Cel snu" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zwiększ Cel snu" })).toBeEnabled();
    unmount();
    render(<GoalsCard weightKg={72} saved={{ ...zapisane, sleep: 660 }} />);
    expect(screen.getByRole("button", { name: "Zwiększ Cel snu" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Zmniejsz Cel snu" })).toBeEnabled();
  });

  it("cel nauki zapisuje się razem z resztą; granice 1 i 20 h", async () => {
    const { unmount } = render(<GoalsCard weightKg={72} saved={{ ...zapisane, learn: 19 }} />);
    const wiecej = screen.getByRole("button", { name: "Zwiększ Cel nauki w tygodniu" });
    await userEvent.click(wiecej);
    expect(wiecej).toBeDisabled();
    await userEvent.click(zapisz());
    expect(saveGoals).toHaveBeenCalledWith(expect.objectContaining({ learn_goal_hours: 20, sleep_goal_min: 480 }));
    unmount();
    render(<GoalsCard weightKg={72} saved={{ ...zapisane, learn: 1 }} />);
    expect(screen.getByRole("button", { name: "Zmniejsz Cel nauki w tygodniu" })).toBeDisabled();
  });

  it("waluta: wyzwalacz PLN zł", () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    const wyzwalacz = screen.getByRole("button", { name: "Waluta stron" });
    expect(wyzwalacz).toHaveTextContent("PLN");
    expect(wyzwalacz).toHaveTextContent("zł");
  });

  it("liczby celów bez font-mono", () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    const pole = screen.getByRole("textbox", { name: "Treningi w tygodniu" });
    expect(pole).toHaveClass("tabular-nums", "text-right");
    expect(pole).not.toHaveClass("font-mono");
    expect(screen.getByText("wył.")).not.toHaveClass("font-mono");
  });

  it("checkboxy celów treningowych: wspólna kontrolka z polem dotyku 44 px na telefonie", () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    const pole = screen.getByRole("checkbox", { name: "Treningi w tygodniu" });
    expect(pole).toHaveClass("size-4");
  });

  it("cele makro liczą się z wagi, kcal i celu; zapis tylko, gdy się zmieniły", async () => {
    render(<GoalsCard weightKg={72} saved={zapisane} />);
    expect(screen.getByText("130 g")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zwiększ Cel snu" }));
    await userEvent.click(zapisz());
    expect(saveGoals).toHaveBeenCalledOnce();
    expect(saveFoodGoal).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Zwiększ Zapotrzebowanie podstawowe" }));
    await userEvent.click(screen.getByRole("radio", { name: "Redukcja" }));
    // 2450 × 0,85 = 2080; 72 kg × 2,2 g = 160 g białka
    expect(screen.getByText("2 080")).toBeInTheDocument();
    expect(screen.getByText("160 g")).toBeInTheDocument();
    await userEvent.click(zapisz());
    expect(saveFoodGoal).toHaveBeenCalledWith(expect.objectContaining({ baseKcal: 2450, goal: "cut", own: false }));
  });

  it("„Własne” zaczyna od policzonych liczb, węgle zostają resztą, a za mało węgli ostrzega", async () => {
    render(<GoalsCard weightKg={72} saved={{ ...zapisane, kcal: 1200, protein: 90, fat: 40 }} />);
    await userEvent.click(screen.getByRole("radio", { name: "Własne" }));
    expect(screen.getByRole("group", { name: "Białko" })).toHaveTextContent("130 g");
    expect(screen.getByRole("alert")).toHaveTextContent("Na węgle zostaje tylko 10 g.");
    await userEvent.dblClick(screen.getByRole("button", { name: "Zwiększ Tłuszcz" }));
    expect(screen.getByRole("alert")).toHaveTextContent("więcej kcal niż cel dnia");
    await userEvent.click(zapisz());
    expect(saveFoodGoal).toHaveBeenCalledWith({ baseKcal: 1200, goal: "keep", own: true, proteinG: 130, fatG: 80 });
  });

  it("bez wagi prosi o wagę; błąd celów odżywiania nie zapisuje reszty", async () => {
    saveFoodGoal.mockResolvedValue({ ok: false, message: "Nie udało się zapisać. Spróbuj ponownie." });
    render(<GoalsCard weightKg={null} saved={zapisane} />);
    expect(screen.getByText("Podaj wagę w Profilu, a policzymy cele")).toBeInTheDocument();
    expect(screen.queryByText("Kcal na dzień")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Masa" }));
    await userEvent.click(zapisz());
    expect(await screen.findByText("Nie udało się zapisać. Spróbuj ponownie.")).toBeInTheDocument();
    expect(saveGoals).not.toHaveBeenCalled();
    expect(zapisz()).toBeEnabled();
  });
});
