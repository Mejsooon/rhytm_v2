import { describe, expect, it } from "vitest";
import { CATALOG } from "./catalog";

describe("katalog modułów", () => {
  it("kolejność i teksty z makiet NWSidebar (web) i MNModules (telefon)", () => {
    expect(CATALOG).toEqual([
      { key: "books", desc: "Czytane, przeczytane, oceny i notatki", phoneDesc: "Czytam, przeczytane, na później" },
      { key: "projects", desc: "Projekty z etapami, terminami i zadaniami", phoneDesc: "Studia, własne, klienci" },
      { key: "websites", desc: "Strony klientów, domeny i odnowienia", phoneDesc: "Strony klientów i własne" },
    ]);
  });
});
