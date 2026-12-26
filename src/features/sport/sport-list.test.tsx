import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SportItem } from "./model";
import { SportHistory } from "./sport-history";
import { run, sportData } from "./sport-test-data";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function TestHistory({ items, month = "2026-11" }: { items?: SportItem[]; month?: string }) {
  const [mode, setMode] = useState<"list" | "calendar">("list");
  const [selected, setSelected] = useState<string | null>(null);
  const data = sportData();
  const noop = vi.fn();
  return (
    <SportHistory
      num="04"
      items={items ?? data.items}
      details={data}
      clock={{ today: data.today, nowMin: data.nowMin }}
      month={month}
      mode={mode}
      onMode={setMode}
      selectedKey={selected}
      onSelect={setSelected}
      busy={false}
      onOpen={noop}
      onDelete={noop}
      onResult={noop}
      onReschedule={noop}
      onSkip={noop}
      onMissed={noop}
      onMove={noop}
      onDuplicate={noop}
      onAdd={noop}
      onRestore={noop}
    />
  );
}
const rows = () => screen.getAllByRole("row").slice(1);

describe("workout history", () => {
  it("filters narrow the table, count on the button and can be cleared", async () => {
    render(<TestHistory />);
    const all = rows().length;
    await userEvent.click(screen.getByRole("button", { name: /^Filtry/ }));
    const dialog = screen.getByRole("dialog", { name: "Filtry treningów" });
    await userEvent.click(within(dialog).getByRole("radio", { name: "7+" }));
    await userEvent.click(within(dialog).getByRole("switch", { name: "Tylko z notatką" }));
    expect(rows()).toHaveLength(2);
    expect(screen.getByRole("button", { name: /^Filtry/ })).toHaveTextContent("2");
    await userEvent.click(within(dialog).getByRole("button", { name: "Wyczyść" }));
    expect(rows()).toHaveLength(all);
  });

  it("sorting by name starts from A, by distance from the longest", async () => {
    render(<TestHistory />);
    await userEvent.click(screen.getByRole("button", { name: "Sortuj" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Nazwa" }));
    await userEvent.keyboard("{Escape}");
    expect(rows()[0]).toHaveTextContent("Długi bieg");
    await userEvent.click(screen.getByRole("button", { name: "Sortuj: nazwa" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Dystans" }));
    await userEvent.keyboard("{Escape}");
    expect(rows()[0]).toHaveTextContent("12,0 km");
  });

  it("search covers the whole history and shows at most 200 rows with the number of all", async () => {
    const oldRuns = Array.from({ length: 230 }, (_, n) => run(`stary${n}`, `2025-0${1 + (n % 9)}-11`, { title: "Rozruch", distanceKm: 5, durationS: 1800 }));
    render(<TestHistory items={oldRuns} />);
    expect(screen.getByText("Brak treningów dla tych filtrów")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "r");
    expect(rows()).toHaveLength(200);
    expect(screen.getByText(/pokazano 200 z 230/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Bieg/ })).toHaveTextContent("230");
  });

  it("in the calendar the tabs count only the shown month while searching", async () => {
    const oldRun = run("stary", "2025-01-11", { title: "Długi bieg", distanceKm: 5, durationS: 1800 });
    render(<TestHistory items={[...sportData().items, oldRun]} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "długi");
    expect(screen.getByRole("tab", { name: /^Bieg/ })).toHaveTextContent("Bieg2");
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    expect(screen.getByRole("tab", { name: /^Bieg/ })).toHaveTextContent("Bieg1");
  });

  it("the header selects all, and a change of tab or month clears the selection", async () => {
    const { rerender } = render(<TestHistory />);
    const header = () => screen.getByRole("checkbox", { name: "Zaznacz wszystkie widoczne" });
    await userEvent.click(header());
    expect(screen.getByRole("button", { name: "Usuń zaznaczone" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /^Bieg/ }));
    expect(screen.queryByRole("button", { name: "Usuń zaznaczone" })).toBeNull();
    await userEvent.click(header());
    rerender(<TestHistory month="2026-10" />);
    rerender(<TestHistory />);
    expect(screen.queryByRole("button", { name: "Usuń zaznaczone" })).toBeNull();
  });

  it("arrows on the header edge change the column width down to the minimum", async () => {
    render(<TestHistory />);
    const edge = screen.getByRole("separator", { name: "Zmień szerokość kolumny Data" });
    edge.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(edge).toHaveAttribute("aria-valuenow", "128");
    await userEvent.keyboard("{ArrowLeft>6/}");
    expect(edge).toHaveAttribute("aria-valuenow", "90");
    await userEvent.click(screen.getByRole("button", { name: "Przywróć szerokości kolumn" }));
    expect(edge).toHaveAttribute("aria-valuenow", "118");
  });

  it("arrows change the month, in the list and in the calendar", async () => {
    render(<TestHistory month="2026-12" />);
    for (const viewName of ["Kalendarz", "Lista"]) {
      await userEvent.click(screen.getByRole("radio", { name: viewName }));
      expect(screen.getByRole("link", { name: "Poprzedni miesiąc" })).toHaveAttribute("href", "/sport?miesiac=2026-11");
      expect(screen.getByRole("link", { name: "Następny miesiąc" })).toHaveAttribute("href", "/sport?miesiac=2027-01");
      expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute("href", "/sport?miesiac=2026-11");
    }
  });
});
