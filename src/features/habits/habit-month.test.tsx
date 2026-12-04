import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { HabitMonth } from "./habit-month";
import type { Habit, ScheduleVersion } from "./model";

function nawyk(schedules: ScheduleVersion[]): Habit {
  return {
    id: "h",
    name: "N",
    remindAt: null,
    showOnToday: true,
    createdAt: "",
    schedules,
  };
}
const codziennie = (validFrom: string): ScheduleVersion => ({
  validFrom,
  type: "daily",
  weekdays: [],
  timesPerWeek: null,
});

function stan(date: string) {
  return document
    .querySelector(`[data-day="${date}"]`)
    ?.getAttribute("data-state");
}

describe("HabitMonth", () => {
  it("minMonth ogranicza cofanie, ale nie poniżej miesiąca startu", async () => {
    const { unmount } = render(
      <HabitMonth
        habit={nawyk([codziennie("2026-01-05")])}
        checks={new Set()}
        today="2026-11-17"
        weekStart="mon"
        minMonth="2026-06"
        maxMonth="2026-11"
      />,
    );
    const wstecz = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    for (let i = 0; i < 5; i++) await userEvent.click(wstecz);
    expect(
      screen.getByRole("heading", { name: "Czerwiec 2026" }),
    ).toBeInTheDocument();
    expect(wstecz).toBeDisabled();
    unmount();

    // start nawyku późniejszy niż minMonth wygrywa
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-09-10")])}
        checks={new Set()}
        today="2026-11-17"
        weekStart="mon"
        minMonth="2026-06"
        maxMonth="2026-11"
      />,
    );
    const w2 = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    await userEvent.click(w2);
    await userEvent.click(w2);
    expect(
      screen.getByRole("heading", { name: "Wrzesień 2026" }),
    ).toBeInTheDocument();
    expect(w2).toBeDisabled();
  });

  it("weekStart sun: nagłówek od nd, 1.11.2026 (niedziela) w pierwszej kolumnie", () => {
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-10-01")])}
        checks={new Set()}
        today="2026-11-17"
        weekStart="sun"
        maxMonth="2026-11"
      />,
    );
    const naglowek = Array.from(document.querySelectorAll(".mb-2 > span")).map(
      (e) => e.textContent,
    );
    expect(naglowek).toEqual(["nd", "pn", "wt", "śr", "cz", "pt", "sb"]);
    const komorki = Array.from(document.querySelectorAll("[data-day]"));
    expect(komorki[0].getAttribute("data-day")).toBe("2026-11-01");
  });

  it("miesiąc potrzebujący 6 rzędów (sierpień 2026, start pn) ma 42 komórki", () => {
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-01-01")])}
        checks={new Set()}
        today="2026-08-31"
        weekStart="mon"
        maxMonth="2026-08"
      />,
    );
    expect(document.querySelectorAll("[data-day]")).toHaveLength(42);
    expect(stan("2026-08-30")).toBe("pominiete");
  });

  it("dziś zaplanowane i nieodhaczone jest neutralne, wczoraj pominięte", () => {
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-11-01")])}
        checks={new Set()}
        today="2026-11-17"
        weekStart="mon"
        maxMonth="2026-11"
      />,
    );
    expect(stan("2026-11-17")).toBe("neutralne");
    expect(stan("2026-11-16")).toBe("pominiete");
    expect(stan("2026-11-18")).toBe("przyszlosc");
  });

  it("dzień przed późniejszą wersją używa wcześniejszej (nie jest szary)", () => {
    const habit = nawyk([
      codziennie("2026-10-01"),
      {
        validFrom: "2026-11-10",
        type: "weekdays",
        weekdays: [1],
        timesPerWeek: null,
      },
    ]);
    render(
      <HabitMonth
        habit={habit}
        checks={new Set()}
        today="2026-11-17"
        weekStart="mon"
        maxMonth="2026-11"
      />,
    );
    expect(stan("2026-11-09")).toBe("pominiete"); // jeszcze codziennie
    expect(stan("2026-11-11")).toBe("szare"); // wersja tylko pn
    expect(stan("2026-11-16")).toBe("pominiete");
  });

  it("aria-label komórki: polska data i stan", () => {
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-11-01")])}
        checks={new Set(["2026-11-02"])}
        today="2026-11-17"
        weekStart="mon"
        maxMonth="2026-11"
      />,
    );
    expect(
      screen.getByLabelText("2 listopada 2026 · zrobione"),
    ).toBeInTheDocument();
    expect(
      screen.getByLabelText("30 października 2026 · bez nawyku"),
    ).toBeInTheDocument();
  });
  it("nawigacja miesiąca ma etykiety i zmienia miesiąc", async () => {
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-09-01")])}
        checks={new Set()}
        today="2026-11-17"
        weekStart="mon"
        maxMonth="2026-11"
      />,
    );
    const wstecz = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    const dalej = screen.getByRole("button", { name: "Następny miesiąc" });
    // .btng.ic.sm z ikoną chevronu
    for (const b of [wstecz, dalej]) {
      expect(b.className).toContain("h-7");
      expect(b.className).toContain("w-7");
      expect(b.className).toContain("bg-transparent");
      expect(b.querySelector("svg")).not.toBeNull();
    }
    expect(dalej).toBeDisabled();
    await userEvent.click(wstecz);
    expect(
      screen.getByRole("heading", { name: "Październik 2026" }),
    ).toBeInTheDocument();
    await userEvent.click(dalej);
    expect(
      screen.getByRole("heading", { name: "Listopad 2026" }),
    ).toBeInTheDocument();
    expect(dalej).toBeDisabled();
  });

  it("telefon: strzałki 44 px z aria-disabled, karta COSS, dni sąsiednich miesięcy niewidoczne", async () => {
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-09-01")])}
        checks={new Set()}
        today="2026-11-17"
        weekStart="mon"
        maxMonth="2026-11"
        phone
      />,
    );
    const wstecz = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    const dalej = screen.getByRole("button", { name: "Następny miesiąc" });
    expect(wstecz.className).toContain("max-[799px]:w-11");
    expect(wstecz.className).toContain("max-[799px]:h-11");
    // Najpóźniejszy miesiąc: strzałka w przód ma aria-disabled i nic nie robi
    expect(dalej).toHaveAttribute("aria-disabled", "true");
    expect(dalej).not.toBeDisabled();
    await userEvent.click(dalej);
    expect(
      screen.getByRole("heading", { name: "Listopad 2026" }),
    ).toBeInTheDocument();
    const karta = wstecz.closest("section, div.shadow-card") as HTMLElement;
    expect(karta.className).toContain("shadow-card");
    // 26.10 to poniedziałek przed 1.11 — zajmuje miejsce, ale go nie widać
    const sasiad = document.querySelector('[data-day="2026-10-31"]');
    expect(sasiad?.className).toContain("invisible");
  });
  describe("web: klikalny kalendarz (NWHabitDetail)", () => {
    // Od 1.11 pn, śr, pt; dziś wt 17.11; zrobione 16.11, pominięte 13.11 (pt)
    const pnSrPt = nawyk([
      { validFrom: "2026-11-01", type: "weekdays", weekdays: [1, 3, 5], timesPerWeek: null },
    ]);
    function renderuj(onToggle?: (d: string) => void, phone = false) {
      return render(
        <HabitMonth
          habit={pnSrPt}
          checks={new Set(["2026-11-16"])}
          today="2026-11-17"
          weekStart="mon"
          maxMonth="2026-11"
          onToggle={onToggle}
          phone={phone}
        />,
      );
    }
    const komorka = (d: string) => document.querySelector(`[data-day="${d}"]`) as HTMLElement;

    it("klik w zrobiony i w pominięty dzień woła onToggle z datą", async () => {
      const onToggle = vi.fn();
      renderuj(onToggle);
      const zrobiony = screen.getByRole("button", { name: "16 listopada 2026 · zrobione" });
      expect(zrobiony).toHaveAttribute("aria-pressed", "true");
      await userEvent.click(zrobiony);
      expect(onToggle).toHaveBeenLastCalledWith("2026-11-16");
      const pominiety = screen.getByRole("button", { name: "13 listopada 2026 · pominięte" });
      expect(pominiety).toHaveAttribute("aria-pressed", "false");
      await userEvent.click(pominiety);
      expect(onToggle).toHaveBeenLastCalledWith("2026-11-13");
    });

    it("klawiatura: Enter i spacja na dniu przełączają", async () => {
      const onToggle = vi.fn();
      renderuj(onToggle);
      komorka("2026-11-16").focus();
      await userEvent.keyboard("{Enter}");
      await userEvent.keyboard(" ");
      expect(onToggle).toHaveBeenCalledTimes(2);
    });

    it("dzień przyszły, dzień bez nawyku i dzień innego miesiąca nie są przyciskami", () => {
      renderuj(vi.fn());
      expect(komorka("2026-11-18").tagName).toBe("SPAN"); // śr, przyszłość
      expect(komorka("2026-11-10").tagName).toBe("SPAN"); // wt, poza planem
      expect(komorka("2026-10-30").tagName).toBe("SPAN"); // poprzedni miesiąc
      expect(komorka("2026-11-13").tagName).toBe("BUTTON");
    });

    it("bez onToggle i na telefonie żadna komórka nie jest przyciskiem", () => {
      const { unmount } = renderuj();
      expect(document.querySelectorAll("button[data-day]")).toHaveLength(0);
      expect(screen.queryByText(/Kliknij zrobiony/)).toBeNull();
      unmount();
      renderuj(vi.fn(), true);
      expect(document.querySelectorAll("button[data-day]")).toHaveLength(0);
    });

    it("style stanów, legenda i podpowiedź nad siatką", () => {
      renderuj(vi.fn());
      expect(komorka("2026-11-13")).toHaveClass("bg-[#fff7ed]", "text-[#9a3412]", "border-[#fdba74]");
      expect(komorka("2026-11-16")).toHaveClass("bg-brand", "text-white", "h-11", "rounded-[9px]");
      const bezNawyku = komorka("2026-11-10");
      expect(bezNawyku).toHaveClass("bg-transparent", "border-transparent");
      expect(komorka("2026-11-18")).toHaveClass("border-dashed", "border-black/30");
      expect(komorka("2026-11-17")).toHaveClass("shadow-[0_0_0_2px_#fff,0_0_0_4px_#18181b]");
      for (const t of ["zrobione", "pominięte", "przed Tobą", "sam numer = dzień bez nawyku"]) {
        expect(screen.getByText(t)).toBeInTheDocument();
      }
      const podpowiedz = screen.getByText("Kliknij zrobiony lub pominięty dzień, żeby go poprawić.");
      expect(
        podpowiedz.compareDocumentPosition(komorka("2026-11-01")) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });
  });
});

describe("HabitMonth: dzień częściowy", () => {
  it("opis „częściowo”, dalej klikalny; odhaczony wygrywa z częściowym", async () => {
    const onToggle = vi.fn();
    render(
      <HabitMonth
        habit={nawyk([codziennie("2026-11-01")])}
        checks={new Set(["2026-11-12"])}
        partial={new Set(["2026-11-12", "2026-11-13"])}
        today="2026-11-17"
        weekStart="mon"
        maxMonth="2026-11"
        onToggle={onToggle}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "13 listopada 2026 · częściowo" }));
    expect(onToggle).toHaveBeenCalledWith("2026-11-13");
    expect(screen.getByRole("button", { name: "12 listopada 2026 · zrobione" })).toBeInTheDocument();
  });
});
