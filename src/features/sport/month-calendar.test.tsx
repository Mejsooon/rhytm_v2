import { useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { MonthCalendar } from "./month-calendar";
import { BEZ_FILTRA } from "./sport-table-model";
import { daneSportu } from "./sport-test-data";

function Kalendarz({ zmiany }: { zmiany?: Partial<Parameters<typeof MonthCalendar>[0]> }) {
  const [wybrany, setWybrany] = useState<string | null>(null);
  const dane = daneSportu();
  const nic = vi.fn();
  return (
    <MonthCalendar
      items={dane.items}
      filter={BEZ_FILTRA}
      dane={dane}
      clock={{ today: dane.today, nowMin: dane.nowMin }}
      month={dane.month}
      recordKeys={new Set()}
      selectedKey={wybrany}
      onSelect={setWybrany}
      busy={false}
      onAdd={nic}
      onOpen={nic}
      onDelete={nic}
      onResult={nic}
      onReschedule={nic}
      onSkip={nic}
      onMissed={nic}
      onMove={nic}
      onRestore={nic}
      {...zmiany}
    />
  );
}
const chip = (nazwa: RegExp) => screen.getByRole("button", { name: nazwa });

describe("kalendarz miesiąca Sportu", () => {
  it("Esc zamyka dymek i oddaje fokus treningowi", async () => {
    render(<Kalendarz />);
    await userEvent.click(chip(/^Długi bieg, 15 listopada/));
    expect(screen.getByRole("dialog", { name: "Długi bieg" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(chip(/^Długi bieg, 15 listopada/)).toHaveFocus());
  });

  it("klik w inny trening otwiera jego dymek i nie zamyka go oddaniem fokusu", async () => {
    render(<Kalendarz />);
    await userEvent.click(chip(/^Długi bieg, 15 listopada/));
    await userEvent.click(chip(/^Interwały, 10 listopada/));
    await new Promise((r) => setTimeout(r, 50));
    const okno = screen.getByRole("dialog", { name: "Interwały" });
    expect(okno).toContainElement(document.activeElement as HTMLElement);
    expect(screen.getAllByRole("dialog")).toHaveLength(1);
  });

  it("sam klik (przeglądarka zamyka poprzedni dymek, zanim zauważy klik obok) też zostawia nowy dymek", async () => {
    render(<Kalendarz />);
    fireEvent.click(chip(/^Długi bieg, 15 listopada/));
    fireEvent.click(chip(/^Interwały, 10 listopada/));
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(screen.getByRole("dialog", { name: "Interwały" })).toBeInTheDocument();
  });

  it("dni spoza miesiąca są bez treningów, a tydzień od niedzieli zaczyna się 25.10", () => {
    const dane = daneSportu();
    dane.profile.weekStart = "sun";
    const obcy = { ...dane.items[0], key: "s:obcy", date: "2026-10-31", title: "Obcy" };
    render(<Kalendarz zmiany={{ dane, items: [...dane.items, obcy] }} />);
    expect(screen.queryByRole("button", { name: /^Obcy/ })).toBeNull();
    expect(within(screen.getByTestId("kalendarz-sportu")).getAllByText(/^tydz\. /)).toHaveLength(6);
  });

  it("trening z dymkiem widać mimo zakładki, ale kolumna „Tydzień” go nie liczy", () => {
    render(<Kalendarz zmiany={{ filter: { ...BEZ_FILTRA, tab: "gym" }, selectedKey: "s:a1000000-0000-4000-8000-000000000015" }} />);
    expect(screen.getByRole("dialog", { name: "Długi bieg" })).toBeInTheDocument();
    expect(screen.queryByText(/12,0 km$/, { selector: "b" })).toBeNull();
    expect(screen.queryByText("2 treningi")).toBeNull();
  });
});
