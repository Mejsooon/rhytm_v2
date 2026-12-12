import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { bieg, daneSportu, WYCISKANIE } from "./sport-test-data";
import { SportSide } from "./sport-side";

const BIEG_DZIS = "a1000000-0000-4000-8000-000000000017";

// Wtorek 17.11: bieg 10 km o 16:00 (60 min) i Push w czwartek
function karta(nowMin: number, zmiany: Parameters<typeof daneSportu>[0] = {}) {
  const dane = daneSportu(zmiany);
  const akcje = {
    onResult: vi.fn(),
    onMissed: vi.fn(),
    onSkip: vi.fn(),
    onReschedule: vi.fn(),
  };
  render(
    <SportSide
      items={dane.items}
      dane={dane}
      clock={{ today: dane.today, nowMin }}
      busy={false}
      {...akcje}
    />,
  );
  return { dane, ...akcje };
}

describe("karta Teraz", () => {
  it("po godzinie końca karta pokazuje do potwierdzenia i te same przyciski", async () => {
    const { onResult, onMissed } = karta(18 * 60);
    expect(screen.getByText("do potwierdzenia")).toBeInTheDocument();
    // bez liczb o przyszłości
    expect(screen.queryByRole("progressbar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Oznacz jako zrobiony" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Oznacz jako niezrobiony" }),
    );
    expect(onResult.mock.calls.map((w) => [w[0].title, w[1]])).toEqual([
      ["Spokojny", "save"],
      ["Spokojny", "done"],
    ]);
    expect(onMissed).toHaveBeenCalledOnce();
  });

  it("gdy trwa, pokazuje postęp, a bez godziny końca plan bez tempa", () => {
    karta(16 * 60 + 20);
    expect(
      screen.getByRole("progressbar", { name: "Minęło 20 z 60 minut" }),
    ).toBeInTheDocument();
    expect(screen.getByText(/plan 10 km$/)).toBeInTheDocument();
  });

  it("gdy nic nie trwa, karta pokazuje następny trening", async () => {
    const { onReschedule, onSkip } = karta(12 * 60);
    expect(
      screen.getByRole("heading", { name: "Następny trening" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Teraz" })).toBeNull();
    // pierwszy trening z Nadchodzących ma te same przyciski co karta
    await userEvent.click(
      screen.getAllByRole("button", { name: /^Zmień termin/ })[0],
    );
    await userEvent.click(screen.getAllByRole("button", { name: /^Pomiń/ })[0]);
    expect(onReschedule.mock.calls[0][0].title).toBe("Spokojny");
    expect(onSkip.mock.calls[0][0].title).toBe("Spokojny");
  });

  it("po zapisaniu wyniku karta pokazuje Dziś zrobione", () => {
    const dane = daneSportu();
    const zrobiony = bieg(BIEG_DZIS, "2026-11-17", {
      startMin: 16 * 60,
      durationMin: 60,
      distanceKm: 10,
      durationS: 3300,
      difficulty: 7,
    });
    const items = dane.items.map((i) =>
      i.sessionId === BIEG_DZIS ? zrobiony : i,
    );
    render(
      <SportSide
        items={items}
        dane={dane}
        clock={{ today: dane.today, nowMin: 18 * 60 }}
        busy={false}
        onResult={vi.fn()}
        onMissed={vi.fn()}
        onSkip={vi.fn()}
        onReschedule={vi.fn()}
      />,
    );
    expect(
      screen.getByRole("heading", { name: "Dziś zrobione" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText("10,0 km · 5:30 /km · 55:00 · trudność 7/10"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("heading", { name: "Następny trening" }),
    ).toBeNull();
  });
});

describe("Nadchodzące i Rekordy", () => {
  it("pokazuje najwyżej 5 treningów z 14 dni, a licznik wszystkie z zakresu", () => {
    const dane = daneSportu();
    const plan = [18, 19, 20, 21, 22, 23, 24].map((d) =>
      bieg(`p${d}`, `2026-11-${d}`, {
        title: `Plan ${d}`,
        planned: true,
        distanceKm: 5,
        startMin: 600,
      }),
    );
    // poza zakresem 14 dni
    plan.push(
      bieg("daleko", "2026-12-20", {
        title: "Daleko",
        planned: true,
        startMin: 600,
      }),
    );
    render(
      <SportSide
        items={[...dane.items, ...plan]}
        dane={dane}
        clock={{ today: dane.today, nowMin: 12 * 60 }}
        busy={false}
        onResult={vi.fn()}
        onMissed={vi.fn()}
        onSkip={vi.fn()}
        onReschedule={vi.fn()}
      />,
    );
    const lista = screen.getByRole("region", { name: /Nadchodzące/ });
    expect(lista).toHaveTextContent(/Nadchodzące\s*9/);
    expect(screen.queryByText("Daleko")).toBeNull();
    expect(lista.querySelectorAll("li")).toHaveLength(5);
  });

  it("rekord biegu prowadzi do /sport/bieg, siłowy do ćwiczenia", () => {
    karta(12 * 60);
    const rekordy = screen.getByRole("region", { name: /Rekordy/ });
    expect(rekordy.querySelector('a[href="/sport/bieg"]')).not.toBeNull();
    expect(
      rekordy.querySelector(`a[href="/sport/cwiczenia/${WYCISKANIE}"]`),
    ).not.toBeNull();
  });

  it("puste konto nie psuje kart", () => {
    karta(12 * 60, {
      items: [],
      exercises: [],
      setsHistory: [],
      templates: [],
    });
    expect(screen.getByText(/Nic w planie/)).toBeInTheDocument();
    expect(screen.getByText(/bez rekordów/)).toBeInTheDocument();
  });
});
