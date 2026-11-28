import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { setHabitArchived, push, toastOk } = vi.hoisted(() => ({ setHabitArchived: vi.fn(), push: vi.fn(), toastOk: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: toastOk, error: vi.fn() } }));
vi.mock("./actions", () => ({ setHabitArchived, deleteHabit: vi.fn(), deleteHabitNote: vi.fn(), saveHabitNote: vi.fn(), setHabitCheck: vi.fn(), updateHabit: vi.fn(), createHabit: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push, replace: vi.fn() }) }));

import type { HabitDetailData } from "./load-habits";
import { MHabitDetail } from "./mobile/m-habit-detail";
import { HabitsView } from "./habits-view";
import { MHabits } from "./mobile/m-habits";

const nawyk = {
  id: "h1",
  name: "Woda",
  remindAt: null,
  showOnToday: true,
  createdAt: "2026-11-01T10:00:00Z",
  schedules: [{ validFrom: "2026-11-01", type: "daily" as const, weekdays: [], timesPerWeek: null }],
};
const dane = { habits: [nawyk], checks: [], notes: [], progress: [], sleepLogs: [], today: "2026-11-17", weekStart: "mon", clock: "24", sleepGoalMin: 480 };

beforeEach(() => {
  vi.clearAllMocks();
  setHabitArchived.mockResolvedValue({ ok: true });
});

describe("archiwum nawyków na telefonie", () => {
  const lista = (wArchiwum: number) =>
    render(<MHabits data={dane as never} checks={new Map()} wArchiwum={wArchiwum} initialTab={null} onToggle={vi.fn()} onNewHabit={vi.fn()} onNewSleep={vi.fn()} />);

  it("„Archiwum” w nagłówku tylko, gdy coś w nim jest", () => {
    const { unmount } = lista(2);
    expect(screen.getByRole("link", { name: "Archiwum" })).toHaveAttribute("href", "/nawyki/archiwum");
    unmount();
    lista(0);
    expect(screen.queryByRole("link", { name: "Archiwum" })).not.toBeInTheDocument();
  });

  it("„Archiwizuj nawyk” w szczegółach archiwizuje i wraca na listę", async () => {
    render(<MHabitDetail data={dane as unknown as HabitDetailData} />);
    await userEvent.click(screen.getByRole("button", { name: "Archiwizuj nawyk" }));
    expect(setHabitArchived).toHaveBeenCalledWith("h1", true);
    expect(push).toHaveBeenCalledWith("/nawyki");
  });
});

describe("nowe konto na telefonie (CMHabitsEmpty)", () => {
  it("pokazuje opis, „Zapisz sen” i „Co tu zobaczysz” także w układzie telefonu", () => {
    render(<HabitsView data={{ ...dane, habits: [] } as never} initialTab={null} openOnLoad={null} />);
    const telefon = within(screen.getByTestId("m-nawyki"));
    expect(telefon.getByRole("heading", { name: "Dodaj pierwszy nawyk albo wpis snu" })).toBeInTheDocument();
    expect(telefon.getByRole("region", { name: "Co tu zobaczysz" })).toBeInTheDocument();
    expect(telefon.getByRole("button", { name: "Zapisz sen" })).toBeInTheDocument();
  });
});

describe("archiwizacja na telefonie — podwójne stuknięcie i przywrócenie", () => {
  it("drugie stuknięcie nie wysyła drugiego zapisu", async () => {
    setHabitArchived.mockReturnValue(new Promise(() => {}));
    render(<MHabitDetail data={dane as unknown as HabitDetailData} />);
    await userEvent.dblClick(screen.getByRole("button", { name: "Archiwizuj nawyk" }));
    expect(setHabitArchived).toHaveBeenCalledTimes(1);
  });

  it("przywrócenie daje komunikat", async () => {
    const stary = { ...nawyk, schedules: [...nawyk.schedules, { validFrom: "2026-11-10", type: "paused" as const, weekdays: [], timesPerWeek: null }] };
    render(<MHabitDetail data={{ ...dane, habits: [stary] } as unknown as HabitDetailData} />);
    await userEvent.click(screen.getByRole("button", { name: "Przywróć nawyk" }));
    expect(setHabitArchived).toHaveBeenCalledWith("h1", false);
    expect(toastOk).toHaveBeenCalledWith("Przywrócono „Woda” — jest znów na liście nawyków.");
  });
});
