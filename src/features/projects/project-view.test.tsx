import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => akcje);
vi.mock("./area-actions", () => ({}));

import type { Project } from "./model";
import { ProjectView } from "./project-view";
import { PROJEKTY, projectsData, projekt, zadania, zadanie } from "./test-data";

const UNDO = { id: "u" };
beforeEach(() => {
  vi.resetAllMocks();
  akcje.changeProject.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "2026-11-17T15:00:00+00:00" });
  akcje.undoProject.mockResolvedValue({ ok: true });
  akcje.loadProjectBusy.mockResolvedValue({ ok: true, busy: [] });
});

const V3 = PROJEKTY[0];
const ekran = (p: Project) => <ProjectView data={projectsData({ projects: [p] })} />;
const przycisk = (nazwa: string | RegExp) => screen.getByRole("button", { name: nazwa });
const karta = (nazwa: RegExp) => within(screen.getByRole("region", { name: nazwa }));

describe("Daty", () => {
  it("projekt bez dat, kamieni i zadań się renderuje, a „Edytuj” przy brakującej osi otwiera okno", async () => {
    const user = userEvent.setup();
    const { container } = render(ekran(projekt({ title: "Sieci" })));
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined|null/);
    expect(screen.queryByRole("img", { name: /Oś projektu/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Spalanie/ })).not.toBeInTheDocument();

    await user.click(karta(/Kamienie milowe/).getByRole("button", { name: "Edytuj" }));
    expect(screen.getByRole("dialog", { name: "Edytuj projekt" })).toBeInTheDocument();
  });

  it.each([
    ...PROJEKTY,
    projekt({ title: "jeden dzień", start: "2026-11-17", due: "2026-11-17", tasks: zadania(2) }),
    projekt({ title: "po terminie", start: "2026-10-01", due: "2026-11-10", tasks: [...zadania(3), ...zadania(2, { doneOn: "2026-11-12" })] }),
    projekt({ title: "bez zadań", start: "2026-11-01", due: "2026-12-01" }),
    projekt({ title: "termin przed startem", start: "2026-12-01", due: "2026-11-01", tasks: zadania(1) }),
    projekt({ title: "termin przed startem, kamień po nim", start: "2026-11-19", due: "2026-11-18", milestones: [{ id: "k", name: "Kamień", from: "2026-12-01", to: "2026-12-10" }], tasks: zadania(1) }),
    projekt({ title: "oddany bez daty", status: "done", start: "2026-09-01", due: "2026-10-01", tasks: zadania(1) }),
  ])("„$title” nie ma zepsutych liczb", (p) => {
    const { container } = render(ekran(p));
    expect(container.innerHTML).not.toMatch(/NaN|Infinity|undefined|null/);
  });

  it("oddany projekt, którego oś już minęła, nie ma na niej „dziś”, a wykres kończy się na „oddany”", () => {
    render(ekran(PROJEKTY.find((p) => p.id === "v2")!));
    expect(within(screen.getByRole("img", { name: /Oś projektu/ })).queryByText(/dziś/)).not.toBeInTheDocument();
    const wykres = within(screen.getByRole("img", { name: /Spalanie/ }));
    expect(wykres.getByText("oddany")).toBeInTheDocument();
    expect(wykres.queryByText("dziś")).not.toBeInTheDocument();
  });
});

describe("Repozytorium", () => {
  const repo = (r: string) => {
    render(ekran(projekt({ repo: r })));
    return screen.queryByRole("link", { name: r });
  };
  it.each(["javascript:alert(1)", "rhytm-v3", "Mejsooon/sieci-lab", "//evil.com", "data:text/html,x.pl", "http://", "https://github.com/a b", "next.js", "app.py", "notatki.md"])("„%s” to zwykły tekst", (r) => {
    expect(repo(r)).toBeNull();
    expect(screen.getByText(r)).toBeInTheDocument();
  });
  it.each([
    ["framer.com/fanaberia", "https://framer.com/fanaberia"],
    ["https://github.com/a/b", "https://github.com/a/b"],
    ["github.com/a/next.js", "https://github.com/a/next.js"],
  ])("„%s” to link", (r, href) => {
    const link = repo(r);
    expect(link).toHaveAttribute("href", href);
    expect(link).toHaveAttribute("rel", "noopener noreferrer");
  });
});

describe("Zakończ projekt", () => {
  const gotowy = projekt({ id: "g", title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: zadania(2, { doneOn: "2026-11-16" }) });

  it("bez bloków kończy od razu, a „Cofnij” to oddaje", async () => {
    const user = userEvent.setup();
    render(ekran(gotowy));
    await user.click(przycisk("Zakończ projekt"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(toast).toHaveBeenCalledWith("Zakończono „Sieci” · 2/2", expect.anything()));
    expect(akcje.changeProject).toHaveBeenCalledExactlyOnceWith("g", { kind: "status", to: "done", leave: { closeOpen: false, removeCalendar: false } }, gotowy.updatedAt);

    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("z blokiem z Kalendarza najpierw pyta", async () => {
    const user = userEvent.setup();
    render(ekran({ ...gotowy, future: [V3.future[2]] }));
    await user.click(przycisk("Zakończ projekt"));
    expect(akcje.changeProject).not.toHaveBeenCalled();
    await user.click(within(screen.getByRole("dialog", { name: "Zakończyć „Sieci”?" })).getByRole("button", { name: "Zakończ projekt" }));
    await waitFor(() => expect(akcje.changeProject).toHaveBeenCalledOnce());
  });

  it("nie ma go, dopóki coś jest otwarte", () => {
    render(ekran({ ...gotowy, tasks: [...gotowy.tasks, zadanie()] }));
    expect(screen.queryByRole("button", { name: "Zakończ projekt" })).not.toBeInTheDocument();
  });
});

it("kamienie o tym samym pierwszym słowie mają całe nazwy na osi i w „Postępie”", () => {
  const milestones = V3.milestones.map((m, i) => ({ ...m, name: `Etap ${i + 1}` }));
  render(ekran({ ...V3, milestones }));
  const os = within(screen.getByRole("img", { name: /Oś projektu/ }));
  expect(os.getByText("Etap 1")).toBeInTheDocument();
  expect(os.getByText("Etap 2")).toBeInTheDocument();
  expect(screen.getByRole("group", { name: "Postęp" })).toHaveTextContent("Etap 1 6/8");
});

describe("Filtr kamienia", () => {
  it("kliknięcie kamienia filtruje zadania, drugie zdejmuje filtr, a usunięty kamień go nie zostawia", async () => {
    const user = userEvent.setup();
    const { rerender } = render(ekran(V3));
    const stopka = (tekst: RegExp) => expect(karta(/Zadania/).getByText(tekst)).toBeInTheDocument();
    stopka(/wszystkie kamienie · 14\/24 zrobione/);

    await user.click(przycisk("Filtruj zadania: Komponenty w kodzie"));
    stopka(/Komponenty w kodzie · 6\/9 zrobione/);
    expect(karta(/Zadania/).getByRole("radio", { name: "Komponenty" })).toBeChecked();
    await user.click(przycisk("Filtruj zadania: Komponenty w kodzie"));
    stopka(/wszystkie kamienie · 14\/24/);

    await user.click(karta(/Zadania/).getByRole("radio", { name: "Telefon" }));
    stopka(/Telefon i wydanie · 2\/7/);
    rerender(ekran({ ...V3, milestones: V3.milestones.slice(0, 2), tasks: V3.tasks.filter((t) => t.milestoneId !== "m3") }));
    stopka(/wszystkie kamienie · 12\/17/);
  });
});

it("„Zaplanuj blok” prowadzi do Kalendarza z projektem tylko wtedy, gdy Kalendarz przyjmie ten projekt", () => {
  const { rerender } = render(ekran(V3));
  expect(screen.getByRole("link", { name: "Zaplanuj blok" })).toHaveAttribute("href", "/kalendarz?projekt=v3");
  rerender(ekran({ ...V3, status: "hold" }));
  expect(screen.queryByRole("link", { name: "Zaplanuj blok" })).not.toBeInTheDocument();
});

it("termin i godzina bloku w odczycie są całe: „15.12” i „09:00”", () => {
  render(ekran(V3));
  expect(screen.getByRole("group", { name: "Termin" })).toHaveTextContent("15.12za 28 dni");
  expect(screen.getByRole("group", { name: "Następny blok" })).toHaveTextContent("09:00jutro");
});
