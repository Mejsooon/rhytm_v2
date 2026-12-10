import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

// Przechwytuje propsy każdego Popover.Content Radixa (dymek filtra idzie przez ActionPopover)
const zlapane = vi.hoisted(() => ({ propsy: [] as Record<string, unknown>[] }));
vi.mock("radix-ui", async (importOriginal) => {
  const oryginal = await importOriginal<typeof import("radix-ui")>();
  const Content = (props: Record<string, unknown>) => {
    zlapane.propsy.push(props);
    return <oryginal.Popover.Content {...(props as object)} />;
  };
  return { ...oryginal, Popover: { ...oryginal.Popover, Content } };
});

const actions = vi.hoisted(() => ({
  addField: vi.fn(),
  addRow: vi.fn(),
  changeFieldType: vi.fn(),
  deleteField: vi.fn(),
  deleteRow: vi.fn(),
  restoreRow: vi.fn(),
  saveTableSettings: vi.fn(),
  updateField: vi.fn(),
  updateRow: vi.fn(),
}));
const { toast } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/strony/p1",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
// Strony bez pola Sekret nie czytają stanu sejfu
vi.mock("@/features/vault/vault-provider", () => ({ useVault: () => ({ status: "ladowanie" }) }));
vi.mock("../actions", () => actions);

import * as React from "react";

import { PageTable } from "./page-table";
import { DZIS, stronaTestowa } from "./test-page";

const BOOKS = [
  { Tytuł: "Atomic Habits", Autor: "James Clear", Status: "Czytam" },
  { Tytuł: "Deep Work", Autor: "Cal Newport", Status: "Przeczytane", Ocena: 4, Przeczytana: "2026-10-12" },
  { Tytuł: "Diuna", Autor: "Frank Herbert", Status: "Przeczytane", Ocena: 5, Przeczytana: "2026-06-15" },
  { Tytuł: "Sapiens", Autor: "Yuval Noah Harari", Status: "Przeczytane", Ocena: 3, Przeczytana: "2025-12-11" },
  { Tytuł: "Clean Code", Autor: "Robert C. Martin", Status: "Chcę przeczytać" },
];

// Tytuły widoczne w tabeli (bez nagłówka i stopki); tytuł wiersza siedzi w polu edycji
function tytuly() {
  return screen
    .getAllByRole("row")
    .slice(1, -1)
    .map((r) => (r.querySelector("td input") as HTMLInputElement | null)?.value);
}

async function otworzFiltr(user: ReturnType<typeof userEvent.setup>, nazwa = "Filtruj") {
  await user.click(screen.getByRole("button", { name: nazwa }));
  return screen.findByRole("dialog", { name: "Filtr" });
}

describe("filtr tabeli", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    for (const a of Object.values(actions)) a.mockResolvedValue({ ok: true });
  });

  const opcja = (filtr: HTMLElement, pole: string, nazwa: string) =>
    within(within(filtr).getByRole("group", { name: pole })).getByRole("checkbox", { name: nazwa });

  it("menu z makiety: pola wyboru z opcjami i liczbami, bez kreatora warunków", async () => {
    const user = userEvent.setup();
    render(<PageTable block={stronaTestowa("books", "Books", BOOKS).blocks[0]} today={DZIS} />);
    const filtr = await otworzFiltr(user);
    expect(filtr.className).toContain("w-[240px]");
    expect(opcja(filtr, "Status", "Przeczytane")).not.toBeChecked();
    expect(opcja(filtr, "Status", "Przeczytane").closest("div.flex")?.parentElement?.textContent).toContain("3");
    expect(within(filtr).getByText("Filtr zmienia tabelę i sumy. Nie wpływa na kalendarz.")).toBeInTheDocument();
    expect(within(filtr).queryByRole("button", { name: /Dodaj warunek/ })).toBeNull();
    expect(within(filtr).queryByRole("group", { name: "Autor" })).toBeNull();
  });

  it("filtr przy prawej krawędzi otwiera się do środka: dymek filtra dostaje avoidCollisions i collisionPadding 8 px, wyrównanie do prawej", async () => {
    const user = userEvent.setup();
    zlapane.propsy.length = 0;
    render(<PageTable block={(stronaTestowa("books", "Books", BOOKS)).blocks[0]} today={DZIS} />);
    await otworzFiltr(user);
    const dymek = zlapane.propsy.find((p) => p["aria-label"] === "Filtr");
    expect(dymek?.avoidCollisions).toBe(true);
    expect(dymek?.collisionPadding).toBe(8);
    expect(dymek?.align).toBe("end");
  });

  it("odhaczenie opcji zawęża tabelę, zapisuje warunek „in”; ostatnie odznaczenie go usuwa", async () => {
    const user = userEvent.setup();
    const dane = stronaTestowa("books", "Books", BOOKS);
    const status = dane.blocks[0].fields.find((f) => f.name === "Status")!;
    const id = (nazwa: string) => status.config.options!.find((o) => o.label === nazwa)!.id;
    render(<PageTable block={dane.blocks[0]} today={DZIS} />);
    const filtr = await otworzFiltr(user);
    await user.click(opcja(filtr, "Status", "Przeczytane"));
    await user.click(opcja(filtr, "Status", "Czytam"));
    expect(tytuly()).toHaveLength(4);
    expect(screen.getByRole("button", { name: "Filtruj · 2" })).toBeInTheDocument();
    expect(actions.saveTableSettings).toHaveBeenLastCalledWith("blok-1", {
      filters: [{ field_id: status.id, op: "in", value: [id("Przeczytane"), id("Czytam")] }],
    });
    await user.click(opcja(filtr, "Status", "Przeczytane"));
    await user.click(opcja(filtr, "Status", "Czytam"));
    expect(tytuly()).toHaveLength(5);
    expect(actions.saveTableSettings).toHaveBeenLastCalledWith("blok-1", { filters: [] });
  });

  it("warunek spoza menu (z gotowego widoku) liczy się w plakietce, zostaje po odhaczeniu i znika po „Wyczyść”", async () => {
    const user = userEvent.setup();
    const dane = stronaTestowa("books", "Books", BOOKS);
    const autor = dane.blocks[0].fields.find((f) => f.name === "Autor")!;
    const zapisany = { field_id: autor.id, op: "contains", value: "cal" };
    (dane.blocks[0].content as { settings: { filters: unknown[] } }).settings.filters = [zapisany];
    render(<PageTable block={dane.blocks[0]} today={DZIS} />);
    expect(tytuly()).toEqual(["Deep Work"]);
    const filtr = await otworzFiltr(user, "Filtruj · 1");
    await user.click(opcja(filtr, "Status", "Przeczytane"));
    expect(screen.getByRole("button", { name: "Filtruj · 2" })).toBeInTheDocument();
    await user.click(within(filtr).getByRole("button", { name: "Wyczyść" }));
    expect(tytuly()).toHaveLength(5);
  });

  it("podsumowania liczą się z wierszy po filtrze", async () => {
    const user = userEvent.setup();
    render(<PageTable block={(stronaTestowa("books", "Books", BOOKS)).blocks[0]} today={DZIS} />);
    const filtr = await otworzFiltr(user);
    await user.click(opcja(filtr, "Status", "Przeczytane"));
    // Średnia ocena ze stopki: (4 + 5 + 3) / 3
    const stopka = screen.getAllByRole("row").at(-1) as HTMLElement;
    expect(within(stopka).getByText("śr. 4,0")).toBeInTheDocument();
  });

  it("„Wyczyść” czyści filtr i od razu zapisuje settings.filters", async () => {
    const user = userEvent.setup();
    const dane = stronaTestowa("books", "Books", BOOKS);
    const status = dane.blocks[0].fields.find((f) => f.name === "Status")!;
    const przeczytane = status.config.options!.find((o) => o.label === "Przeczytane")!;
    const zapisany = [{ field_id: status.id, op: "in", value: [przeczytane.id] }];
    (dane.blocks[0].content as { settings: { filters: unknown[] } }).settings.filters = zapisany;
    render(<PageTable block={(dane).blocks[0]} today={DZIS} />);
    expect(tytuly().sort()).toEqual(["Deep Work", "Diuna", "Sapiens"]);

    const filtr = await otworzFiltr(user, "Filtruj · 1");
    await user.click(within(filtr).getByRole("button", { name: "Wyczyść" }));
    expect(tytuly()).toHaveLength(5);
    expect(screen.getByRole("button", { name: "Filtruj" })).toBeInTheDocument();
    expect(actions.saveTableSettings).toHaveBeenCalledWith("blok-1", { filters: [] });
  });
});
