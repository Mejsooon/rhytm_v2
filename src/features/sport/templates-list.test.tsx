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
// Stały obiekt routera (jak w Next): efekty zależą od niego
const router = { push: m.push, replace: m.replace, refresh: m.refresh };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast: m.toast }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("@/features/plan/limits", () => ({ showLimit: m.showLimit }));
vi.mock("./gym-actions", () => ({ openGymLog: m.openGymLog }));
vi.mock("./actions", () => ({ saveTemplate: m.saveTemplate, deleteTemplate: m.deleteTemplate }));

import type { TemplatesData } from "./load-sport";
import { sportData, TEMPLATE_PUSH } from "./sport-test-data";
import { TemplatesList } from "./templates-list";

const NOGI = "c1000000-0000-4000-8000-000000000002";

// dziś = wt. 17.11.2026; Push ma czwartek, Nogi wtorek (dziś)
function dane(): TemplatesData {
  const s = sportData();
  return {
    today: s.today,
    profile: s.profile,
    exercises: s.exercises,
    templates: [
      { ...s.templates[0], last_used_at: "2026-11-12T15:00:00.000Z" },
      {
        id: NOGI,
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
            template_id: NOGI,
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

// „Cofnij” z ostatniego toastu
const cofnij = () => act(async () => m.toast.mock.calls.at(-1)![1].action.onClick());
const wiersz = (nazwa: string) => screen.getByRole("row", { name: new RegExp(`^${nazwa}`) });

beforeEach(() => {
  vi.clearAllMocks();
  m.openGymLog.mockResolvedValue({ ok: true, id: "nowa-sesja" });
  m.saveTemplate.mockResolvedValue({ ok: true, id: "kopia-id" });
  m.deleteTemplate.mockResolvedValue({ ok: true });
});

describe("TemplatesList", () => {
  it("szukanie znajduje szablon po ćwiczeniu, bez ogonków", async () => {
    render(<TemplatesList data={dane()} deleteId={null} />);
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj szablonu" }), "pRzYsIaD ze sztanga");
    expect(screen.getByRole("row", { name: /Nogi/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    await userEvent.clear(screen.getByRole("searchbox", { name: "Szukaj szablonu" }));
    await userEvent.type(screen.getByRole("searchbox", { name: "Szukaj szablonu" }), "pompki");
    expect(screen.getByRole("row", { name: /Push/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Nogi/ })).not.toBeInTheDocument();
  });

  it("zakładki liczą szablony z dniem i bez", async () => {
    const d = dane();
    d.templates[1] = { ...d.templates[1], weekdays: [] };
    render(<TemplatesList data={d} deleteId={null} />);
    expect(screen.getByRole("tab", { name: /^Wszystkie/ })).toHaveTextContent("2");
    expect(screen.getByRole("tab", { name: /^Z dniem/ })).toHaveTextContent("1");
    await userEvent.click(screen.getByRole("tab", { name: /^Bez dnia/ }));
    expect(screen.getByRole("row", { name: /Nogi/ })).toBeInTheDocument();
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
  });

  it("usunięcie szablonu i Cofnij przywraca go bez wołania serwera", async () => {
    render(<TemplatesList data={dane()} deleteId={null} />);
    await userEvent.click(screen.getByRole("button", { name: "Opcje: Push" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Usuń szablon" }));
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    expect(m.toast.mock.calls.at(-1)![0]).toBe("Usunięto szablon „Push”");
    await cofnij();
    expect(screen.getByRole("row", { name: /Push/ })).toBeInTheDocument();
    expect(m.deleteTemplate).not.toHaveBeenCalled();
  });

  it("?usun= chowa szablon, czyści adres raz i Cofnij go przywraca", async () => {
    const { rerender } = render(<TemplatesList data={dane()} deleteId={TEMPLATE_PUSH} />);
    await waitFor(() => expect(m.toast).toHaveBeenCalledTimes(1));
    expect(m.toast.mock.calls[0][0]).toBe("Usunięto szablon „Push”");
    expect(m.replace).toHaveBeenCalledTimes(1);
    expect(m.replace).toHaveBeenCalledWith("/sport/szablony", { scroll: false });
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    // Router podmienił adres, więc strona dostaje deleteId = null
    rerender(<TemplatesList data={dane()} deleteId={null} />);
    expect(screen.queryByRole("row", { name: /Push/ })).not.toBeInTheDocument();
    await cofnij();
    expect(screen.getByRole("row", { name: /Push/ })).toBeInTheDocument();
    expect(m.deleteTemplate).not.toHaveBeenCalled();
  });

  it("Duplikuj tworzy szablon bez dni, z kopią ćwiczeń, i ma Cofnij", async () => {
    render(<TemplatesList data={dane()} deleteId={null} />);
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
    await cofnij();
    expect(m.deleteTemplate).toHaveBeenCalledWith("kopia-id");
  });

  it("Duplikuj skraca nazwę do 60 znaków i przy limicie planu pokazuje okno limitu", async () => {
    const d = dane();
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

  it("Zapisz trening w dniu szablonu otwiera wpis z dzisiejszego wystąpienia", async () => {
    render(<TemplatesList data={dane()} deleteId={null} />);
    await userEvent.click(within(wiersz("Nogi")).getByRole("button", { name: "Zapisz trening" }));
    expect(m.openGymLog).toHaveBeenCalledWith({ date: "2026-11-17", templateId: NOGI, occurrenceDate: "2026-11-17" });
    await waitFor(() => expect(m.push).toHaveBeenCalledWith("/sport/trening/nowa-sesja"));
  });

  it("Zapisz trening w innym dniu niż dni szablonu otwiera zwykły wpis z szablonu", async () => {
    render(<TemplatesList data={dane()} deleteId={null} />);
    await userEvent.click(within(wiersz("Push")).getByRole("button", { name: "Zapisz trening" }));
    expect(m.openGymLog).toHaveBeenLastCalledWith({ date: "2026-11-17", templateId: TEMPLATE_PUSH });
  });

  it("błąd wpisu pokazuje toast i zostaje na liście", async () => {
    m.openGymLog.mockResolvedValue({ ok: false, message: "Błąd" });
    render(<TemplatesList data={dane()} deleteId={null} />);
    await userEvent.click(within(wiersz("Push")).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(m.toast.error).toHaveBeenCalledWith("Błąd"));
    expect(m.push).not.toHaveBeenCalled();
  });

  it("bez szablonów jest pusty ekran z „Nowy szablon”", () => {
    render(<TemplatesList data={{ ...dane(), templates: [] }} deleteId={null} />);
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link", { name: "Nowy szablon" })[0]).toHaveAttribute("href", "/sport/szablony/nowy");
    expect(screen.getByText("Nie masz jeszcze szablonów")).toBeInTheDocument();
  });
});
