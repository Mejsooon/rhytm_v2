import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createBlock, changeOccurrence, toast } = vi.hoisted(() => ({
  createBlock: vi.fn(),
  changeOccurrence: vi.fn(),
  toast: vi.fn(),
}));
vi.mock("sonner", () => ({ toast: Object.assign(toast, { error: vi.fn() }) }));
vi.mock("./actions", () => ({ createBlock, changeOccurrence }));
vi.mock("@/features/categories/actions", () => ({ createCategory: vi.fn() }));
vi.mock("./insight-actions", () => ({ loadBlockInsight: async () => ({ ok: false }) }));

import type { ProjectOption } from "@/features/projects/load-projects";
import { projectDot } from "./project-field";
import { BlockDialog, type BlockDialogInitial } from "./block-dialog";

const PROJECTS: ProjectOption[] = [
  { id: "p1", title: "rhytm v3", status: "wip", color: 0 },
  { id: "p2", title: "NetScope", status: "plan", color: 1 },
];
// Finished: it is not in the list of projects to pick
const FINISHED = { id: "p9", title: "Stary projekt", status: "done" as const, color: 2, origin: "series" as const };

const NEW_BLOCK: BlockDialogInitial = {
  title: "Kod",
  categoryId: null,
  date: "2026-11-17",
  startMin: 600,
  durationMin: 60,
  recurrence: null,
  note: "",
  remind: true,
};
const EDITED: BlockDialogInitial = { ...NEW_BLOCK, blockId: "b1", occurrenceDate: "2026-11-17" };

const CATEGORIES = ["Studia", "Praca własna"].map((name, i) => ({ id: `k${i}`, name, color: "#2643a8", hidden: false, is_system: false, position: i, user_id: "u1", created_at: null }));

function renderDialog(mode: "create" | "edit", initial: BlockDialogInitial, category: string | null = null) {
  render(
    <BlockDialog
      mode={mode}
      initial={initial}
      categories={category ? CATEGORIES : []}
      projects={PROJECTS}
      projectCategoryId={category}
      clock="24"
      weekStart="mon"
      today="2026-11-17"
      onSaved={() => {}}
      onCancel={() => {}}
    />,
  );
}

const projectSelect = () => screen.getByRole("combobox", { name: /^Projekt: / });
async function pick(name: RegExp) {
  await userEvent.click(projectSelect());
  await userEvent.click(await screen.findByRole("option", { name }));
}
const save = () => userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));

beforeEach(() => {
  vi.clearAllMocks();
  createBlock.mockResolvedValue({ ok: true, id: "b9" });
  changeOccurrence.mockResolvedValue({ ok: true });
});

it("only a project in progress has its color; planned, on hold and finished ones are gray", () => {
  const colors = (["wip", "plan", "hold", "done"] as const).map((status) => projectDot({ id: "p", title: "", status, color: 1 }));
  expect(colors).toEqual(["#2643a8", "#a1a1aa", "#a1a1aa", "#a1a1aa"]);
});

describe("the project field in the block dialog", () => {
  it("a new block: the selected project goes to the action as linked in the calendar and to the toast", async () => {
    renderDialog("create", NEW_BLOCK);
    expect(projectSelect()).toHaveAccessibleName("Projekt: Bez projektu");
    await userEvent.click(projectSelect());
    expect((await screen.findAllByRole("option")).map((o) => o.textContent)).toEqual([
      "Bez projektu",
      "rhytm v3w toku",
      "NetScopeplanowany",
    ]);
    await userEvent.click(screen.getByRole("option", { name: /NetScope/ }));
    expect(screen.getByText("Po oznaczeniu „Zrobione” czas bloku doliczy się do projektu.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith(expect.objectContaining({ project: { id: "p2", origin: "calendar" } }));
    await waitFor(() => expect(toast.mock.calls[0]?.[0]).toBe("Dodano „Kod” · wt. 17 lis 10:00 · NetScope"));
  });

  it("a new block from a project: the kept project has the \"project\" origin, another choice \"calendar\"", async () => {
    renderDialog("create", { ...NEW_BLOCK, project: { id: "p1", title: "rhytm v3", status: "wip", color: 0, origin: "project" } });
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock.mock.calls[0][0].project).toEqual({ id: "p1", origin: "project" });
    await pick(/NetScope/);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock.mock.calls[1][0].project).toEqual({ id: "p2", origin: "calendar" });
  });

  it("\"Bez projektu\" unlinks and Undo returns the project with its origin; a finished project of the block stays in the list", async () => {
    renderDialog("edit", { ...EDITED, project: FINISHED });
    await pick(/Bez projektu/);
    expect(screen.queryByText(/czas bloku doliczy się/)).not.toBeInTheDocument();
    await userEvent.click(projectSelect());
    expect(await screen.findByRole("option", { name: "Stary projekt" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await save();
    expect(changeOccurrence.mock.calls[0][0].patch).toEqual({ project: null });
    await waitFor(() => expect(toast).toHaveBeenCalled());
    toast.mock.calls[0][1].action.onClick();
    expect(changeOccurrence.mock.calls[1][0].patch).toEqual({ project: { id: "p9", origin: "series" } });
  });

  it("a title change leaves a finished project and its origin alone", async () => {
    renderDialog("edit", { ...EDITED, project: FINISHED });
    expect(projectSelect()).toHaveAccessibleName("Projekt: Stary projekt");
    // Picking another one and going back is no change
    await pick(/NetScope/);
    await pick(/Stary projekt/);
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await save();
    expect(changeOccurrence.mock.calls[0][0].patch).toEqual({ title: "Kod!" });
  });

  it("the field is shown only with the projects category, and a category change unlinks the project", async () => {
    renderDialog("create", { ...NEW_BLOCK, categoryId: "k0" }, "k1");
    expect(screen.queryByRole("combobox", { name: /^Projekt: / })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Praca własna" }));
    await pick(/NetScope/);
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock.mock.calls[0][0]).toMatchObject({ categoryId: "k0", project: undefined });
  });

  it("an older block with a project in another category: a title change does not unlink the project", async () => {
    renderDialog("edit", { ...EDITED, categoryId: "k0", project: FINISHED }, "k1");
    expect(projectSelect()).toHaveAccessibleName("Projekt: Stary projekt");
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await save();
    expect(changeOccurrence.mock.calls[0][0].patch).toEqual({ title: "Kod!" });
  });

  it("a series: a project change disables \"Tylko to\", mentions past blocks and saves with the scope", async () => {
    renderDialog("edit", { ...EDITED, recurrence: { freq: "weekly" } });
    await pick(/rhytm v3/);
    await save();
    expect(screen.getByRole("radio", { name: /Tylko to wystąpienie/ })).toBeDisabled();
    expect(screen.getByText("Kategoria, projekt, notatka i przypomnienie zmieniają się dla całej serii.")).toBeInTheDocument();
    expect(screen.getByText(/powtarza się .* · projekt: rhytm v3\./)).toBeInTheDocument();
    expect(screen.getByText("„Wszystkie wystąpienia” dolicza do projektu także minione, zrobione bloki.")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: /Wszystkie wystąpienia/ }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(changeOccurrence).toHaveBeenCalledWith(
      expect.objectContaining({ scope: "all", patch: { project: { id: "p1", origin: "calendar" } } }),
    );
  });

  it("a series: unlinking says that \"Wszystkie\" also removes past blocks", async () => {
    renderDialog("edit", { ...EDITED, recurrence: { freq: "weekly" }, project: FINISHED });
    await pick(/Bez projektu/);
    await save();
    expect(screen.getByText(/ · bez projektu\./)).toBeInTheDocument();
    expect(screen.getByText("„Wszystkie wystąpienia” odejmuje od projektu także minione bloki.")).toBeInTheDocument();
  });
});
