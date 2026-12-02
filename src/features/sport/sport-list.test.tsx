import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SportItem } from "./model";
import { SportFilterMenu, SportSearch, SportSortMenu } from "./sport-filters";
import { SportTable } from "./sport-table";
import { BUILTIN_VIEWS } from "./sport-table-model";
import { SportViewsBar } from "./sport-views-bar";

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
  const akcje = {
    onToggle: vi.fn(),
    onToggleAll: vi.fn(),
    onOpen: vi.fn(),
    onStart: vi.fn(),
    onReschedule: vi.fn(),
    onSkip: vi.fn(),
    onDelete: vi.fn(),
  };
  render(<SportTable items={items} dane={dane} today={TODAY} recordKeys={new Set()} selected={new Set()} {...akcje} {...over} />);
  return akcje;
}

describe("SportTable", () => {
  it("wiersz „W toku” nie ma „Pomiń” ani „Zmień termin”, które serwer odrzuca", () => {
    tabela([poz({ planned: true, title: "Rower", date: TODAY, startedAt: "2026-12-02T07:00:00Z" })]);
    expect(screen.queryByRole("button", { name: "Pomiń: Rower" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Zmień termin: Rower" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Rozpocznij: Rower" })).toBeNull();
  });

  it("wiersz wykonanego biegu: status, dystans, tempo, czas, wysiłek i notatka", () => {
    tabela([poz({})]);
    const wiersz = screen.getByRole("row", { name: /Długi bieg/ });
    expect(within(wiersz).getByText("Zrobiony")).toBeInTheDocument();
    expect(within(wiersz).getByText("12,0 km")).toBeInTheDocument();
    expect(within(wiersz).getByText("5:51 /km")).toBeInTheDocument();
    expect(within(wiersz).getByText("1:10:12")).toBeInTheDocument();
    expect(within(wiersz).getByText("7/10")).toBeInTheDocument();
    expect(within(wiersz).getByText("Ostatnie 2 km mocniej")).toBeInTheDocument();
  });
  it("plakietka rekord tylko dla rekordowego wiersza", () => {
    tabela([poz({})], { recordKeys: new Set(["s:1"]) });
    expect(screen.getByText("rekord")).toBeInTheDocument();
  });
  it("zaplanowany ma Rozpocznij, Zmień termin i Pomiń, a wykonany Otwórz", async () => {
    const a = tabela([poz({ key: "s:2", sessionId: "2", planned: true, date: "2026-12-05", title: "Rower", kind: "other", distanceKm: null, durationS: null, difficulty: null, note: null })]);
    await userEvent.click(screen.getByRole("button", { name: "Rozpocznij: Rower" }));
    await userEvent.click(screen.getByRole("button", { name: "Zmień termin: Rower" }));
    await userEvent.click(screen.getByRole("button", { name: "Pomiń: Rower" }));
    expect(a.onStart).toHaveBeenCalled();
    expect(a.onReschedule).toHaveBeenCalled();
    expect(a.onSkip).toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Otwórz: Rower" })).toBeNull();
  });
  it("zaznaczanie wiersza i wszystkich", async () => {
    const a = tabela([poz({})]);
    await userEvent.click(screen.getByRole("checkbox", { name: /Zaznacz trening Długi bieg/ }));
    expect(a.onToggle).toHaveBeenCalledWith("s:1");
    await userEvent.click(screen.getByRole("checkbox", { name: "Zaznacz wszystkie widoczne treningi" }));
    expect(a.onToggleAll).toHaveBeenCalledWith(true);
  });
  it("wystąpienie szablonu bez sesji nie ma przycisku Usuń", () => {
    tabela([poz({ key: "t:a:2026-12-04", sessionId: null, templateId: "a", planned: true, date: "2026-12-04", kind: "gym", title: "Push" })]);
    expect(screen.queryByRole("button", { name: "Usuń: Push" })).toBeNull();
  });
  it("pusta lista pokazuje komunikat", () => {
    tabela([]);
    expect(screen.getByText(/Brak treningów dla tych ustawień/)).toBeInTheDocument();
  });
});

describe("filtry i sortowanie", () => {
  const filtr = { ...BUILTIN_VIEWS[0].filter };
  const liczniki = { planned: 4, in_progress: 1, done: 10, skipped: 1 };

  it("szukanie przekazuje wpisany tekst", async () => {
    const onChange = vi.fn();
    render(<SportSearch value="" onChange={onChange} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "p");
    expect(onChange).toHaveBeenCalledWith("p");
  });
  it("chip statusu, wysiłek i przełączniki zmieniają filtr, a plakietka liczy grupy", async () => {
    const onChange = vi.fn();
    const { rerender } = render(<SportFilterMenu filter={filtr} onChange={onChange} statusCounts={liczniki} resultCount={16} />);
    expect(screen.queryByText(/^\d$/)).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Filtruj/ }));
    const okno = screen.getByRole("dialog", { name: "Filtry treningów" });
    await userEvent.click(within(okno).getByRole("button", { name: /Pominięty/ }));
    expect(onChange).toHaveBeenLastCalledWith({ ...filtr, statuses: ["skipped"] });
    await userEvent.click(within(okno).getByRole("radio", { name: "7+" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...filtr, minEffort: 7 });
    await userEvent.click(within(okno).getByRole("switch", { name: "Tylko z notatką" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...filtr, onlyNotes: true });
    expect(within(okno).getByText("16 wyników")).toBeInTheDocument();
    rerender(<SportFilterMenu filter={{ ...filtr, statuses: ["done"], onlyNotes: true }} onChange={onChange} statusCounts={liczniki} resultCount={3} />);
    expect(screen.getByRole("button", { name: /Filtruj/ })).toHaveTextContent("2");
  });
  it("Wyczyść zeruje filtry", async () => {
    const onChange = vi.fn();
    render(<SportFilterMenu filter={{ ...filtr, minEffort: 7 }} onChange={onChange} statusCounts={liczniki} resultCount={2} />);
    await userEvent.click(screen.getByRole("button", { name: /Filtruj/ }));
    await userEvent.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(onChange).toHaveBeenLastCalledWith({ ...filtr, minEffort: 0 });
  });
  it("sortowanie: wybór kolumny i kierunku", async () => {
    const onChange = vi.fn();
    render(<SportSortMenu sort={{ by: "date", dir: "desc" }} onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /Sortuj/ }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: /Dystans/ }));
    expect(onChange).toHaveBeenLastCalledWith({ by: "distance", dir: "desc" });
    await userEvent.click(screen.getByRole("radio", { name: "Najstarsze" }));
    expect(onChange).toHaveBeenLastCalledWith({ by: "date", dir: "asc" });
  });
});

describe("SportViewsBar", () => {
  const zakladki = [
    { id: "all", name: "Wszystkie treningi", count: 16, saved: false },
    { id: "v1", name: "Moje biegi", count: 7, saved: true },
  ];
  it("zakładki z licznikami i stopka 1–n z m", async () => {
    const onSelect = vi.fn();
    render(<SportViewsBar tabs={zakladki} activeId="all" visible={7} total={16} onSelect={onSelect} onSave={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.getByText("1–7 z 16")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Moje biegi/ }));
    expect(onSelect).toHaveBeenCalledWith("v1");
  });
  it("Nowy widok zapisuje nazwę, a błąd zostaje w oknie", async () => {
    const onSave = vi.fn().mockResolvedValueOnce("Możesz mieć maksymalnie 20 widoków.").mockResolvedValueOnce(null);
    render(<SportViewsBar tabs={zakladki} activeId="all" visible={16} total={16} onSelect={vi.fn()} onSave={onSave} onDelete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: /Nowy widok/ }));
    await userEvent.type(screen.getByLabelText("Nazwa widoku"), "Rekordy lata");
    await userEvent.click(screen.getByRole("button", { name: "Zapisz widok" }));
    expect(onSave).toHaveBeenCalledWith("Rekordy lata");
    expect(await screen.findByText("Możesz mieć maksymalnie 20 widoków.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz widok" }));
    expect(onSave).toHaveBeenCalledTimes(2);
  });
  it("aktywny zapisany widok da się usunąć z menu", async () => {
    const onDelete = vi.fn();
    render(<SportViewsBar tabs={zakladki} activeId="v1" visible={7} total={16} onSelect={vi.fn()} onSave={vi.fn()} onDelete={onDelete} />);
    await userEvent.click(screen.getByRole("button", { name: "Menu widoku Moje biegi" }));
    await userEvent.click(screen.getByRole("button", { name: "Usuń widok" }));
    expect(onDelete).toHaveBeenCalledWith("v1");
  });
  it("wbudowany widok nie ma menu", () => {
    render(<SportViewsBar tabs={zakladki} activeId="all" visible={16} total={16} onSelect={vi.fn()} onSave={vi.fn()} onDelete={vi.fn()} />);
    expect(screen.queryByRole("button", { name: /Menu widoku/ })).toBeNull();
  });
});
