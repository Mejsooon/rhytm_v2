import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SportItem } from "./model";
import { SportHistory } from "./sport-history";
import { bieg, daneSportu } from "./sport-test-data";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function Historia({ items, month = "2026-11" }: { items?: SportItem[]; month?: string }) {
  const [tryb, setTryb] = useState<"list" | "calendar">("list");
  const [wybrany, setWybrany] = useState<string | null>(null);
  const dane = daneSportu();
  const nic = vi.fn();
  return (
    <SportHistory
      items={items ?? dane.items}
      dane={dane}
      clock={{ today: dane.today, nowMin: dane.nowMin }}
      month={month}
      mode={tryb}
      onMode={setTryb}
      selectedKey={wybrany}
      onSelect={setWybrany}
      busy={false}
      onOpen={nic}
      onDelete={nic}
      onResult={nic}
      onReschedule={nic}
      onSkip={nic}
      onMissed={nic}
      onMove={nic}
      onAdd={nic}
      onRestore={nic}
    />
  );
}
const wiersze = () => screen.getAllByRole("row").slice(1);

describe("historia treningów", () => {
  it("filtry zawężają tabelę, liczą się na przycisku i dają się wyczyścić", async () => {
    render(<Historia />);
    const wszystkie = wiersze().length;
    await userEvent.click(screen.getByRole("button", { name: /^Filtry/ }));
    const okno = screen.getByRole("dialog", { name: "Filtry treningów" });
    await userEvent.click(within(okno).getByRole("radio", { name: "7+" }));
    await userEvent.click(within(okno).getByRole("switch", { name: "Tylko z notatką" }));
    expect(wiersze()).toHaveLength(2);
    expect(screen.getByRole("button", { name: /^Filtry/ })).toHaveTextContent("2");
    await userEvent.click(within(okno).getByRole("button", { name: "Wyczyść" }));
    expect(wiersze()).toHaveLength(wszystkie);
  });

  it("sortowanie po nazwie zaczyna od A, po dystansie od najdłuższego", async () => {
    render(<Historia />);
    await userEvent.click(screen.getByRole("button", { name: "Sortuj" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Nazwa" }));
    await userEvent.keyboard("{Escape}");
    expect(wiersze()[0]).toHaveTextContent("Długi bieg");
    await userEvent.click(screen.getByRole("button", { name: "Sortuj: nazwa" }));
    await userEvent.click(screen.getByRole("menuitemradio", { name: "Dystans" }));
    await userEvent.keyboard("{Escape}");
    expect(wiersze()[0]).toHaveTextContent("12,0 km");
  });

  it("szukanie przeszukuje całą historię i pokazuje najwyżej 200 wierszy z liczbą wszystkich", async () => {
    const stare = Array.from({ length: 230 }, (_, n) => bieg(`stary${n}`, `2025-0${1 + (n % 9)}-11`, { title: "Rozruch", distanceKm: 5, durationS: 1800 }));
    render(<Historia items={stare} />);
    expect(screen.getByText("Brak treningów dla tych filtrów")).toBeInTheDocument();
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "r");
    expect(wiersze()).toHaveLength(200);
    expect(screen.getByText(/pokazano 200 z 230/)).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /^Bieg/ })).toHaveTextContent("230");
  });

  it("w kalendarzu zakładki przy szukaniu liczą tylko pokazywany miesiąc", async () => {
    const stary = bieg("stary", "2025-01-11", { title: "Długi bieg", distanceKm: 5, durationS: 1800 });
    render(<Historia items={[...daneSportu().items, stary]} />);
    await userEvent.type(screen.getByRole("textbox", { name: "Szukaj treningów" }), "długi");
    expect(screen.getByRole("tab", { name: /^Bieg/ })).toHaveTextContent("Bieg2");
    await userEvent.click(screen.getByRole("radio", { name: "Kalendarz" }));
    expect(screen.getByRole("tab", { name: /^Bieg/ })).toHaveTextContent("Bieg1");
  });

  it("nagłówek zaznacza wszystkie, a zmiana zakładki albo miesiąca czyści zaznaczenie", async () => {
    const { rerender } = render(<Historia />);
    const naglowek = () => screen.getByRole("checkbox", { name: "Zaznacz wszystkie widoczne" });
    await userEvent.click(naglowek());
    expect(screen.getByRole("button", { name: "Usuń zaznaczone" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: /^Bieg/ }));
    expect(screen.queryByRole("button", { name: "Usuń zaznaczone" })).toBeNull();
    await userEvent.click(naglowek());
    rerender(<Historia month="2026-10" />);
    rerender(<Historia />);
    expect(screen.queryByRole("button", { name: "Usuń zaznaczone" })).toBeNull();
  });

  it("strzałki na krawędzi nagłówka zmieniają szerokość kolumny do minimum", async () => {
    render(<Historia />);
    const krawedz = screen.getByRole("separator", { name: "Zmień szerokość kolumny Data" });
    krawedz.focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(krawedz).toHaveAttribute("aria-valuenow", "128");
    await userEvent.keyboard("{ArrowLeft>6/}");
    expect(krawedz).toHaveAttribute("aria-valuenow", "90");
    await userEvent.click(screen.getByRole("button", { name: "Przywróć szerokości kolumn" }));
    expect(krawedz).toHaveAttribute("aria-valuenow", "118");
  });

  it("miesiąc zmieniają strzałki, na liście i w kalendarzu", async () => {
    render(<Historia month="2026-12" />);
    for (const widok of ["Kalendarz", "Lista"]) {
      await userEvent.click(screen.getByRole("radio", { name: widok }));
      expect(screen.getByRole("link", { name: "Poprzedni miesiąc" })).toHaveAttribute("href", "/sport?miesiac=2026-11");
      expect(screen.getByRole("link", { name: "Następny miesiąc" })).toHaveAttribute("href", "/sport?miesiac=2027-01");
      expect(screen.getByRole("link", { name: "Dziś" })).toHaveAttribute("href", "/sport?miesiac=2026-11");
    }
  });
});
