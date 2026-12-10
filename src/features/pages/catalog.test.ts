import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";

describe("katalog modułów", () => {
  it("kolejność i teksty z makiet NWSidebar (web) i MNModules (telefon)", () => {
    expect(CATALOG).toEqual([
      { key: "books", desc: "Czytane, przeczytane, oceny i notatki" },
      { key: "projects", desc: "Projekty z etapami, terminami i zadaniami" },
      { key: "websites", desc: "Strony klientów, domeny i odnowienia" },
    ]);
  });
});
