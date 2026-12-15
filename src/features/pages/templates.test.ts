import { describe, expect, it } from "vitest";
import { PALETA } from "./fields";
import {
  buildTemplateBlocks,
  PENDING_TO_TEMPLATE,
  TEMPLATE_KEYS,
  TEMPLATES,
} from "./templates";
import type { TableSettings } from "./table-model";
import { parsePageIcon } from "./page-icons";

function seqId() {
  let n = 0;
  return () => `id-${++n}`;
}

describe("ikony szablonów", () => {
  it("ikony w formacie lucide:<nazwa>, wszystkie parsują się do nazwy Lucide", () => {
    expect(TEMPLATES.books.icon).toBe("lucide:book-open");
    expect(TEMPLATES.projects.icon).toBe("lucide:rocket");
    expect(TEMPLATES.websites.icon).toBe("lucide:globe");
    for (const klucz of TEMPLATE_KEYS) {
      expect(parsePageIcon(TEMPLATES[klucz].icon)).not.toBeNull();
    }
  });
});

describe("bloki nowej strony z szablonu", () => {
  it("books: sama tabela z polami; opis szablonu stoi w nagłówku strony (S2Table), nie w bloku", () => {
    const bloki = buildTemplateBlocks("books", seqId());
    expect(bloki).toHaveLength(1);
    expect(bloki[0].type).toBe("table");
    expect(bloki[0].fields).toHaveLength(6);
  });

  it.each(["projects", "websites", "subscriptions"] as const)("%s: bez bloku tekstu przed tabelą", (key) => {
    expect(buildTemplateBlocks(key, seqId()).map((b) => b.type)).toEqual(["table"]);
  });
});

describe("buildTemplateBlocks", () => {
  it("opcje domyślne nowego wiersza z makiet wskazują id opcji", () => {
    const domyslne = (key: "books" | "projects" | "websites") => {
      const blok = buildTemplateBlocks(key, seqId()).find((b) => b.type === "table")!;
      return blok.fields
        .filter((f) => f.config.default_option !== undefined)
        .map((f) => [f.name, f.config.options?.find((o) => o.id === f.config.default_option)?.label]);
    };
    expect(domyslne("books")).toEqual([["Status", "Chcę przeczytać"]]);
    expect(domyslne("projects")).toEqual([
      ["Status", "Do zrobienia"],
      ["Obszar", "Własne"],
    ]);
    expect(domyslne("websites")).toEqual([
      ["Status", "Wycena"],
      ["Hosting", "Framer"],
    ]);
  });

  it("books: pola z typami, is_title tylko na Tytule", () => {
    const blok = buildTemplateBlocks("books", seqId()).find((b) => b.type === "table")!;
    expect(blok.type).toBe("table");
    expect(blok.fields.map((f) => [f.name, f.type, f.is_title])).toEqual([
      ["Tytuł", "text", true],
      ["Autor", "text", false],
      ["Status", "status", false],
      ["Postęp", "number", false],
      ["Ocena", "rating", false],
      ["Przeczytana", "date", false],
    ]);
    expect(blok.fields[3].config).toEqual({ number_format: "percent" });
    expect(blok.fields[2].config.options?.map((o) => [o.label, o.color])).toEqual([
      ["Czytam", "#0070f3"],
      ["Przeczytane", "#15803d"],
      ["Chcę przeczytać", "#525252"],
    ]);
    expect(blok.rows).toEqual([]);
  });

  it.each(["books", "projects", "websites"] as const)(
    "%s: id w ustawieniach wskazują pola i opcje z bloku",
    (key) => {
      const blok = buildTemplateBlocks(key, seqId()).find((b) => b.type === "table")!;
      const settings = blok.content.settings as TableSettings;
      const polaId = new Set(blok.fields.map((f) => f.id));
      const opcjeId = new Set(blok.fields.flatMap((f) => f.config.options?.map((o) => o.id) ?? []));
      for (const s of settings.sort) expect(polaId.has(s.field_id)).toBe(true);
      // Id bloku, pól i opcji są unikalne
      const wszystkie = [blok.id, ...polaId, ...opcjeId];
      expect(new Set(wszystkie).size).toBe(wszystkie.length);
    },
  );

  it("books: sort status, data (malejąco)", () => {
    const blok = buildTemplateBlocks("books", seqId()).find((b) => b.type === "table")!;
    const settings = blok.content.settings as TableSettings;
    expect(settings.sort.map((s) => [blok.fields.find((f) => f.id === s.field_id)?.name, s.dir])).toEqual([
      ["Status", "asc"],
      ["Przeczytana", "desc"],
    ]);
  });

  it("projects: Termin w kalendarzu, Obszar jako select, empty_label „Bez nazwy”", () => {
    const blok = buildTemplateBlocks("projects", seqId()).find((b) => b.type === "table")!;
    expect(blok.fields.map((f) => f.name)).toEqual(["Nazwa", "Status", "Obszar", "Termin", "Repo"]);
    expect(blok.fields.find((f) => f.name === "Termin")?.config.show_in_calendar).toBe(true);
    expect(blok.fields.find((f) => f.name === "Obszar")?.type).toBe("select");
    expect(blok.fields[0].config.empty_label).toBe("Bez nazwy");
    expect(blok.fields.find((f) => f.name === "Status")?.config.options?.map((o) => o.color)).toEqual([
      "#0070f3",
      "#525252",
      "#c2410c",
      "#15803d",
    ]);
  });

  it("websites: Hosting, empty_label „Bez nazwy”", () => {
    const blok = buildTemplateBlocks("websites", seqId()).find((b) => b.type === "table")!;
    expect(blok.fields.map((f) => f.name)).toEqual(["Nazwa", "URL", "Klient", "Status", "Hosting"]);
    expect(blok.fields[0].config.empty_label).toBe("Bez nazwy");
    expect(blok.fields.find((f) => f.name === "Status")?.config.options?.map((o) => o.label)).toEqual([
      "Na żywo",
      "W budowie",
      "Wycena",
      "Wstrzymana",
    ]);
  });

  it("kolory opcji mieszczą się w palecie 8 kolorów", () => {
    for (const key of ["books", "projects", "websites"] as const) {
      for (const f of buildTemplateBlocks(key, seqId()).find((b) => b.type === "table")!.fields) {
        for (const o of f.config.options ?? []) expect(PALETA).toContain(o.color);
      }
    }
  });
});

describe("TEMPLATES i PENDING_TO_TEMPLATE", () => {
  it("opisy modułów", () => {
    expect(TEMPLATES.books.desc).toBe("Twoje książki: czytane, przeczytane i na później.");
    expect(TEMPLATES.projects.desc).toBe("Projekty na studia, własne i dla klientów.");
    expect(TEMPLATES.websites.desc).toBe("Strony, które zbudowałeś albo budujesz dla klientów.");
  });

  it("mapuje nazwy z onboardingu", () => {
    expect(PENDING_TO_TEMPLATE).toEqual({
      Subscriptions: "subscriptions",
      Websites: "sites",
    });
  });
});

describe("Hasła to moduł, nie szablon", () => {
  it("TEMPLATE_KEYS nie zawiera passwords", () => {
    expect(TEMPLATE_KEYS).not.toContain("passwords");
  });
});

describe("szablony Stron", () => {
  it("role i opcje domyślne filmów mają prawdziwe id, a szerokości wskazują pola", () => {
    const [blok] = buildTemplateBlocks("films", seqId());
    const pole = (name: string) => blok.fields.find((f) => f.name === name)!;
    expect(["Typ", "Status", "Sezon", "Odcinek", "Dodano"].map((n) => pole(n).config.role)).toEqual(["kind", "status", "season", "episode", "added"]);
    const status = pole("Status").config;
    expect(status.options!.find((o) => o.id === status.default_option)!.label).toBe("Do obejrzenia");
    expect(status.options!.map((o) => o.role)).toEqual(["watching", undefined, undefined, undefined]);
    expect((blok.content.settings as TableSettings).column_widths[pole("Odcinek").id]).toBe(104);
  });
});

describe("szablon Subscriptions", () => {
  function zbuduj() {
    const bloki = buildTemplateBlocks("subscriptions", seqId());
    const tabela = bloki.find((b) => b.type === "table")!;
    const pole = (nazwa: string) => tabela.fields.find((f) => f.name === nazwa)!;
    return { bloki, tabela, pole, settings: tabela.content.settings as TableSettings };
  }

  it("opis, ikona i pola w kolejności z makiety", () => {
    const { bloki, tabela } = zbuduj();
    expect(TEMPLATES.subscriptions).toMatchObject({
      name: "Subskrypcje",
      icon: "lucide:wallet",
      desc: "Stałe płatności i odnowienia. Przypomnienie dzień wcześniej.",
    });
    expect(bloki).toHaveLength(1);
    expect(tabela.fields.map((f) => [f.name, f.type])).toEqual([
      ["Nazwa", "text"],
      ["Kwota cykliczna", "recurring"],
      ["Data odnowienia", "renewal"],
      ["Kategoria", "select"],
      ["Aktywna", "checkbox"],
    ]);
    expect(tabela.fields[0].is_title).toBe(true);
    expect(tabela.fields[0].config).toEqual({ empty_label: "Bez nazwy" });
  });

  it("pole odnowienia wskazuje id pola kwoty i checkboxa z tego samego bloku", () => {
    const { pole } = zbuduj();
    const config = pole("Data odnowienia").config;
    expect(config.cycle_field_id).toBe(pole("Kwota cykliczna").id);
    expect(config.active_field_id).toBe(pole("Aktywna").id);
    expect(config.show_in_calendar).toBe(true);
    expect(pole("Kwota cykliczna").config).toEqual({ default_cycle: "month" });
  });

  it("Aktywna ma default_checked, a Kategoria opcje bez koloru i domyślną „Inne”", () => {
    const { pole } = zbuduj();
    expect(pole("Aktywna").config).toEqual({ default_checked: true });
    const kat = pole("Kategoria").config;
    expect(kat.options?.map((o) => o.label)).toEqual(["Rozrywka", "Chmura", "Zdrowie", "Praca", "Sport", "Nauka", "Inne"]);
    expect(kat.options?.every((o) => o.color === "")).toBe(true);
    expect(kat.options?.find((o) => o.id === kat.default_option)?.label).toBe("Inne");
  });

  it("sort wskazuje id pola", () => {
    const { pole, settings } = zbuduj();
    expect(settings.sort).toEqual([{ field_id: pole("Data odnowienia").id, dir: "asc" }]);
  });

  it("id pól są unikalne, a w configach nie zostają klucze szablonu", () => {
    const { tabela } = zbuduj();
    const idy = tabela.fields.map((f) => f.id);
    expect(new Set(idy).size).toBe(idy.length);
    const config = tabela.fields.find((f) => f.type === "renewal")!.config;
    expect(idy).toContain(config.cycle_field_id);
    expect(idy).toContain(config.active_field_id);
  });
});
