import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  refresh: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
  openGymLog: vi.fn(),
  saveTemplate: vi.fn(),
  deleteTemplate: vi.fn(),
  showLimit: vi.fn(),
}));
// A stable router object (as in Next): effects depend on it
const router = { push: m.push, replace: m.replace, refresh: m.refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("@/features/plan/limits", () => ({ showLimit: m.showLimit }));
vi.mock("./gym-actions", () => ({ openGymLog: m.openGymLog }));
vi.mock("./actions", () => ({ saveTemplate: m.saveTemplate, deleteTemplate: m.deleteTemplate }));

import { askSport } from "./link-request";
import type { TemplatesData } from "./load-sport";
import { sportData, TEMPLATE_PUSH } from "./sport-test-data";
import { TemplatesList } from "./templates-list";

const LEGS = "c1000000-0000-4000-8000-000000000002";

// today = Tue 17.11.2026; Push has Thursday, "Nogi" Tuesday (today)
function templatesData(): TemplatesData {
  const s = sportData();
  return {
    today: s.today,
    profile: s.profile,
    exercises: s.exercises,
    templates: [
      { ...s.templates[0], last_used_at: "2026-11-12T15:00:00.000Z" },
      {
        id: LEGS,
        user_id: "u1",
        name: "Nogi",
        weekdays: [2],
        start_time: "17:00:00",
        last_used_at: null,
        created_at: null,
        plan_since: "2026-01-01",
        items: [
          {
            id: "ti9",
            user_id: "u1",
            template_id: LEGS,
            exercise_id: "e9",
            position: 1,
            sets_count: 4,
            reps_text: "5–6",
            rest_s: 180,
            exerciseName: "Przysiad ze sztangą",
          },
        ],
      },
    ],
  };
}

const undo = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
const row = (name: string) => screen.getByRole("row", { name: new RegExp(`^${name}`) });

beforeEach(() => {
  vi.clearAllMocks();
  m.openGymLog.mockResolvedValue({ ok: true, id: "nowa-sesja" });
  m.saveTemplate.mockResolvedValue({ ok: true, id: "kopia-id" });
  m.deleteTemplate.mockResolvedValue({ ok: true });
});

describe("TemplatesList", () => {
  it("search finds a template by exercise, without diacritics", async () => {
    render(<TemplatesList data={templatesData()} deleteId={null} />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj szablonu" }), "pRzYsIaD ze sztanga");
    expect(screen.getByRole("row", { name: /Nogi/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("searchbox", { name: "Szukaj szablonu" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj szablonu" }), "pompki");
    expect(screen.getByRole("row", { name: /Push/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Nogi/ })).not.toBeInTheDocument();
  });

  it("the tabs count templates with and without a day", async () => {
    const d = templatesData();
    d.templates[1] = { ...d.templates[1], weekdays: [] };
    render(<TemplatesList data={d} deleteId={null} />);
    expect(screen.getByRole("tab", { name: /^Wszystkie/ })).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: /^Z dniem/ })).toHaveTextContent("1");
    await userEvent.click(screen.getByRole("tab", { name: /^Bez dnia/ }));
    expect(screen.getByRole("row", { name: /Nogi/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
  });

  it("deleting a template and \"Cofnij\" restores it without a server call", async () => {
    render(<TemplatesList data={templatesData()} deleteId={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Opcje: Push" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Usuń szablon" }));
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    expect(m.toast.mock.calls.at(-1)![0]).toBe("Usunięto szablon „Push”");
    await undo();
    expect(screen.getByRole("row", { name: /Push/ })).toBeInTheDocument();
    expect(m.deleteTemplate).not.toHaveBeenCalled();
  });

  it("`?usun=` hides the template, clears the address once and \"Cofnij\" restores it", async () => {
    askSport(`usun:${TEMPLATE_PUSH}`);
    const { rerender } = render(<TemplatesList data={templatesData()} deleteId={TEMPLATE_PUSH} />);
    await waitFor(() => expect(m.toast).toHaveBeenCalledTimes(1));
    expect(m.toast.mock.calls[0][0]).toBe("Usunięto szablon „Push”");
    expect(m.replace).toHaveBeenCalledTimes(1);
    expect(m.replace).toHaveBeenCalledWith("/sport/szablony", { scroll: false });
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    // The router replaced the address, so the page gets deleteId = null
    rerender(<TemplatesList data={templatesData()} deleteId={null} />);
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    await undo();
    expect(screen.getByRole("row", { name: /Push/ })).toBeInTheDocument();
    expect(m.deleteTemplate).not.toHaveBeenCalled();
  });

  it("\"Duplikuj\" creates a template without days, with copied exercises, and has \"Cofnij\"", async () => {
    render(<TemplatesList data={templatesData()} deleteId={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Opcje: Push" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Duplikuj" }));
    await waitFor(() => expect(m.saveTemplate).toHaveBeenCalledTimes(1));
    expect(m.saveTemplate).toHaveBeenCalledWith({
      name: "Push (kopia)",
      weekdays: [],
      startTime: "15:00",
      items: [
        { exerciseName: "Wyciskanie na ławce", setsCount: 4, repsText: "5", restS: 120 },
        { exerciseName: "Pompki na poręczach", setsCount: 3, repsText: "8–10", restS: 90 },
      ],
    });
    await waitFor(() => expect(m.toast).toHaveBeenCalled());
    await undo();
    expect(m.deleteTemplate).toHaveBeenCalledWith("kopia-id");
  });

  it("\"Duplikuj\" shortens the name to 60 characters and shows the limit dialog at the plan limit", async () => {
    const d = templatesData();
    d.templates[0] = { ...d.templates[0], name: "x".repeat(60) };
    m.saveTemplate.mockResolvedValue({ ok: false, message: "Masz już 3 z 3 szablonów", limit: "templates" });
    render(<TemplatesList data={d} deleteId={null} />);
    await userEvent.click(screen.getByRole("button", { name: `Opcje: ${"x".repeat(60)}` }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Duplikuj" }));
    await waitFor(() => expect(m.saveTemplate).toHaveBeenCalled());
    expect(m.saveTemplate.mock.calls[0][0].name).toBe(`${"x".repeat(52)} (kopia)`);
    await waitFor(() => expect(m.showLimit).toHaveBeenCalled());
    expect(m.toast).not.toHaveBeenCalled();
  });

  it("\"Zapisz trening\" on a template day opens the log of today's occurrence", async () => {
    render(<TemplatesList data={templatesData()} deleteId={null} />);
    await userEvent.click(within(row("Nogi")).getByRole("button", { name: "Zapisz trening" }));
    expect(m.openGymLog).toHaveBeenCalledWith({ date: "2026-11-17", templateId: LEGS, occurrenceDate: "2026-11-17" });
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/sport/trening/nowa-sesja"));
  });

  it("\"Zapisz trening\" on another day opens a regular log from the template", async () => {
    render(<TemplatesList data={templatesData()} deleteId={null} />);
    await userEvent.click(within(row("Push")).getByRole("button", { name: "Zapisz trening" }));
    expect(m.openGymLog).toHaveBeenLastCalledWith({ date: "2026-11-17", templateId: TEMPLATE_PUSH });
  });

  it("a log error shows a toast and stays on the list", async () => {
    m.openGymLog.mockResolvedValue({ ok: false, message: "Błąd" });
    render(<TemplatesList data={templatesData()} deleteId={null} />);
    await userEvent.click(within(row("Push")).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Błąd"));
    expect(m.push).not.toHaveBeenCalled();
  });

  it("without templates there is an empty screen with \"Nowy szablon\"", () => {
    render(<TemplatesList data={{ ...templatesData(), templates: [] }} deleteId={null} />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Nowy szablon" })[0]).toHaveAttribute("href", "/sport/szablony/nowy");
    expect(screen.getByText("Nie masz jeszcze szablonów")).toBeInTheDocument();
  });
});
