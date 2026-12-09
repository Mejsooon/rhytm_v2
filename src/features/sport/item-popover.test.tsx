import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { ItemPopover } from "./item-popover";
import type { SportItem } from "./model";
import { daneSportu, SESJA_PUSH, SZABLON_PUSH } from "./sport-test-data";

const DLUGI = "s:a1000000-0000-4000-8000-000000000015";
const PLAN_BIEGU = "s:a1000000-0000-4000-8000-000000000017";
const PLAN_PUSH = `t:${SZABLON_PUSH}:2026-11-19`;

function wyrenderuj(klucz: string, zmiany: Partial<SportItem> = {}, over: { nowMin?: number; record?: boolean } = {}) {
  const dane = daneSportu();
  const item = { ...(dane.items.find((i) => i.key === klucz) as SportItem), ...zmiany };
  const wlasciwosci = {
    item,
    dane: { exercises: dane.exercises, setsHistory: dane.setsHistory, templates: dane.templates, profile: dane.profile },
    today: dane.today,
    nowMin: over.nowMin ?? 600,
    record: over.record ?? false,
    openLeft: false,
    openUp: false,
    onClose: vi.fn(),
    onEdit: vi.fn(),
    onResult: vi.fn(),
    onStartGym: vi.fn(),
    onReschedule: vi.fn(),
    onSkip: vi.fn(),
    onRestore: vi.fn(),
    onDelete: vi.fn(),
  };
  render(<ItemPopover {...wlasciwosci} />);
  return { ...wlasciwosci, dymek: screen.getByRole("dialog") };
}

// Wartość faktu po jego etykiecie (dt → dd)
const fakt = (dymek: HTMLElement, k: string) => within(dymek).getByText(k).nextElementSibling?.textContent;

describe("ItemPopover", () => {
  it("zrobiony bieg: plakietki, termin, fakty, wysiłek, notatka; „Edytuj” i „Usuń”", async () => {
    const w = wyrenderuj(DLUGI, {}, { record: true });
    expect(w.dymek).toHaveTextContent("Bieg");
    expect(w.dymek).toHaveTextContent("rekord");
    expect(w.dymek).toHaveTextContent("niedziela, 15 listopada · 09:00–10:10");
    expect(w.dymek).toHaveTextContent("Zrobiony");
    expect(fakt(w.dymek, "Dystans")).toBe("12,0 km");
    expect(fakt(w.dymek, "Tempo")).toBe("5:51 /km");
    expect(fakt(w.dymek, "Czas")).toBe("1:10:12");
    expect(fakt(w.dymek, "Kcal")).toBe("≈ 912");
    expect(w.dymek).toHaveTextContent("7/10");
    expect(w.dymek).toHaveTextContent("Ostatnie 2 km mocniej, nogi dobrze.");
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Edytuj" }));
    expect(w.onEdit).toHaveBeenCalledWith(w.item);
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Usuń" }));
    expect(w.onDelete).toHaveBeenCalledWith(w.item);
    expect(w.onClose).toHaveBeenCalled();
  });

  it("zrobiona siłownia: Serie / Objętość / Czas / Szablon i link „Podsumowanie”", () => {
    const { dymek } = wyrenderuj(`s:${SESJA_PUSH}`);
    expect(dymek).toHaveTextContent("Siłownia");
    expect(fakt(dymek, "Serie")).toBe("3 serie");
    expect(fakt(dymek, "Objętość")).toBe("652,5 kg");
    expect(fakt(dymek, "Szablon")).toBe("—");
    expect(within(dymek).getByRole("link", { name: "Podsumowanie" })).toHaveAttribute("href", `/sport/trening/${SESJA_PUSH}`);
  });

  it("planowany bieg: „plan …”, tempo z bloku; „Zapisz wynik”, „Zmień termin”, „Pomiń”", async () => {
    const w = wyrenderuj(PLAN_BIEGU);
    expect(w.dymek).toHaveTextContent("Zaplanowany");
    expect(fakt(w.dymek, "Dystans")).toBe("plan 10,0 km");
    expect(fakt(w.dymek, "Tempo")).toBe("6:00 /km");
    expect(fakt(w.dymek, "Czas")).toBe("—");
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Zapisz wynik" }));
    expect(w.onResult).toHaveBeenCalledWith(w.item);
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Zmień termin" }));
    expect(w.onReschedule).toHaveBeenCalledWith(w.item);
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Pomiń" }));
    expect(w.onSkip).toHaveBeenCalledWith(w.item);
  });

  it("plan z szablonu: serie szablonu i „Zacznij trening” tworzy trening", async () => {
    const w = wyrenderuj(PLAN_PUSH);
    expect(fakt(w.dymek, "Serie")).toBe("7 serii");
    expect(fakt(w.dymek, "Szablon")).toBe("Push");
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Zacznij trening" }));
    expect(w.onStartGym).toHaveBeenCalledWith({ date: "2026-11-19", start: "15:00", templateId: SZABLON_PUSH });
  });

  it("trwający: „Trwa, do 17:00”, „Oznacz jako zrobiony” i „Zapisz wynik”", async () => {
    const w = wyrenderuj(PLAN_BIEGU, {}, { nowMin: 16 * 60 + 20 });
    expect(w.dymek).toHaveTextContent("Trwa, do 17:00");
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Oznacz jako zrobiony" }));
    expect(w.onResult).toHaveBeenCalledWith(w.item);
    expect(within(w.dymek).getByRole("button", { name: "Zapisz wynik" })).toBeInTheDocument();
  });

  it("pominięty: „Przywróć do planu”", async () => {
    const w = wyrenderuj(PLAN_BIEGU, { skippedAt: "2026-11-17T08:00:00Z" });
    expect(w.dymek).toHaveTextContent("Pominięty");
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Przywróć do planu" }));
    expect(w.onRestore).toHaveBeenCalledWith(w.item);
    expect(within(w.dymek).queryByRole("button", { name: "Usuń" })).not.toBeInTheDocument();
  });

  it("plan z minionego dnia (bez skipped_at): „Pominięty”, ale bez „Przywróć do planu”", () => {
    const { dymek } = wyrenderuj(PLAN_BIEGU, { date: "2026-11-16" });
    expect(dymek).toHaveTextContent("Pominięty");
    expect(within(dymek).queryByRole("button", { name: "Przywróć do planu" })).not.toBeInTheDocument();
  });

  it("inny sport: Czas / Kcal / Dystans / Sport; ✕ zamyka", async () => {
    const w = wyrenderuj(DLUGI, { kind: "other", title: "Tenis", color: "#2563eb", distanceKm: null, kcal: 655 });
    expect(fakt(w.dymek, "Kcal")).toBe("≈ 655");
    expect(fakt(w.dymek, "Dystans")).toBe("—");
    expect(fakt(w.dymek, "Sport")).toBe("Tenis");
    await userEvent.click(within(w.dymek).getByRole("button", { name: "Zamknij" }));
    expect(w.onClose).toHaveBeenCalled();
  });
});
