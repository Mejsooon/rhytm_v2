import { describe, expect, it } from "vitest";
import { PALETTE } from "./fields";
import {
  buildTemplateBlocks,
  PENDING_TO_TEMPLATE,
  TEMPLATE_KEYS,
  TEMPLATES,
} from "./templates";
import type { TableSettings } from "./table-model";
import { parseIcon } from "./icons";

function seqId() {
  let n = 0;
  return () => `id-${++n}`;
}

describe("template icons", () => {
  it("icons have the lucide:<name> format and all parse to a Lucide name", () => {
    expect(TEMPLATES.books.icon).toBe("lucide:book-open");
    expect(TEMPLATES.projects.icon).toBe("lucide:rocket");
    expect(TEMPLATES.websites.icon).toBe("lucide:globe");
    for (const key of TEMPLATE_KEYS) {
      expect(parseIcon(TEMPLATES[key].icon)?.kind).toBe("lucide");
    }
  });
});

describe("blocks of a new page from a template", () => {
  it("books: only a table with fields; the template description is in the page header, not in a block", () => {
    const blocks = buildTemplateBlocks("books", seqId());
    expect(blocks).toHaveLength(1);
    expect(blocks[0].type).toBe("table");
    expect(blocks[0].fields).toHaveLength(6);
  });

  it.each(["projects", "websites", "subscriptions"] as const)("%s: no text block before the table", (key) => {
    expect(buildTemplateBlocks(key, seqId()).map((b) => b.type)).toEqual(["table"]);
  });
});

describe("buildTemplateBlocks", () => {
  it("default options of a new row from the designs point to option ids", () => {
    const defaultKeys = (key: "books" | "projects" | "websites") => {
      const block = buildTemplateBlocks(key, seqId()).find((b) => b.type === "table")!;
      return block.fields
        .filter((f) => f.config.default_option !== undefined)
        .map((f) => [f.name, f.config.options?.find((o) => o.id === f.config.default_option)?.label]);
    };
    expect(defaultKeys("books")).toEqual([["Status", "Chcę przeczytać"]]);
    expect(defaultKeys("projects")).toEqual([
      ["Status", "Do zrobienia"],
      ["Obszar", "Własne"],
    ]);
    expect(defaultKeys("websites")).toEqual([
      ["Status", "Wycena"],
      ["Hosting", "Framer"],
    ]);
  });

  it("books: fields with types, is_title only on the title", () => {
    const block = buildTemplateBlocks("books", seqId()).find((b) => b.type === "table")!;
    expect(block.type).toBe("table");
    expect(block.fields.map((f) => [f.name, f.type, f.is_title])).toEqual([
      ["Tytuł", "text", true],
      ["Autor", "text", false],
      ["Status", "status", false],
      ["Postęp", "number", false],
      ["Ocena", "rating", false],
      ["Przeczytana", "date", false],
    ]);
    expect(block.fields[3].config).toEqual({ number_format: "percent" });
    expect(block.fields[2].config.options?.map((o) => [o.label, o.color])).toEqual([
      ["Czytam", "#0070f3"],
      ["Przeczytane", "#15803d"],
      ["Chcę przeczytać", "#525252"],
    ]);
    expect(block.rows).toEqual([]);
  });

  it.each(["books", "projects", "websites"] as const)(
    "%s: ids in the settings point to fields and options of the block",
    (key) => {
      const block = buildTemplateBlocks(key, seqId()).find((b) => b.type === "table")!;
      const settings = block.content.settings as TableSettings;
      const fieldIds = new Set(block.fields.map((f) => f.id));
      const optionIds = new Set(block.fields.flatMap((f) => f.config.options?.map((o) => o.id) ?? []));
      for (const s of settings.sort) expect(fieldIds.has(s.field_id)).toBe(true);
      const all = [block.id, ...fieldIds, ...optionIds];
      expect(new Set(all).size).toBe(all.length);
    },
  );

  it("books: sort by status, date (descending)", () => {
    const block = buildTemplateBlocks("books", seqId()).find((b) => b.type === "table")!;
    const settings = block.content.settings as TableSettings;
    expect(settings.sort.map((s) => [block.fields.find((f) => f.id === s.field_id)?.name, s.dir])).toEqual([
      ["Status", "asc"],
      ["Przeczytana", "desc"],
    ]);
  });

  it("projects: the due date in the calendar, the area as a select, empty_label \"Bez nazwy\"", () => {
    const block = buildTemplateBlocks("projects", seqId()).find((b) => b.type === "table")!;
    expect(block.fields.map((f) => f.name)).toEqual(["Nazwa", "Status", "Obszar", "Termin", "Repo"]);
    expect(block.fields.find((f) => f.name === "Termin")?.config.show_in_calendar).toBe(true);
    expect(block.fields.find((f) => f.name === "Obszar")?.type).toBe("select");
    expect(block.fields[0].config.empty_label).toBe("Bez nazwy");
    expect(block.fields.find((f) => f.name === "Status")?.config.options?.map((o) => o.color)).toEqual([
      "#0070f3",
      "#525252",
      "#c2410c",
      "#15803d",
    ]);
  });

  it("websites: hosting, empty_label \"Bez nazwy\"", () => {
    const block = buildTemplateBlocks("websites", seqId()).find((b) => b.type === "table")!;
    expect(block.fields.map((f) => f.name)).toEqual(["Nazwa", "URL", "Klient", "Status", "Hosting"]);
    expect(block.fields[0].config.empty_label).toBe("Bez nazwy");
    expect(block.fields.find((f) => f.name === "Status")?.config.options?.map((o) => o.label)).toEqual([
      "Na żywo",
      "W budowie",
      "Wycena",
      "Wstrzymana",
    ]);
  });

  it("option colors fit the palette of 8", () => {
    for (const key of ["books", "projects", "websites"] as const) {
      for (const f of buildTemplateBlocks(key, seqId()).find((b) => b.type === "table")!.fields) {
        for (const o of f.config.options ?? []) expect(PALETTE).toContain(o.color);
      }
    }
  });
});

describe("TEMPLATES and PENDING_TO_TEMPLATE", () => {
  it("module descriptions", () => {
    expect(TEMPLATES.books.desc).toBe("Twoje książki: czytane, przeczytane i na później.");
    expect(TEMPLATES.projects.desc).toBe("Projekty na studia, własne i dla klientów.");
    expect(TEMPLATES.websites.desc).toBe("Strony, które zbudowałeś albo budujesz dla klientów.");
  });

  it("maps the names from onboarding", () => {
    expect(PENDING_TO_TEMPLATE).toEqual({
      Subscriptions: "subscriptions",
      Websites: "sites",
    });
  });
});

describe("Passwords is a module, not a template", () => {
  it("TEMPLATE_KEYS does not contain passwords", () => {
    expect(TEMPLATE_KEYS).not.toContain("passwords");
  });
});

describe("page templates", () => {
  it("film roles and default options have real ids, and widths point to fields", () => {
    const [block] = buildTemplateBlocks("films", seqId());
    const field = (name: string) => block.fields.find((f) => f.name === name)!;
    expect(["Typ", "Status", "Sezon", "Odcinek", "Dodano"].map((n) => field(n).config.role)).toEqual(["kind", "status", "season", "episode", "added"]);
    const status = field("Status").config;
    expect(status.options!.find((o) => o.id === status.default_option)!.label).toBe("Do obejrzenia");
    expect(status.options!.map((o) => o.role)).toEqual(["watching", undefined, undefined, undefined]);
    expect((block.content.settings as TableSettings).column_widths[field("Odcinek").id]).toBe(115);
  });
});

describe("the Subscriptions template", () => {
  function build() {
    const blocks = buildTemplateBlocks("subscriptions", seqId());
    const table = blocks.find((b) => b.type === "table")!;
    const field = (name: string) => table.fields.find((f) => f.name === name)!;
    return { blocks, table, field, settings: table.content.settings as TableSettings };
  }

  it("description, icon and fields in the order of the design", () => {
    const { blocks, table } = build();
    expect(TEMPLATES.subscriptions).toMatchObject({
      name: "Subskrypcje",
      icon: "lucide:wallet",
      desc: "Stałe płatności i odnowienia. Przypomnienie dzień wcześniej.",
    });
    expect(blocks).toHaveLength(1);
    expect(table.fields.map((f) => [f.name, f.type])).toEqual([
      ["Nazwa", "text"],
      ["Kwota cykliczna", "recurring"],
      ["Data odnowienia", "renewal"],
      ["Kategoria", "select"],
      ["Aktywna", "checkbox"],
    ]);
    expect(table.fields[0].is_title).toBe(true);
    expect(table.fields[0].config).toEqual({ empty_label: "Bez nazwy" });
  });

  it("the renewal field points to the ids of the amount and checkbox fields of the same block", () => {
    const { field } = build();
    const config = field("Data odnowienia").config;
    expect(config.cycle_field_id).toBe(field("Kwota cykliczna").id);
    expect(config.active_field_id).toBe(field("Aktywna").id);
    expect(config.show_in_calendar).toBe(true);
    expect(field("Kwota cykliczna").config).toEqual({ default_cycle: "month" });
  });

  it("the active field has default_checked, and the category has options without a color and the default \"Inne\"", () => {
    const { field } = build();
    expect(field("Aktywna").config).toEqual({ default_checked: true });
    const category = field("Kategoria").config;
    expect(category.options?.map((o) => o.label)).toEqual(["Rozrywka", "Chmura", "Zdrowie", "Praca", "Sport", "Nauka", "Inne"]);
    expect(category.options?.every((o) => o.color === "")).toBe(true);
    expect(category.options?.find((o) => o.id === category.default_option)?.label).toBe("Inne");
  });

  it("sort points to a field id", () => {
    const { field, settings } = build();
    expect(settings.sort).toEqual([{ field_id: field("Data odnowienia").id, dir: "asc" }]);
  });

  it("field ids are unique, and no template keys stay in the configs", () => {
    const { table } = build();
    const ids = table.fields.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
    const config = table.fields.find((f) => f.type === "renewal")!.config;
    expect(ids).toContain(config.cycle_field_id);
    expect(ids).toContain(config.active_field_id);
  });
});
