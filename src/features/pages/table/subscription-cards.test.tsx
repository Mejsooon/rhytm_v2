import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { subscriptionCards, SubscriptionCards } from "./subscription-cards";
import { stronaTestowa, SUBSKRYPCJE } from "./test-page";

const { fields, rows } = stronaTestowa("subscriptions", "Subskrypcje", SUBSKRYPCJE).blocks[0];
const DZIS = "2026-11-15";

describe("karty Subskrypcji", () => {
  it("4 stałe karty; „Aktywne” liczy zaznaczone wiersze z liczby wszystkich", () => {
    const [m, r, n, a] = subscriptionCards(fields, rows, DZIS);
    expect([m.label, r.label, n.label, a.label]).toEqual([
      "Miesięcznie łącznie",
      "Rocznie łącznie",
      "Najbliższe odnowienie",
      "Aktywne",
    ]);
    const aktywne = SUBSKRYPCJE.filter((w) => w.Aktywna !== false).length;
    expect(a.value).toBe(String(aktywne));
    expect(a.sub).toBe(`z ${SUBSKRYPCJE.length} subskrypcji w tabeli`);
    expect(m.value).toMatch(/ zł$/);
    expect(r.sub).toBe("roczne liczone jako 1/12 na miesiąc");
    expect(n.sub).toMatch(/^\d{2}\.\d{2}\.\d{4} · .+ · .+ zł$/);
    expect(n.href).toMatch(/^\/kalendarz\?widok=tydzien&data=/);
  });

  it("telefon ma krótsze etykiety i podpisy", () => {
    const [m, r] = subscriptionCards(fields, rows, DZIS, true);
    expect([m.label, r.label, r.sub]).toEqual(["Miesięcznie", "Rocznie", "miesięczne × 12"]);
  });

  it("bez wierszy: zera i kreska, bez linku; karty bez żadnych przycisków", () => {
    render(<SubscriptionCards fields={fields} rows={[]} today={DZIS} />);
    expect(screen.getAllByTestId("karta")).toHaveLength(4);
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
