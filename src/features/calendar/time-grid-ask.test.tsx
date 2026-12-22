import { act, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/assistant/actions", () => ({ openConversation: vi.fn(async () => ({ ok: true })), stopAnswer: vi.fn() }));
vi.mock("sonner", () => ({ toast: Object.assign(vi.fn(), { error: vi.fn() }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/kalendarz", useRouter: () => ({ refresh: vi.fn() }) }));

import { AskProvider } from "@/features/assistant/ask/ask-provider";
import { describePlace } from "@/features/assistant/ask/pick-place";
import { AskSwitch } from "@/features/assistant/ask/ask-switch";
import type { TodayBlock } from "@/features/today/status-model";
import { AgendaView } from "./agenda-view";
import { MonthGrid } from "./month-grid";
import type { Occurrence } from "./occurrences";
import { TimeGrid } from "./time-grid";

const BLOCK: Occurrence = {
  key: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d:2026-11-19",
  blockId: "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",
  date: "2026-11-19",
  startMin: 1110,
  durationMin: 90,
  title: "Praca głęboka",
  categoryId: null,
  note: null,
  remind: false,
  recurring: false,
  recurrence: null,
  modified: false,
};
const onSlotClick = vi.fn();
const onBlockClick = vi.fn();

function renderGrid() {
  render(
    <AskProvider>
      <main>
        <header data-ask-keep="">
          <AskSwitch />
        </header>
        <TimeGrid
          days={["2026-11-19", "2026-11-20"]}
          occurrences={[BLOCK]}
          categories={[]}
          statuses={new Map([[BLOCK.key, { key: BLOCK.key, status: "planned", tasksDone: 0, tasksTotal: 4 } as TodayBlock]])}
          clock="24"
          today="2026-11-19"
          nowMinutes={600}
          variant="week"
          onSlotClick={onSlotClick}
          onBlockClick={onBlockClick}
        />
      </main>
    </AskProvider>,
  );
}
const askOn = () =>
  act(async () => {
    fireEvent.keyDown(document, { key: "j", ctrlKey: true });
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
const block = () => screen.getByRole("button", { name: /^Praca głęboka/ });

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal("fetch", async () => new Response("{}", { status: 500 }));
});

describe("the grid in the ask mode", () => {
  it("without the mode a click opens the block", () => {
    renderGrid();
    fireEvent.click(block());
    expect(onBlockClick).toHaveBeenCalledOnce();
  });

  it("a click on a block does not open it, and a click on a free hour does not start a new one", async () => {
    renderGrid();
    await askOn();
    await act(async () => void fireEvent.click(block()));
    expect(onBlockClick).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Pytanie o: Praca głęboka" })).toBeInTheDocument();

    const free = document.querySelector('[data-ask="free"]')!;
    await act(async () => void fireEvent.click(free));
    expect(onSlotClick).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Pytanie o: Wolne" })).toBeInTheDocument();
  });

  it("a block says what it is and which number the agent knows it by", async () => {
    renderGrid();
    await askOn();
    const place = describePlace(block().closest("[data-ask]")!);
    expect(place).toMatchObject({ kind: "block", module: "calendar", label: "Praca głęboka", ref: "#0a1b2c3d" });
    expect(place.detail).toBe("czw. 19.11 18:30–20:00 · 0 z 4 zadań");
  });

  it("in the month and the agenda a click asks about the entry instead of opening it", async () => {
    const onEntryClick = vi.fn();
    const shared = {
      occurrences: [BLOCK],
      categories: [],
      statuses: new Map(),
      today: "2026-11-19",
      nowMinutes: 600,
      clock: "24" as const,
    };
    render(
      <AskProvider>
        <main>
          <AskSwitch />
          <MonthGrid {...shared} days={["2026-11-19"]} month0={10} onDayClick={onSlotClick} onEntryClick={onEntryClick} />
          <AgendaView
            {...shared}
            days={["2026-11-19"]}
            sport={[]}
            renewals={[]}
            tasks={[]}
            selectedKey={null}
            openRenewalKey={null}
            onBlockClick={onBlockClick}
            onRenewalClick={vi.fn()}
          />
        </main>
      </AskProvider>,
    );
    await askOn();
    const entries = document.querySelectorAll('[data-ask="block"]');
    expect(entries).toHaveLength(2);
    for (const entry of entries) {
      expect(describePlace(entry)).toMatchObject({ module: "calendar", label: "Praca głęboka", ref: "#0a1b2c3d" });
      await act(async () => void fireEvent.click(entry));
      expect(screen.getByRole("dialog", { name: "Pytanie o: Praca głęboka" })).toBeInTheDocument();
    }
    expect(onEntryClick).not.toHaveBeenCalled();
    expect(onBlockClick).not.toHaveBeenCalled();
    expect(onSlotClick).not.toHaveBeenCalled();
  });

  it("only hours that are still ahead are free", async () => {
    renderGrid();
    await askOn();
    const details = Array.from(document.querySelectorAll('[data-ask="free"]')).map((el) => el.getAttribute("data-ask-detail"));
    expect(details).not.toContain("czw. 19.11, 09:00");
    expect(details).toContain("czw. 19.11, 10:00");
    expect(details).toContain("pt. 20.11, 00:00");
  });
});
