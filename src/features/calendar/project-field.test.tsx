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

const PROJEKTY: ProjectOption[] = [
  { id: "p1", title: "rhytm v3", status: "wip", color: 0 },
  { id: "p2", title: "NetScope", status: "plan", color: 1 },
];
// Zakończony: nie ma go na liście projektów do wyboru
const ZAKONCZONY = { id: "p9", title: "Stary projekt", status: "done" as const, color: 2, origin: "series" as const };

const NOWY: BlockDialogInitial = {
  title: "Kod",
  categoryId: null,
  date: "2026-11-17",
  startMin: 600,
  durationMin: 60,
  recurrence: null,
  note: "",
  remind: true,
};
const EDYTOWANY: BlockDialogInitial = { ...NOWY, blockId: "b1", occurrenceDate: "2026-11-17" };

const KATEGORIE = ["Studia", "Praca własna"].map((name, i) => ({ id: `k${i}`, name, color: "#2643a8", hidden: false, is_system: false, position: i, user_id: "u1", created_at: null }));

function okno(mode: "create" | "edit", initial: BlockDialogInitial, kategoria: string | null = null) {
  render(
    <BlockDialog
      mode={mode}
      initial={initial}
      categories={kategoria ? KATEGORIE : []}
      projects={PROJEKTY}
      projectCategoryId={kategoria}
      clock="24"
      weekStart="mon"
      today="2026-11-17"
      onSaved={() => {}}
      onCancel={() => {}}
    />,
  );
}

const pole = () => screen.getByRole("combobox", { name: /^Projekt: / });
async function wybierz(nazwa: RegExp) {
  await userEvent.click(pole());
  await userEvent.click(await screen.findByRole("option", { name: nazwa }));
}
const zapisz = () => userEvent.click(screen.getByRole("button", { name: "Zapisz zmiany" }));

beforeEach(() => {
  vi.clearAllMocks();
  createBlock.mockResolvedValue({ ok: true, id: "b9" });
  changeOccurrence.mockResolvedValue({ ok: true });
});

it("kolor projektu ma tylko „w toku”; planowany, wstrzymany i zakończony są szare", () => {
  const kolory = (["wip", "plan", "hold", "done"] as const).map((status) => projectDot({ id: "p", title: "", status, color: 1 }));
  expect(kolory).toEqual(["#2643a8", "#a1a1aa", "#a1a1aa", "#a1a1aa"]);
});

describe("pole „Projekt” w oknie bloku", () => {
  it("nowy blok: wybrany projekt idzie do akcji jako przypięty w Kalendarzu i do toastu", async () => {
    okno("create", NOWY);
    expect(pole()).toHaveAccessibleName("Projekt: Bez projektu");
    await userEvent.click(pole());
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

  it("nowy blok z projektu: zostawiony projekt ma pochodzenie „project”, inny wybór „calendar”", async () => {
    okno("create", { ...NOWY, project: { id: "p1", title: "rhytm v3", status: "wip", color: 0, origin: "project" } });
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock.mock.calls[0][0].project).toEqual({ id: "p1", origin: "project" });
    await wybierz(/NetScope/);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock.mock.calls[1][0].project).toEqual({ id: "p2", origin: "calendar" });
  });

  it("„Bez projektu” odpina, a „Cofnij” oddaje projekt z pochodzeniem; zakończony projekt bloku zostaje na liście", async () => {
    okno("edit", { ...EDYTOWANY, project: ZAKONCZONY });
    await wybierz(/Bez projektu/);
    expect(screen.queryByText(/czas bloku doliczy się/)).not.toBeInTheDocument();
    await userEvent.click(pole());
    expect(await screen.findByRole("option", { name: "Stary projekt" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    await zapisz();
    expect(changeOccurrence.mock.calls[0][0].patch).toEqual({ project: null });
    await waitFor(() => expect(toast).toHaveBeenCalled());
    toast.mock.calls[0][1].action.onClick();
    expect(changeOccurrence.mock.calls[1][0].patch).toEqual({ project: { id: "p9", origin: "series" } });
  });

  it("zmiana tytułu nie rusza zakończonego projektu ani pochodzenia", async () => {
    okno("edit", { ...EDYTOWANY, project: ZAKONCZONY });
    expect(pole()).toHaveAccessibleName("Projekt: Stary projekt");
    // Wybór innego i powrót to brak zmiany
    await wybierz(/NetScope/);
    await wybierz(/Stary projekt/);
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await zapisz();
    expect(changeOccurrence.mock.calls[0][0].patch).toEqual({ title: "Kod!" });
  });

  it("pole jest tylko przy kategorii projektów, a zmiana kategorii odpina projekt", async () => {
    okno("create", { ...NOWY, categoryId: "k0" }, "k1");
    expect(screen.queryByRole("combobox", { name: /^Projekt: / })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Praca własna" }));
    await wybierz(/NetScope/);
    await userEvent.click(screen.getByRole("radio", { name: "Studia" }));
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock.mock.calls[0][0]).toMatchObject({ categoryId: "k0", project: undefined });
  });

  it("dawny blok z projektem w innej kategorii: zmiana tytułu nie odpina projektu", async () => {
    okno("edit", { ...EDYTOWANY, categoryId: "k0", project: ZAKONCZONY }, "k1");
    expect(pole()).toHaveAccessibleName("Projekt: Stary projekt");
    await userEvent.type(screen.getByLabelText("Tytuł"), "!");
    await zapisz();
    expect(changeOccurrence.mock.calls[0][0].patch).toEqual({ title: "Kod!" });
  });

  it("seria: zmiana projektu wyłącza „Tylko to”, mówi o minionych blokach i zapisuje z zakresem", async () => {
    okno("edit", { ...EDYTOWANY, recurrence: { freq: "weekly" } });
    await wybierz(/rhytm v3/);
    await zapisz();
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

  it("seria: odpięcie mówi, że „Wszystkie” odejmuje minione bloki", async () => {
    okno("edit", { ...EDYTOWANY, recurrence: { freq: "weekly" }, project: ZAKONCZONY });
    await wybierz(/Bez projektu/);
    await zapisz();
    expect(screen.getByText(/ · bez projektu\./)).toBeInTheDocument();
    expect(screen.getByText("„Wszystkie wystąpienia” odejmuje od projektu także minione bloki.")).toBeInTheDocument();
  });
});
