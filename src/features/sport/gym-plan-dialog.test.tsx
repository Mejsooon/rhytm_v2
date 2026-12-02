import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { planGymSession } = vi.hoisted(() => ({ planGymSession: vi.fn() }));
vi.mock("./actions", () => ({ planGymSession }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { GymPlanDialog } from "./gym-plan-dialog";
import type { SportItem } from "./model";
import { daneSportu, SZABLON_PUSH } from "./sport-test-data";

const onClose = vi.fn();
const onStartNow = vi.fn();

function pokaz(props: Partial<Parameters<typeof GymPlanDialog>[0]> = {}) {
  render(
    <GymPlanDialog
      templates={daneSportu().templates}
      today="2026-11-17"
      clock="24"
      weekStart="mon"
      date="2026-11-17"
      start="17:30"
      onClose={onClose}
      onStartNow={onStartNow}
      onDelete={vi.fn()}
      {...props}
    />,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  planGymSession.mockResolvedValue({ ok: true });
});

describe("GymPlanDialog na telefonie (MNGymPlan, MNGymPlanEdit)", () => {
  beforeEach(() => {
    window.matchMedia = vi.fn().mockReturnValue({ matches: true }) as unknown as typeof window.matchMedia;
  });
  afterEach(() => {
    delete (window as { matchMedia?: unknown }).matchMedia;
  });

  it("nowy plan: czipy szablonów, pasek dni tygodnia i przycisk z nazwą i datą", async () => {
    const user = userEvent.setup();
    pokaz();
    expect(screen.getByRole("dialog", { name: "Zaplanuj trening" })).toBeInTheDocument();
    const dni = screen.getByRole("group", { name: "Dzień" });
    expect(within(dni).getAllByRole("button").map((b) => b.textContent)).toEqual(["pn16", "wt17", "śr18", "cz19", "pt20", "sb21", "nd22"]);
    expect(within(dni).getByRole("button", { name: "wt 17" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("radio", { name: "Push" }));
    await user.click(within(dni).getByRole("button", { name: "cz 19" }));
    await user.click(screen.getByRole("button", { name: "Zaplanuj Push · cz 19.11" }));
    expect(planGymSession).toHaveBeenCalledWith(expect.objectContaining({ templateId: SZABLON_PUSH, date: "2026-11-19" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("dziś: „Rozpocznij teraz” jako drugi przycisk", async () => {
    const user = userEvent.setup();
    pokaz({ now: "17:05" });
    await user.click(screen.getByRole("button", { name: "Rozpocznij teraz" }));
    expect(onStartNow).toHaveBeenCalledWith({ date: "2026-11-17", start: "17:05", templateId: undefined });
  });

  it("zmiana terminu: tytuł „Zmień termin”, karta „było:” i „Przenieś na …”", async () => {
    const item = {
      key: `t:${SZABLON_PUSH}:2026-11-19`,
      kind: "gym",
      sessionId: null,
      templateId: SZABLON_PUSH,
      date: "2026-11-19",
      startMin: 17 * 60 + 30,
      durationMin: 60,
      title: "Push",
      planned: true,
      showInCalendar: true,
    } as SportItem;
    const user = userEvent.setup();
    pokaz({ item });
    expect(screen.getByRole("dialog", { name: "Zmień termin" })).toBeInTheDocument();
    expect(screen.getByText("było: cz 19.11 · 17:30–18:30")).toBeInTheDocument();
    await user.click(within(screen.getByRole("group", { name: "Nowy dzień" })).getByRole("button", { name: "pt 20" }));
    await user.click(screen.getByRole("button", { name: "Przenieś na pt 20.11, 17:30" }));
    expect(planGymSession).toHaveBeenCalledWith(expect.objectContaining({ originalDate: "2026-11-19", date: "2026-11-20", start: "17:30", end: "18:30" }));
  });
});

describe("GymPlanDialog", () => {
  it("nowy plan: tytuł z makiety i czas trwania pod długością", async () => {
    const user = userEvent.setup();
    pokaz();
    expect(screen.getByRole("dialog", { name: "Zaplanuj trening na siłowni" })).toBeVisible();
    expect(screen.getByText("Czas trwania: 1 h")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "45 min" }));
    expect(screen.getByText("Czas trwania: 45 min")).toBeInTheDocument();
  });

  it("zmiana terminu: podtytuł z dniem i godzinami", () => {
    const item = {
      key: "s:1",
      kind: "gym",
      title: "Pull",
      date: "2026-12-03",
      startMin: 18 * 60,
      durationMin: 60,
      sessionId: "s1",
      templateId: null,
      planned: true,
      showInCalendar: true,
    } as unknown as SportItem;
    pokaz({ item });
    expect(screen.getByText("Pull · zaplanowany na 03.12 · 18:00–19:00")).toBeInTheDocument();
  });

  it("jutro, 90 min → zapis z końcem; „Rozpocznij teraz” znika poza dzisiejszym dniem", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Jutro" }));
    expect(screen.queryByRole("button", { name: "Rozpocznij teraz" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "90 min" }));
    await user.click(screen.getAllByRole("button", { name: "Zaplanuj" }).at(-1)!);
    expect(planGymSession).toHaveBeenCalledWith({
      sessionId: undefined,
      templateId: undefined,
      originalDate: undefined,
      date: "2026-11-18",
      start: "17:30",
      end: "19:00",
      showInCalendar: true,
    });
    expect(onClose).toHaveBeenCalled();
  });

  it("zmiana terminu wystąpienia szablonu zapamiętuje jego dzień", async () => {
    const item = {
      key: `t:${SZABLON_PUSH}:2026-11-19`,
      kind: "gym",
      sessionId: null,
      templateId: SZABLON_PUSH,
      date: "2026-11-19",
      startMin: 17 * 60,
      durationMin: 60,
      title: "Push",
      planned: true,
      showInCalendar: true,
    } as SportItem;
    const user = userEvent.setup();
    pokaz({ item });
    expect(screen.getByRole("radio", { name: /^Push/ })).toHaveAttribute("aria-checked", "true");
    await user.click(screen.getByRole("radio", { name: "Jutro" }));
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(planGymSession).toHaveBeenCalledWith(
      expect.objectContaining({ templateId: SZABLON_PUSH, originalDate: "2026-11-19", date: "2026-11-18" }),
    );
    expect(planGymSession.mock.calls[0][0]).not.toHaveProperty("newTemplateId");
  });

  it("zmiana treningu na „Pusty” przy zmianie terminu wysyła newTemplateId: null i nie rusza godzin", async () => {
    const item = {
      key: "s:b1",
      kind: "gym",
      sessionId: "b1",
      templateId: SZABLON_PUSH,
      date: "2026-11-19",
      startMin: 18 * 60,
      durationMin: 60,
      title: "Push",
      planned: true,
      showInCalendar: true,
    } as SportItem;
    const user = userEvent.setup();
    pokaz({ item });
    await user.click(screen.getByRole("radio", { name: /^Pusty/ }));
    await user.click(screen.getByRole("button", { name: "Zapisz zmiany" }));
    expect(planGymSession).toHaveBeenCalledWith(
      expect.objectContaining({ sessionId: "b1", newTemplateId: null, start: "18:00", end: "19:00" }),
    );
  });
});
