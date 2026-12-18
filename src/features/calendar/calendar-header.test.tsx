import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));

import { SidebarStateProvider } from "@/components/shell/sidebar-state";
import { CalendarHeader } from "./calendar-header";

beforeEach(() => vi.clearAllMocks());

function renderUi(over: Partial<Parameters<typeof CalendarHeader>[0]> = {}) {
  const onNewBlock = vi.fn();
  render(
    <CalendarHeader
      view="tydzien"
      date="2026-11-18"
      today="2026-11-17"
      weekStart="mon"
      onNewBlock={onNewBlock}
      {...over}
    />,
  );
  return { onNewBlock };
}

describe("CalendarHeader", () => {
  it("shows the month title and the \"tydz. N\" badge", () => {
    renderUi();
    const header = screen
      .getByRole("heading", { level: 2, name: "Listopad 2026" })
      .closest("header")!;
    expect(within(header).getByText("tydz. 47")).toBeInTheDocument();
  });

  it("the arrows and Today are links that change the date", () => {
    renderUi();
    expect(
      screen.getByRole("link", { name: "Następny tydzień" }),
    ).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2026-11-25");
    expect(
      screen.getByRole("link", { name: "Poprzedni tydzień" }),
    ).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2026-11-11");
    expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute(
      "href",
      "/kalendarz?widok=tydzien&data=2026-11-17",
    );
  });

  it("the Day / Week / Month / Agenda tabs are links with the date; the active one has aria-current", () => {
    renderUi();
    const tablist = screen.getByRole("tablist", { name: "Widok kalendarza" });
    const tabs = within(tablist).getAllByRole("tab");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Dzień", "Tydzień", "Miesiąc", "Agenda"]);
    expect(screen.getAllByRole("tab", { name: "Dzień" })).toHaveLength(1);
    expect(tabs[0]).toHaveAttribute("href", "/kalendarz?widok=dzien&data=2026-11-18");
    expect(tabs[3]).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-11-18");
    expect(tabs[1]).toHaveAttribute("aria-current", "page");
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
    expect(tabs[0]).not.toHaveAttribute("aria-current");
    // No tab panels: aria-controls must not point to a missing element
    expect(tabs[0]).not.toHaveAttribute("aria-controls");
  });

  it("Agenda: the tab is active, the arrows and Today stay in the agenda", () => {
    renderUi({ agenda: true });
    const tablist = screen.getByRole("tablist", { name: "Widok kalendarza" });
    expect(within(tablist).getByRole("tab", { name: "Agenda" })).toHaveAttribute("aria-current", "page");
    expect(within(tablist).getByRole("tab", { name: "Tydzień" })).not.toHaveAttribute("aria-current");
    expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-11-17");
    // Agenda is a week: the arrows move by 7 days, the title and badge are as in the week view
    expect(screen.getByRole("link", { name: "Następny tydzień" })).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-11-25");
    expect(screen.getByRole("link", { name: "Poprzedni tydzień" })).toHaveAttribute("href", "/kalendarz?widok=agenda&data=2026-11-11");
    expect(screen.getByRole("heading", { level: 2, name: "Listopad 2026" })).toBeInTheDocument();
  });

  it("day view: the same month title, the arrows move by a day", () => {
    renderUi({ view: "dzien", date: "2026-11-17" });
    expect(
      screen.getByRole("heading", { level: 2, name: "Listopad 2026" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Następny dzień" })).toHaveAttribute(
      "href",
      "/kalendarz?widok=dzien&data=2026-11-18",
    );
  });

  it("top bar: the \"Kalendarz\" breadcrumb, \"Szukaj w kalendarzu\" with the blocks scope and \"Dodaj blok\"", async () => {
    const events: unknown[] = [];
    const listener = (e: Event) => {
      e.preventDefault();
      events.push((e as CustomEvent).detail);
    };
    window.addEventListener("rhytm:search", listener);
    const { onNewBlock } = renderUi();
    expect(screen.getByRole("heading", { level: 1, name: "Kalendarz" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Ustawienia kalendarza" })).toBeNull();
    expect(screen.queryByRole("button", { name: /panel kalendarza/ })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /^Szukaj w kalendarzu/ }));
    expect(events).toEqual([{ scope: "cal" }]);
    window.removeEventListener("rhytm:search", listener);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(onNewBlock).toHaveBeenCalledTimes(1);
  });

  it("a week from Sunday: the badge and the arrows", () => {
    renderUi({ weekStart: "sun" }); // 15–21 Nov, with Wednesday 18 Nov in week 47
    const header = screen
      .getByRole("heading", { level: 2, name: "Listopad 2026" })
      .closest("header")!;
    expect(within(header).getByText("tydz. 47")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Następny tydzień" }),
    ).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2026-11-25");
  });

  it("the \"Treningi\" and \"Odnowienia\" layer chips are switches with a state", async () => {
    const onToggleSport = vi.fn();
    const onToggleRenewals = vi.fn();
    renderUi({ showSport: true, showRenewals: false, onToggleSport, onToggleRenewals });
    const workoutsSwitch = screen.getByRole("switch", { name: "Treningi" });
    const renewalsSwitch = screen.getByRole("switch", { name: "Odnowienia" });
    expect(workoutsSwitch).toHaveAttribute("aria-checked", "true");
    expect(renewalsSwitch).toHaveAttribute("aria-checked", "false");
    await userEvent.click(workoutsSwitch);
    expect(onToggleSport).toHaveBeenCalledTimes(1);
    // A click on the chip text toggles it too
    await userEvent.click(screen.getByText("Odnowienia"));
    expect(onToggleRenewals).toHaveBeenCalledTimes(1);
  });

  it("with the sidebar hidden the header has \"Pokaż pasek boczny\", and always the bell", () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <CalendarHeader
          view="tydzien"
          date="2026-11-18"
          today="2026-11-17"
          weekStart="mon"
          onNewBlock={vi.fn()}
        />
      </SidebarStateProvider>,
    );
    expect(
      screen.getByRole("button", { name: "Pokaż pasek boczny" }),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Powiadomienia/ }).length).toBeGreaterThan(0);
  });
});
