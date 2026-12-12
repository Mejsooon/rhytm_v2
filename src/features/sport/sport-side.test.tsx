import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { SportItem } from "./model";
import { bieg, daneSportu, WYCISKANIE } from "./sport-test-data";
import { SportSide } from "./sport-side";

const BIEG_DZIS = "a1000000-0000-4000-8000-000000000017";

// Wtorek 17.11: bieg 10 km o 16:00 (60 min) i Push w czwartek
function karta(nowMin: number, items?: (i: SportItem[]) => SportItem[], busy = false) {
  const dane = daneSportu();
  const akcje = { onResult: vi.fn(), onMissed: vi.fn(), onSkip: vi.fn(), onReschedule: vi.fn() };
  render(<SportSide items={items ? items(dane.items) : dane.items} dane={dane} clock={{ today: dane.today, nowMin }} busy={busy} {...akcje} />);
  return { dane, ...akcje };
}
const pasek = () => screen.getByRole("progressbar");

describe("karta Teraz", () => {
  it("po godzinie końca karta pokazuje do potwierdzenia i te same przyciski", async () => {
    const { onResult, onMissed } = karta(18 * 60);
    expect(screen.queryByRole("progressbar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako zrobiony" }));
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako niezrobiony" }));
    expect(onResult.mock.calls.map((w) => [w[0].title, w[1]])).toEqual([["Spokojny", "save"], ["Spokojny", "done"]]);
    expect(onMissed).toHaveBeenCalledOnce();
  });

  it("minutę przed końcem trening jeszcze trwa", () => {
    karta(16 * 60 + 59);
    expect(pasek()).toHaveAttribute("aria-valuenow", "59");
    expect(pasek()).toHaveAttribute("aria-valuemax", "60");
  });

  it("w minucie końca nie ma już postępu", () => {
    karta(17 * 60);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("button", { name: "Oznacz jako zrobiony" })).toBeInTheDocument();
  });

  it("wczorajszy trening przez północ liczy postęp od wczorajszej godziny", () => {
    // 23:30–00:30, teraz 00:10
    karta(10, (i) => [...i, bieg("noc", "2026-11-16", { title: "Nocny", planned: true, startMin: 23 * 60 + 30, durationMin: 60 })]);
    expect(pasek()).toHaveAttribute("aria-valuenow", "40");
    expect(pasek()).toHaveAttribute("aria-valuemax", "60");
    expect(pasek()).toHaveAccessibleName("Minęło 40 z 60 minut");
  });

  it("tempo planu pojawia się tylko przy prawdziwym czasie końca", () => {
    karta(16 * 60 + 20, (i) => i.map((x) => (x.sessionId === BIEG_DZIS ? { ...x, endLocal: "2026-11-17T17:00:00" } : x)));
    expect(screen.getByText(/w tempie 6:00/)).toBeInTheDocument();
  });

  it("bez godziny końca nie ma tempa", () => {
    karta(16 * 60 + 20);
    expect(screen.queryByText(/w tempie/)).toBeNull();
  });

  it("dwa trwające lub do potwierdzenia: pierwszy trwa, przycisk przełącza na kolejny", async () => {
    const { onResult } = karta(16 * 60 + 20, (i) => [...i, bieg("rano", "2026-11-17", { title: "Rano", planned: true, startMin: 8 * 60, durationMin: 60 })]);
    // pierwszy: trwający (z postępem)
    expect(pasek()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Jeszcze 1 do potwierdzenia" }));
    expect(screen.queryByRole("progressbar")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Zapisz wynik" }));
    expect(onResult.mock.calls[0][0].title).toBe("Rano");
    // kolejne kliknięcie wraca do trwającego
    await userEvent.click(screen.getByRole("button", { name: "Jeszcze 1 do potwierdzenia" }));
    expect(pasek()).toBeInTheDocument();
  });

  it("z jednym treningiem nie ma przycisku przełączania", () => {
    karta(16 * 60 + 20);
    expect(screen.queryByRole("button", { name: /^Jeszcze/ })).toBeNull();
  });

  it("gdy nic nie trwa, karta pokazuje następny trening", async () => {
    const { onReschedule, onSkip } = karta(12 * 60);
    expect(screen.getByRole("heading", { name: "Następny trening" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Teraz" })).toBeNull();
    await userEvent.click(screen.getAllByRole("button", { name: /^Zmień termin/ })[0]);
    await userEvent.click(screen.getAllByRole("button", { name: /^Pomiń/ })[0]);
    expect(onReschedule.mock.calls[0][0].title).toBe("Spokojny");
    expect(onSkip.mock.calls[0][0].title).toBe("Spokojny");
  });

  it("po zapisaniu wyniku karta pokazuje Dziś zrobione", () => {
    karta(18 * 60, (i) =>
      i.map((x) => (x.sessionId === BIEG_DZIS ? bieg(BIEG_DZIS, "2026-11-17", { startMin: 16 * 60, durationMin: 60, distanceKm: 10, durationS: 3300, difficulty: 7 }) : x)),
    );
    expect(screen.getByRole("heading", { name: "Dziś zrobione" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Następny trening" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Teraz" })).toBeNull();
  });

  it("gdy zapis trwa, wszystkie przyciski kart i listy są wyłączone", () => {
    karta(16 * 60 + 20, undefined, true);
    const przyciski = [
      ...within(screen.getByRole("region", { name: "Teraz" })).getAllByRole("button"),
      ...within(screen.getByRole("region", { name: /Nadchodzące/ })).getAllByRole("button"),
    ];
    expect(przyciski.length).toBeGreaterThanOrEqual(5);
    for (const p of przyciski) expect(p).toBeDisabled();
  });
});

describe("Nadchodzące i Rekordy", () => {
  it("pokazuje najwyżej 5 treningów z 14 dni, a licznik wszystkie z zakresu", () => {
    const plan = [18, 19, 20, 21, 22, 23, 24].map((d) => bieg(`p${d}`, `2026-11-${d}`, { title: `Plan ${d}`, planned: true, distanceKm: 5, startMin: 600 }));
    plan.push(bieg("daleko", "2026-12-20", { title: "Daleko", planned: true, startMin: 600 }));
    karta(12 * 60, (i) => [...i, ...plan]);
    const lista = screen.getByRole("region", { name: /Nadchodzące/ });
    expect(lista).toHaveTextContent(/Nadchodzące\s*9/);
    expect(within(lista).getAllByRole("listitem")).toHaveLength(5);
    expect(within(lista).queryByRole("button", { name: /Daleko/ })).toBeNull();
  });

  it("przyciski w liście mają w nazwie trening i dzień", () => {
    karta(12 * 60);
    const lista = screen.getByRole("region", { name: /Nadchodzące/ });
    expect(within(lista).getByRole("button", { name: "Zmień termin: Push, czw. 19.11" })).toBeInTheDocument();
    expect(within(lista).getByRole("button", { name: "Pomiń: Push, czw. 19.11" })).toBeInTheDocument();
  });

  it("rekord biegu prowadzi do /sport/bieg, siłowy do ćwiczenia", () => {
    karta(12 * 60);
    const rekordy = screen.getByRole("region", { name: /Rekordy/ });
    expect(rekordy.querySelector('a[href="/sport/bieg"]')).not.toBeNull();
    expect(rekordy.querySelector(`a[href="/sport/cwiczenia/${WYCISKANIE}"]`)).not.toBeNull();
  });

  it("nazwa rekordu zaczyna się małą literą, ale skrót zostaje", () => {
    karta(12 * 60);
    const rekordy = screen.getByRole("region", { name: /Rekordy/ });
    const bieg = rekordy.querySelector('a[href="/sport/bieg"]')!;
    const sila = rekordy.querySelector(`a[href="/sport/cwiczenia/${WYCISKANIE}"]`)!;
    expect(bieg.getAttribute("title")).toMatch(/ · najdłuższy bieg$/);
    expect(sila.getAttribute("title")).toMatch(/ · wyciskanie na ławce · 1RM$/);
  });

  it("puste konto nie psuje kart", () => {
    const dane = daneSportu({ items: [], exercises: [], setsHistory: [], templates: [] });
    render(<SportSide items={[]} dane={dane} clock={{ today: dane.today, nowMin: 720 }} busy={false} onResult={vi.fn()} onMissed={vi.fn()} onSkip={vi.fn()} onReschedule={vi.fn()} />);
    expect(within(screen.getByRole("region", { name: /Rekordy/ })).queryAllByRole("link")).toHaveLength(0);
    expect(within(screen.getByRole("region", { name: /Nadchodzące/ })).queryAllByRole("listitem")).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/NaN/);
  });
});
