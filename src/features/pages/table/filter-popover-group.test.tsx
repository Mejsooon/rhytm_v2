import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FilterPopover } from "./filter-popover";

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  delete (window as { matchMedia?: unknown }).matchMedia;
});

function pokaz(value: string | null, onChange = vi.fn()) {
  render(
    <FilterPopover
      fields={[]}
      filters={[]}
      today="2026-11-17"
      rows={[]}
      shown={0}
      total={0}
      open
      onOpenChange={vi.fn()}
      onChange={vi.fn()}
      triggerClassName=""
      group={{ value, options: [{ id: "a", label: "Status", how: "jak opcje" }, { id: "b", label: "Ocena", how: "od najwyższej" }], onChange }}
    />,
  );
  return onChange;
}

describe("arkusz „Filtr i widok” — grupowanie", () => {
  it("ma „Grupuj według” z „Bez grupowania” i dopiskami; wybór woła onChange", async () => {
    const onChange = pokaz("a");
    const arkusz = screen.getByRole("dialog", { name: "Filtr i widok" });
    const grupy = within(arkusz).getByRole("radiogroup", { name: "Grupuj według" });
    expect(within(grupy).getByRole("radio", { name: /Status.*jak opcje/ })).toBeChecked();
    await userEvent.click(within(grupy).getByRole("radio", { name: /Ocena.*od najwyższej/ }));
    expect(onChange).toHaveBeenCalledWith("b");
    await userEvent.click(within(grupy).getByRole("radio", { name: "Bez grupowania" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("grupowanie po kolumnie spoza listy (ukrytej) nie udaje „Bez grupowania”; jest podpowiedź", () => {
    pokaz("ukryta");
    for (const r of screen.getAllByRole("radio")) expect(r).not.toBeChecked();
    expect(screen.getByText("Grupować można po każdej kolumnie oprócz Sekretu. Ocena od najwyższej, data po miesiącach.")).toBeInTheDocument();
  });
});

describe("„Wyczyść” w arkuszu (CMFilterSheet)", () => {
  it("zdejmuje też grupowanie", async () => {
    const onChange = pokaz("a");
    await userEvent.click(screen.getByRole("button", { name: "Wyczyść" }));
    expect(onChange).toHaveBeenCalledWith(null);
  });
});
