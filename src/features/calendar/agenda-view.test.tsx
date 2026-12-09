import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { TaskRow } from "@/features/tasks/model";
import { AgendaView } from "./agenda-view";
import type { CategoryRow, RenewalItem } from "./load-calendar";
import { trening } from "./mobile/fixtures";
import type { Occurrence } from "./occurrences";
import { addDays } from "./view-range";

const dni = Array.from({ length: 14 }, (_, i) => addDays("2026-11-17", i));

const kategorie: CategoryRow[] = [
  {
    id: "c1",
    name: "Studia",
    color: "#0070f3",
    hidden: false,
    is_system: false,
    position: 1,
    user_id: "u1",
    created_at: null,
  },
];

function wystapienie(id: string, date: string, startMin: number): Occurrence {
  return {
    key: `${id}:${date}`,
    blockId: id,
    date,
    startMin,
    durationMin: 90,
    title: `Wpis ${id}`,
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
  };
}

function zadanie(id: string, done: boolean): TaskRow {
  return {
    id,
    block_id: "b1",
    occurrence_date: "2026-11-17",
    title: id,
    done,
    done_at: null,
    due_date: null,
    position: 1,
    user_id: "u1",
    created_at: null,
  };
}

const NETFLIX: RenewalItem = {
  key: "f-ren:r1:2026-11-21",
  fieldId: "f-ren",
  pageId: "p1",
  pageTitle: "Subscriptions",
  rowId: "r1",
  date: "2026-11-21",
  next: "2026-12-21",
  title: "Netflix",
  amount: 43,
  cycle: "month",
  categoryName: "Kategoria",
  categoryLabel: "Rozrywka",
};

function wyrenderuj(nadpisz: Partial<Parameters<typeof AgendaView>[0]> = {}) {
  const onBlockClick = vi.fn();
  const onRenewalClick = vi.fn();
  render(
    <AgendaView
      days={dni}
      occurrences={[]}
      sport={[]}
      renewals={[]}
      categories={kategorie}
      tasks={[]}
      today="2026-11-17"
      nowMinutes={0}
      clock="24"
      selectedKey={null}
      openRenewalKey={null}
      onBlockClick={onBlockClick}
      onRenewalClick={onRenewalClick}
      {...nadpisz}
    />,
  );
  return { onBlockClick, onRenewalClick };
}

describe("AgendaView", () => {
  it("dni z wpisami jako sekcje; dziś z dopiskiem „· dziś”; dni bez wpisów pominięte", () => {
    wyrenderuj({
      occurrences: [wystapienie("b1", "2026-11-17", 540), wystapienie("b2", "2026-11-30", 600)],
    });
    const dzis = screen.getByTestId("agenda-2026-11-17");
    expect(within(dzis).getByRole("heading", { name: "Wtorek · dziś" })).toBeInTheDocument();
    expect(dzis).toHaveTextContent("17.11.2026");
    expect(dzis).toHaveAttribute("aria-current", "date");
    expect(within(screen.getByTestId("agenda-2026-11-30")).getByRole("heading", { name: "Poniedziałek" })).toBeInTheDocument();
    expect(screen.queryByTestId("agenda-2026-11-18")).toBeNull();
  });

  it("wiersz: godziny, kropka kategorii, tytuł, postęp zadań i stan; klik woła onBlockClick z kluczem i wierszem", async () => {
    const { onBlockClick } = wyrenderuj({
      occurrences: [wystapienie("b1", "2026-11-17", 540)],
      tasks: [zadanie("t1", true), zadanie("t2", false), zadanie("t3", false)],
    });
    const wiersz = screen.getByRole("button", { name: /^Wpis b1/ });
    expect(wiersz).toHaveTextContent("09:00–10:30Wpis b11/3Zaplanowane");
    expect(wiersz).toHaveAccessibleName("Wpis b1, Wtorek 17 listopada 09:00–10:30, Zaplanowane, zadania 1/3");
    expect(wiersz).toHaveAttribute("data-occurrence-key", "b1:2026-11-17");
    expect(wiersz.querySelector("span[aria-hidden]")).toHaveStyle({ background: "#0070f3" });
    await userEvent.click(wiersz);
    expect(onBlockClick).toHaveBeenCalledWith("b1:2026-11-17", wiersz);
  });

  it("wiersze dnia rosną wg godziny; trening z plakietką „Trening” i linkiem do /sport", () => {
    wyrenderuj({
      occurrences: [wystapienie("b1", "2026-11-17", 600)],
      sport: [trening()],
    });
    const dzien = screen.getByTestId("agenda-2026-11-17");
    const wiersze = Array.from(dzien.querySelectorAll("a, button"));
    expect(wiersze[0]).toHaveAccessibleName(/^Spokojny/);
    expect(wiersze[0]).toHaveTextContent("Trening");
    expect(wiersze[0]).toHaveAttribute("href", "/sport?miesiac=2026-11&wybrany=s:s1");
    expect(wiersze[1]).toHaveAccessibleName(/^Wpis b1/);
  });

  it("odnowienie jako wiersz „cały dzień” na górze dnia; klik woła onRenewalClick", async () => {
    const { onRenewalClick } = wyrenderuj({
      renewals: [NETFLIX],
      occurrences: [wystapienie("b1", "2026-11-21", 360)],
      openRenewalKey: NETFLIX.key,
    });
    const wiersze = within(screen.getByTestId("agenda-2026-11-21")).getAllByRole("button");
    expect(wiersze[0]).toHaveTextContent("cały dzieńNetflix · 43,00 złOdnowienie");
    expect(wiersze[0]).toHaveAttribute("aria-expanded", "true");
    await userEvent.click(wiersze[0]);
    expect(onRenewalClick).toHaveBeenCalledWith(NETFLIX, wiersze[0]);
  });

  it("bez wpisów pusty stan", () => {
    wyrenderuj();
    expect(screen.getByText("Brak bloków w tych 14 dniach. Kliknij „Nowy blok”, żeby coś zaplanować.")).toBeInTheDocument();
  });
});
