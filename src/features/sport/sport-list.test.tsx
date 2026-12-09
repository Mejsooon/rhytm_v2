import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SportItem } from "./model";
import { SportFilterPopover, SportSortMenu } from "./sport-filters";
import { SportTable } from "./sport-table";
import { BUILTIN_VIEWS } from "./sport-table-model";

const TODAY = "2026-12-02";
const profil = {
  timezone: "Europe/Warsaw",
  weekStart: "mon" as const,
  clock: "24" as const,
  weightKg: 80,
  workoutsGoalOn: true,
  weeklyWorkoutsGoal: 4,
  kmGoalOn: true,
  weeklyKmGoal: 30,
};
const dane = { exercises: [], setsHistory: [], templates: [], profile: profil };

function poz(p: Partial<SportItem>): SportItem {
  return {
    key: "s:1",
    kind: "run",
    sessionId: "1",
    templateId: null,
    date: "2026-11-30",
    startMin: 420,
    durationMin: 60,
    title: "Długi bieg",
    planned: false,
    showInCalendar: true,
    distanceKm: 12,
    durationS: 4212,
    kcal: null,
    difficulty: 7,
    runKind: "long",
    note: "Ostatnie 2 km mocniej",
    ...p,
  };
}

function tabela(items: SportItem[], over: Partial<Parameters<typeof SportTable>[0]> = {}) {
  const akcje = { onSelect: vi.fn(), onOpen: vi.fn(), onDelete: vi.fn(), onClear: vi.fn() };
  render(
    <SportTable
      items={items}
      dane={dane}
      today={TODAY}
      nowMin={600}
      recordKeys={new Set()}
      footer=" · listopad 2026"
      selected={new Set()}
      {...akcje}
      {...over}
    />,
  );
  return akcje;
}

describe("SportTable", () => {
  it("wiersz biegu: data, wynik z tempem, czas, wysiłek, stan i notatka pod nazwą", () => {
    tabela([poz({})]);
    const wiersz = screen.getAllByRole("row")[1];
    expect(wiersz).toHaveTextContent("pon. 30.11");
    expect(wiersz).toHaveTextContent("12,0 km · 5:51 /km");
    expect(wiersz).toHaveTextContent("1:10:12");
    expect(wiersz).toHaveTextContent("7/10");
    expect(wiersz).toHaveTextContent("Zrobiony");
    expect(wiersz).toHaveTextContent("Ostatnie 2 km mocniej");
    expect(within(wiersz).getByLabelText("Wysiłek 7 na 10")).toBeInTheDocument();
  });

  it("trwający bieg: „plan 10 km”, czas „—” i „Trwa, do …”; pominięty: „Pominięty”", () => {
    tabela([
      poz({ key: "s:2", date: TODAY, planned: true, startMin: 540, durationMin: 120, distanceKm: 10, durationS: null, difficulty: null }),
      poz({ key: "s:3", title: "Pull", kind: "gym", date: "2026-11-28", planned: true, skippedAt: "2026-11-28T10:00:00Z", difficulty: null, note: null }),
    ]);
    const [, trwa, pominiety] = screen.getAllByRole("row");
    expect(trwa).toHaveTextContent("plan 10 km");
    expect(trwa).toHaveTextContent("Trwa, do 11:00");
    expect(trwa.className).toContain("#3f7350");
    expect(pominiety).toHaveTextContent("Pominięty");
    expect(within(pominiety).getByLabelText("Bez oceny wysiłku")).toHaveTextContent("—");
  });

  it("inny sport: „≈ kcal”; siłownia bez serii: „—”", () => {
    tabela([
      poz({ key: "s:4", kind: "other", title: "Tenis", distanceKm: null, kcal: 655 }),
      poz({ key: "s:5", kind: "gym", title: "Push", distanceKm: null }),
    ]);
    const [, tenis, push] = screen.getAllByRole("row");
    expect(tenis).toHaveTextContent("≈ 655 kcal");
    expect(within(push).getAllByRole("cell")[3]).toHaveTextContent("—");
  });

  it("plakietka rekord tylko dla rekordowego wiersza", () => {
    tabela([poz({}), poz({ key: "s:2", title: "Spokojny" })], { recordKeys: new Set(["s:1"]) });
    expect(screen.getAllByText("rekord")).toHaveLength(1);
  });

  it("„Otwórz” woła onOpen (bieg), siłownia ma link do podsumowania; „Usuń” usuwa wiersz", async () => {
    const akcje = tabela([poz({}), poz({ key: "s:9", kind: "gym", sessionId: "9", title: "Push" })]);
    await userEvent.click(screen.getByRole("button", { name: "Otwórz: Długi bieg" }));
    expect(akcje.onOpen).toHaveBeenCalledWith(expect.objectContaining({ key: "s:1" }));
    expect(screen.getByRole("link", { name: "Otwórz: Push" })).toHaveAttribute("href", "/sport/trening/9");
    await userEvent.click(screen.getByRole("button", { name: "Usuń: Długi bieg" }));
    expect(akcje.onDelete).toHaveBeenCalledWith([expect.objectContaining({ key: "s:1" })]);
  });

  it("zaznaczanie: wiersz, wszystkie, pasek „N zaznaczone” z „Odznacz” i „Usuń zaznaczone”", async () => {
    const items = [poz({}), poz({ key: "s:2", title: "Spokojny" })];
    const akcje = tabela(items, { selected: new Set(["s:1"]) });
    expect(screen.getByText("1 zaznaczony")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: "Zaznacz wszystkie widoczne" })).toHaveAttribute("aria-checked", "mixed");
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz: Spokojny, 30.11" }));
    expect(akcje.onSelect).toHaveBeenLastCalledWith(new Set(["s:1", "s:2"]));
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz wszystkie widoczne" }));
    expect(akcje.onSelect).toHaveBeenLastCalledWith(new Set(["s:1", "s:2"]));
    await userEvent.click(screen.getByRole("button", { name: "Odznacz" }));
    expect(akcje.onSelect).toHaveBeenLastCalledWith(new Set());
    await userEvent.click(screen.getByRole("button", { name: "Usuń zaznaczone" }));
    expect(akcje.onDelete).toHaveBeenCalledWith([expect.objectContaining({ key: "s:1" })]);
  });

  it("szerokość kolumny: ←/→ o 10 px, dwuklik i „Przywróć szerokości kolumn” wracają do domyślnej", async () => {
    tabela([poz({})]);
    const uchwyt = screen.getByRole("separator", { name: "Zmień szerokość kolumny Trening" });
    expect(uchwyt).toHaveAttribute("aria-valuenow", "314");
    fireEvent.keyDown(uchwyt, { key: "ArrowRight" });
    expect(uchwyt).toHaveAttribute("aria-valuenow", "324");
    fireEvent.doubleClick(uchwyt);
    expect(uchwyt).toHaveAttribute("aria-valuenow", "314");
    // Minimum kolumny Data: 90 px
    const data = screen.getByRole("separator", { name: "Zmień szerokość kolumny Data" });
    for (let k = 0; k < 5; k++) fireEvent.keyDown(data, { key: "ArrowLeft" });
    expect(data).toHaveAttribute("aria-valuenow", "90");
    await userEvent.click(screen.getByRole("button", { name: "Przywróć szerokości kolumn" }));
    expect(data).toHaveAttribute("aria-valuenow", "118");
    expect(screen.queryByRole("button", { name: "Przywróć szerokości kolumn" })).not.toBeInTheDocument();
  });

  it("stopka z odmianą i pusty stan z „Wyczyść filtry”", async () => {
    tabela([poz({}), poz({ key: "s:2" })]);
    expect(screen.getByText("2 treningi w historii · listopad 2026")).toBeInTheDocument();
  });

  it("pusta lista: komunikat i „Wyczyść filtry”", async () => {
    const akcje = tabela([]);
    expect(screen.getByText("Brak treningów dla tych filtrów")).toBeInTheDocument();
    expect(screen.getByText("0 treningów w historii · listopad 2026")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Wyczyść filtry" }));
    expect(akcje.onClear).toHaveBeenCalled();
  });
});

describe("filtry i sortowanie", () => {
  const baza = BUILTIN_VIEWS[0].filter;
  const liczby = { done: 9, skipped: 1, in_progress: 1 };

  it("„Filtry”: chip stanu, wysiłek i przełączniki zmieniają filtr; plakietka liczy grupy; „Pokaż” zamyka", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<SportFilterPopover filter={baza} onChange={onChange} onClear={vi.fn()} counts={liczby} resultCount={11} />);
    await userEvent.click(screen.getByRole("button", { name: "Filtry" }));
    const okno = screen.getByRole("dialog", { name: "Filtry treningów" });
    expect(okno).toHaveTextContent("11 treningów");
    await userEvent.click(within(okno).getByRole("button", { name: /^Pominięte/ }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ statuses: ["skipped"] }));
    await userEvent.click(within(okno).getByRole("radio", { name: "7+" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ minEffort: 7 }));
    await userEvent.click(within(okno).getByRole("switch", { name: "Tylko z notatką" }));
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ onlyNotes: true }));

    rerender(
      <SportFilterPopover
        filter={{ ...baza, statuses: ["done"], minEffort: 7 }}
        onChange={onChange}
        onClear={vi.fn()}
        counts={liczby}
        resultCount={1}
      />,
    );
    expect(screen.getByRole("button", { name: /^Filtrys*2$/ })).toBeInTheDocument();
    await userEvent.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Pokaż" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("„Wyczyść” tylko przy aktywnym filtrze", async () => {
    const onClear = vi.fn();
    render(<SportFilterPopover filter={{ ...baza, onlyRecords: true }} onChange={vi.fn()} onClear={onClear} counts={liczby} resultCount={1} />);
    await userEvent.click(screen.getByRole("button", { name: /^Filtry/ }));
    await userEvent.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(onClear).toHaveBeenCalled();
  });

  it("„Sortuj”: wybór pola ustawia malejąco (Nazwa A → Z), kierunek z etykietami pola", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<SportSortMenu sort={baza.sort} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Sortuj" }));
    expect(screen.getByRole("menuitemradio", { name: "Najnowsze" })).toHaveAttribute("aria-checked", "true");
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Dystans" }));
    expect(onChange).toHaveBeenLastCalledWith({ by: "distance", dir: "desc" });
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Nazwa" }));
    expect(onChange).toHaveBeenLastCalledWith({ by: "title", dir: "asc" });

    rerender(<SportSortMenu sort={{ by: "distance", dir: "desc" }} onChange={onChange} />);
    expect(screen.getByRole("button", { name: "Sortuj: dystans", hidden: true })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Rosnąco" }));
    expect(onChange).toHaveBeenLastCalledWith({ by: "distance", dir: "asc" });
  });
});
