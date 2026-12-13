import { describe, expect, it } from "vitest";

import type { PageField } from "@/features/pages/fields";
import { TEMPLATES } from "@/features/pages/templates";
import { projectsFromTable } from "./import-projects";

const DZIS = "2026-12-13";
// Pola szablonu Projekty; id pola i opcji = klucz szablonu
const POLA: PageField[] = TEMPLATES.projects.fields.map((f, position) => ({
  id: f.key,
  name: f.name,
  type: f.type,
  position,
  isTitle: f.is_title ?? false,
  config: { ...f.config, options: f.config?.options?.map(({ key, label, color }) => ({ id: key, label, color })) },
}));
const zmien = (id: string, o: Partial<PageField>) => POLA.map((f) => (f.id === id ? { ...f, ...o } : f));
const opcje = (...labels: string[]) => ({ options: labels.map((label) => ({ id: label, label, color: "" })) });
const wiersz = (values: Record<string, unknown>, deletedAt: string | null = null) => ({ id: "r1", values, createdAt: "2026-09-01T10:00:00+00:00", deletedAt });
const jeden = (values: Record<string, unknown>, pola = POLA) => projectsFromTable(pola, [wiersz(values)], null, DZIS).projects[0];

describe("projectsFromTable", () => {
  it("komplet pól", () => {
    expect(projectsFromTable(POLA, [wiersz({ name: " rhytm ", status: "wip", area: "study", due: "2026-12-31", repo: "https://github.com/x/rhytm" })], null, DZIS)).toEqual({
      areas: [],
      projects: [
        {
          title: "rhytm",
          area: "Studia",
          status: "wip",
          due_on: "2026-12-31",
          resumed_on: DZIS,
          repo: "https://github.com/x/rhytm",
          color: 0,
          source_row_id: "r1",
          created_at: "2026-09-01T10:00:00+00:00",
          deleted_at: null,
        },
      ],
    });
  });

  it("statusy: cztery z szablonu, nieznany i brak to Planowany", () => {
    const pola = zmien("status", { config: opcje("W toku", "Do zrobienia", "Wstrzymane", "Zrobione", "Pomysł") });
    const status = (s: unknown) => jeden({ name: "x", status: s }, pola).status;
    expect(["W toku", "Do zrobienia", "Wstrzymane", "Zrobione", "Pomysł", undefined, "skasowana opcja"].map(status)).toEqual(["wip", "plan", "hold", "done", "plan", "plan", "plan"]);
  });

  it("wejście w W toku tylko dla W toku; zrobiony nie ma daty oddania", () => {
    expect(["wip", "todo", "paused", "done"].map((s) => jeden({ name: "x", status: s }).resumed_on)).toEqual([DZIS, null, null, null]);
    expect(jeden({ name: "x", status: "done" })).not.toHaveProperty("finished_on");
  });

  it("kolumny statusu i obszaru o zmienionej nazwie działają, gdy są jedyne tego typu", () => {
    const pola = zmien("status", { name: "Stan" }).map((f) => (f.id === "area" ? { ...f, name: "Dziedzina" } : f));
    expect(jeden({ name: "x", status: "wip", area: "client" }, pola)).toMatchObject({ status: "wip", area: "Klient" });
    const dwie: PageField[] = [...pola, { id: "s2", name: "Forma", type: "select", position: 9, isTitle: false, config: opcje("Web") }];
    expect(jeden({ name: "x", area: "client", s2: "Web" }, dwie).area).toBe("Własne");
  });

  it("termin i repo o zmienionej nazwie działają, gdy są jedyne tego typu", () => {
    const pola = zmien("due", { name: "Deadline" }).map((f) => (f.id === "repo" ? { ...f, name: "Link" } : f));
    const wartosci = { name: "x", due: "2026-12-31", repo: "github.com/x/rhytm" };
    expect(jeden(wartosci, pola)).toMatchObject({ due_on: "2026-12-31", repo: "github.com/x/rhytm" });
    const dwie: PageField[] = [
      ...pola,
      { id: "d2", name: "Start", type: "date", position: 9, isTitle: false, config: {} },
      { id: "u2", name: "Demo", type: "url", position: 10, isTitle: false, config: {} },
    ];
    expect(jeden(wartosci, dwie)).toMatchObject({ due_on: null, repo: "" });
  });

  it("własne obszary: skrócone, scalone, bez nazwy filtra", () => {
    const dlugi = "Bardzo długa nazwa obszaru z wieloma słowami";
    const pola = zmien("area", { config: opcje("Własne", "własne", dlugi, "wszystkie", "Dom", "dom ", "Nieużyty", " ") });
    const wiersze = ["Własne", "własne", dlugi, "wszystkie", "Dom", "dom ", " ", undefined].map((area) => wiersz({ name: "x", area }));
    const r = projectsFromTable(pola, wiersze, null, DZIS);
    const krotki = dlugi.slice(0, 30).trim();
    expect(r.areas).toEqual([krotki, "Wszystkie (obszar)", "Dom"]);
    expect(r.projects.map((p) => p.area)).toEqual(["Własne", "własne", krotki, "Wszystkie (obszar)", "Dom", "dom", "Własne", "Własne"]);
    expect(r.projects.map((p) => p.color)).toEqual([0, 1, 2, 3, 4, 5, 0, 1]);
    // skrócenie nie rozcina emoji
    expect([...projectsFromTable(zmien("area", { config: opcje("🚀".repeat(40)) }), [wiersz({ area: "🚀".repeat(40) })], null, DZIS).areas[0]]).toHaveLength(30);
  });

  it("zła data jest pusta, repo i długi tytuł bez zmian, pusty tytuł ma zastępczy", () => {
    expect(jeden({ name: "x", due: "2026-02-31", repo: "dwa słowa, nie adres" })).toMatchObject({ due_on: null, repo: "dwa słowa, nie adres" });
    expect(jeden({ name: "x", repo: 7 }).repo).toBe("");
    expect([undefined, "", "   ", 12].map((name) => jeden({ name }).title)).toEqual(Array(4).fill("Bez tytułu"));
    expect(jeden({ name: "x".repeat(400) }).title).toHaveLength(400);
  });

  it("Kosz: data strony dla każdego projektu, wcześniejsze usunięcie wiersza zostaje", () => {
    const strona = "2026-11-10T08:00:00+00:00";
    const r = projectsFromTable(POLA, [wiersz({ name: "a" }), wiersz({ name: "b" }, "2026-11-01T08:00:00+00:00")], strona, DZIS);
    expect(r.projects.map((p) => p.deleted_at)).toEqual([strona, "2026-11-01T08:00:00+00:00"]);
  });
});
