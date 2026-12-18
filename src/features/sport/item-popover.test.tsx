import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Popover } from "@/components/ui/popover";
import { ItemPopover } from "./item-popover";
import type { SportItem } from "./model";
import { sportData, SESSION_PUSH, TEMPLATE_PUSH } from "./sport-test-data";

const PLAN = `t:${TEMPLATE_PUSH}:2026-11-19`;
const BIEG_DZIS = "s:a1000000-0000-4000-8000-000000000017";

// Wtorek 17.11, 16:20: trwa bieg z 16:00
function dymek(klucz: string, zmiany: Partial<SportItem> = {}) {
  const dane = sportData();
  const item = { ...dane.items.find((i) => i.key === klucz)!, ...zmiany };
  const akcje = {
    onOpen: vi.fn(),
    onDelete: vi.fn(),
    onResult: vi.fn(),
    onReschedule: vi.fn(),
    onSkip: vi.fn(),
    onMissed: vi.fn(),
    onMove: vi.fn(),
    onRestore: vi.fn(),
  };
  const onClose = vi.fn();
  const { unmount } = render(
    <Popover open>
      <ItemPopover item={item} dane={dane} clock={{ today: dane.today, nowMin: 16 * 60 + 20 }} record={false} busy={false} onClose={onClose} {...akcje} />
    </Popover>,
  );
  const okno = screen.getByRole("dialog", { name: item.title });
  return { item, unmount, onClose, ...akcje, klik: (nazwa: string) => userEvent.click(within(okno).getByRole("button", { name: nazwa })), okno };
}

describe("dymek treningu", () => {
  it("niezrobiony z przyszłą datą ma Przywróć do planu, z minioną Przenieś na inny dzień", async () => {
    const pominiety = { sessionId: "p1", skippedAt: "2026-11-17T10:00:00Z" };
    const przyszly = dymek(PLAN, pominiety);
    expect(within(przyszly.okno).queryByRole("button", { name: "Przenieś na inny dzień" })).toBeNull();
    await przyszly.klik("Przywróć do planu");
    expect(przyszly.onRestore).toHaveBeenCalledWith(przyszly.item);
    przyszly.unmount();

    const miniony = dymek(PLAN, { ...pominiety, date: "2026-11-05" });
    expect(within(miniony.okno).queryByRole("button", { name: "Przywróć do planu" })).toBeNull();
    await miniony.klik("Przenieś na inny dzień");
    expect(miniony.onMove).toHaveBeenCalledWith(miniony.item);
  });

  it("miniony niewpisany dzień szablonu też da się tylko przenieść albo wpisać", () => {
    const { okno } = dymek(PLAN, { date: "2026-11-05" });
    expect(within(okno).queryByRole("button", { name: "Przywróć do planu" })).toBeNull();
    expect(within(okno).getByRole("button", { name: "Przenieś na inny dzień" })).toBeInTheDocument();
    expect(within(okno).getByRole("button", { name: "Zapisz wynik" })).toBeInTheDocument();
  });

  it("trwający: zrobiony, wynik albo niezrobione", async () => {
    const d = dymek(BIEG_DZIS);
    await d.klik("Oznacz jako zrobiony");
    expect(d.onResult).toHaveBeenLastCalledWith(d.item, "done");
    await d.klik("Zapisz wynik");
    expect(d.onResult).toHaveBeenLastCalledWith(d.item, "save");
    await d.klik("Niezrobione");
    expect(d.onMissed).toHaveBeenCalledWith(d.item);
    expect(d.onClose).toHaveBeenCalledTimes(3);
  });

  it("zaplanowany: start, termin i pominięcie", async () => {
    const d = dymek(PLAN);
    await d.klik("Zacznij trening");
    expect(d.onResult).toHaveBeenCalledWith(d.item, "save");
    await d.klik("Edytuj");
    expect(d.onReschedule).toHaveBeenCalledWith(d.item);
    await d.klik("Pomiń");
    expect(d.onSkip).toHaveBeenCalledWith(d.item);
  });

  it("zrobiony: siłownia prowadzi do podsumowania, Usuń usuwa", async () => {
    const d = dymek(`s:${SESSION_PUSH}`);
    expect(within(d.okno).getByRole("link", { name: "Podsumowanie" })).toHaveAttribute("href", `/sport/trening/${SESSION_PUSH}`);
    await d.klik("Usuń");
    expect(d.onDelete).toHaveBeenCalledWith([d.item]);
  });

  it("kcal: plan szablonu z czasu ćwiczeń, zrobiony z wyniku, bez czasu prośba o uzupełnienie", () => {
    const kcal = (klucz: string, zmiany?: Partial<SportItem>) => {
      const d = dymek(klucz, zmiany);
      const tekst = within(d.okno).getByText("Kcal").nextSibling?.textContent;
      d.unmount();
      return tekst;
    };
    // 5 + 4 × 2,75 + 3 × 2,25 = 23 min, a nie 90 min bloku
    expect(kcal(PLAN)).toBe("plan ≈ 110");
    expect(kcal(BIEG_DZIS)).toBe("—");
    expect(kcal(BIEG_DZIS, { date: "2026-11-18" })).toBe("plan ≈ 720");
    expect(kcal(`s:${SESSION_PUSH}`, { kcal: 370 })).toBe("≈ 370");
    expect(kcal(`s:${SESSION_PUSH}`)).toBe("uzupełnij czas");
    expect(kcal(`s:${SESSION_PUSH}`, { endLocal: "2026-11-12T17:30:00" })).toBe("≈ 540");
  });
});
