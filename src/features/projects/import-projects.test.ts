import { describe, expect, it } from "vitest";

import type { PageField } from "@/features/pages/fields";
import { TEMPLATES } from "@/features/pages/templates";
import { projectsFromTable } from "./import-projects";

const TODAY = "2026-12-13";
const FIELDS: PageField[] = TEMPLATES.projects.fields.map((f, position) => ({
  id: f.key,
  name: f.name,
  type: f.type,
  position,
  isTitle: f.is_title ?? false,
  config: { ...f.config, options: f.config?.options?.map(({ key, label, color }) => ({ id: key, label, color })) },
}));
const change = (id: string, o: Partial<PageField>) => FIELDS.map((f) => (f.id === id ? { ...f, ...o } : f));
const options = (...labels: string[]) => ({ options: labels.map((label) => ({ id: label, label, color: "" })) });
const row = (values: Record<string, unknown>, deletedAt: string | null = null) => ({ id: "r1", values, createdAt: "2026-09-01T10:00:00+00:00", deletedAt });
const single = (values: Record<string, unknown>, fields = FIELDS) => projectsFromTable(fields, [row(values)], null, TODAY).projects[0];

describe("projectsFromTable", () => {
  it("a full set of fields", () => {
    expect(projectsFromTable(FIELDS, [row({ name: " rhytm ", status: "wip", area: "study", due: "2026-12-31", repo: "https://github.com/x/rhytm" })], null, TODAY)).toEqual({
      areas: [],
      projects: [
        {
          title: "rhytm",
          area: "Studia",
          status: "wip",
          due_on: "2026-12-31",
          resumed_on: TODAY,
          repo: "https://github.com/x/rhytm",
          color: 0,
          source_row_id: "r1",
          created_at: "2026-09-01T10:00:00+00:00",
          deleted_at: null,
        },
      ],
    });
  });

  it("statuses: four from the template, unknown and missing mean planned", () => {
    const fields = change("status", { config: options("W toku", "Do zrobienia", "Wstrzymane", "Zrobione", "Pomysł") });
    const status = (s: unknown) => single({ name: "x", status: s }, fields).status;
    expect(["W toku", "Do zrobienia", "Wstrzymane", "Zrobione", "Pomysł", undefined, "skasowana opcja"].map(status)).toEqual(["wip", "plan", "hold", "done", "plan", "plan", "plan"]);
  });

  it("the date of entering \"W toku\" only for \"W toku\"; a done project has no finish date", () => {
    expect(["wip", "todo", "paused", "done"].map((s) => single({ name: "x", status: s }).resumed_on)).toEqual([TODAY, null, null, null]);
    expect(single({ name: "x", status: "done" })).not.toHaveProperty("finished_on");
  });

  it("renamed status and area columns work when they are the only ones of their type", () => {
    const fields = change("status", { name: "Stan" }).map((f) => (f.id === "area" ? { ...f, name: "Dziedzina" } : f));
    expect(single({ name: "x", status: "wip", area: "client" }, fields)).toMatchObject({ status: "wip", area: "Klient" });
    const twoColumns: PageField[] = [...fields, { id: "s2", name: "Forma", type: "select", position: 9, isTitle: false, config: options("Web") }];
    expect(single({ name: "x", area: "client", s2: "Web" }, twoColumns).area).toBe("Własne");
  });

  it("a renamed due date and repo work when they are the only ones of their type", () => {
    const fields = change("due", { name: "Deadline" }).map((f) => (f.id === "repo" ? { ...f, name: "Link" } : f));
    const values = { name: "x", due: "2026-12-31", repo: "github.com/x/rhytm" };
    expect(single(values, fields)).toMatchObject({ due_on: "2026-12-31", repo: "github.com/x/rhytm" });
    const twoColumns: PageField[] = [
      ...fields,
      { id: "d2", name: "Start", type: "date", position: 9, isTitle: false, config: {} },
      { id: "u2", name: "Demo", type: "url", position: 10, isTitle: false, config: {} },
    ];
    expect(single(values, twoColumns)).toMatchObject({ due_on: null, repo: "" });
  });

  it("own areas: shortened, merged, without the name of the filter", () => {
    const longName = "Bardzo długa nazwa obszaru z wieloma słowami";
    const fields = change("area", { config: options("Własne", "własne", longName, "wszystkie", "Dom", "dom ", "Nieużyty", " ") });
    const rows = ["Własne", "własne", longName, "wszystkie", "Dom", "dom ", " ", undefined].map((area) => row({ name: "x", area }));
    const r = projectsFromTable(fields, rows, null, TODAY);
    const shortName = longName.slice(0, 30).trim();
    expect(r.areas).toEqual([shortName, "Wszystkie (obszar)", "Dom"]);
    expect(r.projects.map((p) => p.area)).toEqual(["Własne", "własne", shortName, "Wszystkie (obszar)", "Dom", "dom", "Własne", "Własne"]);
    expect(r.projects.map((p) => p.color)).toEqual([0, 1, 2, 3, 4, 5, 0, 1]);
    // shortening does not split an emoji
    expect([...projectsFromTable(change("area", { config: options("🚀".repeat(40)) }), [row({ area: "🚀".repeat(40) })], null, TODAY).areas[0]]).toHaveLength(30);
  });

  it("a bad date is empty, the repo and a long title stay, an empty title gets a placeholder", () => {
    expect(single({ name: "x", due: "2026-02-31", repo: "dwa słowa, nie adres" })).toMatchObject({ due_on: null, repo: "dwa słowa, nie adres" });
    expect(single({ name: "x", repo: 7 }).repo).toBe("");
    expect([undefined, "", "   ", 12].map((name) => single({ name }).title)).toEqual(Array(4).fill("Bez tytułu"));
    expect(single({ name: "x".repeat(400) }).title).toHaveLength(400);
  });

  it("trash: the page date for every project, an earlier deletion of a row stays", () => {
    const pageDeletedAt = "2026-11-10T08:00:00+00:00";
    const r = projectsFromTable(FIELDS, [row({ name: "a" }), row({ name: "b" }, "2026-11-01T08:00:00+00:00")], pageDeletedAt, TODAY);
    expect(r.projects.map((p) => p.deleted_at)).toEqual([pageDeletedAt, "2026-11-01T08:00:00+00:00"]);
  });
});
