import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, actions } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  actions: { changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => actions);
vi.mock("./area-actions", () => ({}));

import type { Project } from "./model";
import { ProjectView } from "./project-view";
import { PROJECTS, projectsData, makeProject, makeTasks, makeTask } from "./test-data";

const UNDO = { id: "u" };
beforeEach(() => {
  vi.resetAllMocks();
  actions.changeProject.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "2026-11-17T15:00:00+00:00" });
  actions.undoProject.mockResolvedValue({ ok: true });
  actions.loadProjectBusy.mockResolvedValue({ ok: true, busy: [] });
});

const V3 = PROJECTS[0];
const view = (p: Project) => <ProjectView data={projectsData({ projects: [p] })} />;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const card = (name: RegExp) => within(screen.getByRole("region", { name }));

describe("Dates", () => {
  it("a project without dates, milestones and tasks renders, and \"Edytuj\" next to the missing axis opens the dialog", async () => {
    const user = userEvent.setup();
    const { container } = render(view(makeProject({ title: "Sieci" })));
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined|null/);
    expect(screen.queryByRole("img", { name: /Oś projektu/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Spalanie/ })).not.toBeInTheDocument();

    await user.click(card(/Kamienie milowe/).getByRole("button", { name: "Edytuj" }));
    expect(screen.getByRole("dialog", { name: "Edytuj projekt" })).toBeInTheDocument();
  });

  it.each([
    ...PROJECTS,
    makeProject({ title: "jeden dzień", start: "2026-11-17", due: "2026-11-17", tasks: makeTasks(2) }),
    makeProject({ title: "po terminie", start: "2026-10-01", due: "2026-11-10", tasks: [...makeTasks(3), ...makeTasks(2, { doneOn: "2026-11-12" })] }),
    makeProject({ title: "bez zadań", start: "2026-11-01", due: "2026-12-01" }),
    makeProject({ title: "termin przed startem", start: "2026-12-01", due: "2026-11-01", tasks: makeTasks(1) }),
    makeProject({ title: "termin przed startem, kamień po nim", start: "2026-11-19", due: "2026-11-18", milestones: [{ id: "k", name: "Kamień", from: "2026-12-01", to: "2026-12-10" }], tasks: makeTasks(1) }),
    makeProject({ title: "oddany bez daty", status: "done", start: "2026-09-01", due: "2026-10-01", tasks: makeTasks(1) }),
  ])("\"$title\" has no broken numbers", (p) => {
    const { container } = render(view(p));
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined|null/);
  });

  it("a finished project whose axis has already passed has no \"dziś\" on it, and the chart ends at \"oddany\"", () => {
    render(view(PROJECTS.find((p) => p.id === "v2")!));
    expect(within(screen.getByRole("img", { name: /Oś projektu/ })).queryByText(/dziś/)).not.toBeInTheDocument();
    const chart = within(screen.getByRole("img", { name: /Spalanie/ }));
    expect(chart.getByText("oddany")).toBeInTheDocument();
    expect(chart.queryByText("dziś")).not.toBeInTheDocument();
  });
});

describe("Repository", () => {
  const repo = (r: string) => {
    render(view(makeProject({ repo: r })));
    return screen.queryByRole("link", { name: r });
  };
  it.each(["javascript:alert(1)", "rhytm-v3", "Mejsooon/sieci-lab", "//evil.com", "data:text/html,x.pl", "http://", "https://github.com/a b", "next.js", "app.py", "notatki.md"])("\"%s\" is plain text", (r) => {
    expect(repo(r)).toBeNull();
    expect(screen.getByText(r)).toBeInTheDocument();
  });
  it.each([
    ["framer.com/fanaberia", "https://framer.com/fanaberia"],
    ["https://github.com/a/b", "https://github.com/a/b"],
    ["github.com/a/next.js", "https://github.com/a/next.js"],
  ])("\"%s\" is a link", (r, href) => {
    const link = repo(r);
    expect(link).toHaveAttribute("href", href);
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});

describe("Finish project", () => {
  const ready = makeProject({ id: "g", title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: makeTasks(2, { doneOn: "2026-11-16" }) });

  it("without blocks finishes right away, and undo reverts it", async () => {
    const user = userEvent.setup();
    render(view(ready));
    await user.click(button("Zakończ projekt"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Zakończono „Sieci” · 2/2", expect.anything()));
    expect(actions.changeProject).toHaveBeenCalledExactlyOnceWith("g", { kind: "status", to: "done", leave: { closeOpen: false, removeCalendar: false } }, ready.updatedAt);

    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(actions.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("with a calendar block asks first", async () => {
    const user = userEvent.setup();
    render(view({ ...ready, future: [V3.future[2]] }));
    await user.click(button("Zakończ projekt"));
    expect(actions.changeProject).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("dialog", { name: "Zakończyć „Sieci”?" })).getByRole("button", { name: "Zakończ projekt" }));
    await waitFor(() => expect(actions.changeProject).toHaveBeenCalledOnce());
  });

  it("is not there as long as something is open", () => {
    render(view({ ...ready, tasks: [...ready.tasks, makeTask()] }));
    expect(screen.queryByRole("button", { name: "Zakończ projekt" })).not.toBeInTheDocument();
  });
});

it("milestones with the same first word have full names on the axis and in \"Postęp\"", () => {
  const milestones = V3.milestones.map((m, i) => ({ ...m, name: `Etap ${i + 1}` }));
  render(view({ ...V3, milestones }));
  const axis = within(screen.getByRole("img", { name: /Oś projektu/ }));
  expect(axis.getByText("Etap 1")).toBeInTheDocument();
  expect(axis.getByText("Etap 2")).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Postęp" })).toHaveTextContent("Etap 1 6/8");
});

describe("Milestone filter", () => {
  it("clicking a milestone filters the tasks, a second click clears the filter, and a deleted milestone does not leave it on", async () => {
    const user = userEvent.setup();
    const { rerender } = render(view(V3));
    const footer = (text: RegExp) => expect(card(/Zadania/).getByText(text)).toBeInTheDocument();
    footer(/wszystkie kamienie · 14\/24 zrobione/);

    await user.click(button("Filtruj zadania: Komponenty w kodzie"));
    footer(/Komponenty w kodzie · 6\/9 zrobione/);
    expect(card(/Zadania/).getByRole("radio", { name: "Komponenty" })).toBeChecked();
    await user.click(button("Filtruj zadania: Komponenty w kodzie"));
    footer(/wszystkie kamienie · 14\/24/);

    await user.click(card(/Zadania/).getByRole("radio", { name: "Telefon" }));
    footer(/Telefon i wydanie · 2\/7/);
    rerender(view({ ...V3, milestones: V3.milestones.slice(0, 2), tasks: V3.tasks.filter((t) => t.milestoneId !== "m3") }));
    footer(/wszystkie kamienie · 12\/17/);
  });
});

it("\"Zaplanuj blok\" leads to the calendar with the project only when the calendar accepts it", () => {
  const { rerender } = render(view(V3));
  expect(screen.getByRole("link", { name: "Zaplanuj blok" })).toHaveAttribute("href", "/kalendarz?projekt=v3");
  rerender(view({ ...V3, status: "hold" }));
  expect(screen.queryByRole("link", { name: "Zaplanuj blok" })).not.toBeInTheDocument();
});

it("the date and hour of a block in the readout are whole: \"15.12\" and \"09:00\"", () => {
  render(view(V3));
  expect(screen.getByRole("group", { name: "Termin" })).toHaveTextContent("15.12za 28 dni");
  expect(screen.getByRole("group", { name: "Następny blok" })).toHaveTextContent("09:00jutro");
});
