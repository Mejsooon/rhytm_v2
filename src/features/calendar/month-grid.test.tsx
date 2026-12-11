import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { buildMonthGrid } from "@/components/controls/calendar-math";
import type { OccStatus, TodayBlock } from "@/features/today/status-model";
import type { CategoryRow, RenewalItem } from "./load-calendar";
import { planZSzablonu, trening } from "./fixtures";
import { MonthGrid } from "./month-grid";
import type { Occurrence } from "./occurrences";

const dni = buildMonthGrid(2026, 10, "mon").map((c) => c.date);

const kategorie: CategoryRow[] = [
  {
    id: "c1",
    name: "Studia",
    color: "#0070f3",
    hidden: false,
    is_system: false,
    position: 1,
    user_id: "u1",
    created_at: null,
  },
];

function wystapienie(
  id: string,
  date: string,
  startMin: number,
  nadpisz: Partial<Occurrence> = {},
): Occurrence {
  return {
    key: `${id}:${date}`,
    blockId: id,
    date,
    startMin,
    durationMin: 60,
    title: `Wpis ${id}`,
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
    ...nadpisz,
  };
}

function wyrenderuj(
  occurrences: Occurrence[],
  nadpisz: Partial<Parameters<typeof MonthGrid>[0]> = {},
) {
  const onDayClick = vi.fn();
  const onEntryClick = vi.fn();
  render(
    <MonthGrid
      days={dni}
      month0={10}
      occurrences={occurrences}
      categories={kategorie}
      statuses={new Map()}
      today="2026-11-17"
      clock="24"
      onDayClick={onDayClick}
      onEntryClick={onEntryClick}
      {...nadpisz}
    />,
  );
  return { onDayClick, onEntryClick };
}

describe("MonthGrid", () => {
  it("pokazuje nagłówki dni od poniedziałku (jak w makiecie, z kropką) i 42 komórki", () => {
    wyrenderuj([]);
    const naglowki = screen
      .getAllByTestId("nazwa-dnia")
      .map((e) => e.textContent);
    expect(naglowki).toEqual(["pon.", "wt.", "śr.", "czw.", "pt.", "sob.", "niedz."]);
    expect(screen.getAllByTestId(/^komorka-/)).toHaveLength(42);
  });

  it("tydzień od niedzieli: pierwsza kolumna to niedziela", () => {
    wyrenderuj([], { days: buildMonthGrid(2026, 10, "sun").map((c) => c.date) });
    expect(screen.getAllByTestId("nazwa-dnia")[0]).toHaveTextContent("niedz.");
    expect(screen.getAllByTestId(/^komorka-/)[0]).toHaveAttribute("data-day", "2026-11-01");
  });

  it("numer dnia to link do widoku dnia; dziś w czarnym kółku", () => {
    wyrenderuj([]);
    const dzis = screen.getByTestId("numer-2026-11-17");
    expect(dzis).toHaveAttribute("href", "/kalendarz?widok=dzien&data=2026-11-17");
    expect(dzis).toHaveAccessibleName("Pokaż dzień 17 listopada");
    expect(dzis).toHaveClass("bg-[#18181b]", "text-white", "rounded-full");
    expect(screen.getByTestId("numer-2026-11-18")).not.toHaveClass("bg-[#18181b]");
  });

  it("komórka z 3 wpisami pokazuje wszystkie 3 i bez „więcej”", () => {
    const wpisy = [1, 2, 3].map((i) =>
      wystapienie(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    wyrenderuj(wpisy);
    const komorka = screen.getByTestId("komorka-2026-11-18");
    expect(
      within(komorka).getAllByRole("button", { name: /Wpis/ }),
    ).toHaveLength(3);
    expect(within(komorka).queryByRole("link", { name: /więcej/ })).toBeNull();
  });

  it("komórka z 5 wpisami pokazuje 3 i „+2 więcej”", () => {
    const wpisy = [1, 2, 3, 4, 5].map((i) =>
      wystapienie(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    wyrenderuj(wpisy);
    const komorka = screen.getByTestId("komorka-2026-11-18");
    expect(
      within(komorka).getAllByRole("button", { name: /Wpis/ }),
    ).toHaveLength(3);
    expect(
      within(komorka).getByRole("link", { name: "+2 więcej" }),
    ).toBeInTheDocument();
  });

  it("„+2 więcej” prowadzi do widoku dnia", () => {
    const wpisy = [1, 2, 3, 4, 5].map((i) =>
      wystapienie(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    wyrenderuj(wpisy);
    expect(screen.getByRole("link", { name: "+2 więcej" })).toHaveAttribute(
      "href",
      "/kalendarz?widok=dzien&data=2026-11-18",
    );
  });

  it("wpis ma godzinę wg zegara profilu, klucz wystąpienia i nazwę dostępną z datą i stanem", () => {
    wyrenderuj([wystapienie("b1", "2026-11-18", 13 * 60 + 30, { recurring: true })], {
      clock: "12",
    });
    const wpis = screen.getByRole("button", { name: /Wpis b1/ });
    expect(wpis).toHaveAttribute("data-occurrence-key", "b1:2026-11-18");
    expect(wpis).toHaveAttribute("title", "1:30 PM Wpis b1");
    expect(wpis).toHaveTextContent("1:30 PMWpis b1");
    expect(wpis).toHaveAccessibleName("Wpis b1, Środa 18 listopada 1:30 PM–2:30 PM, Zaplanowane, cykliczny");
  });

  it("wpis w odcieniu kategorii z kropką; zaznaczony ma czarny pierścień, a fokus to outline", () => {
    wyrenderuj([wystapienie("b1", "2026-11-18", 480)], {
      activeEntryKey: "b1:2026-11-18",
    });
    const wpis = screen.getByRole("button", { name: /Wpis b1/ });
    // odcien(#0070f3): tło 8% koloru na bieli, ramka 26%
    expect(wpis.style.background).toBe("rgb(235, 244, 254)");
    expect(wpis.style.border).toBe("1px solid rgb(189, 218, 252)");
    expect(wpis.style.boxShadow).toBe("rgb(24, 24, 27) 0px 0px 0px 2px");
    expect(wpis.className).toContain("focus-visible:outline-ring");
    expect(wpis).toHaveAttribute("aria-expanded", "true");
    expect(wpis.querySelector("span[aria-hidden]")).toHaveStyle({ background: "#0070f3" });
  });

  it("wpis bez kategorii ma kolor #a3a3a3", () => {
    wyrenderuj([wystapienie("b1", "2026-11-18", 480, { categoryId: null })]);
    const wpis = screen.getByRole("button", { name: /Wpis b1/ });
    expect(wpis.querySelector("span[aria-hidden]")).toHaveStyle({ background: "#a3a3a3" });
    expect(wpis.style.border).toContain("solid");
  });

  it("miesiąc: ✓/× przy wpisach wg statusu i „zrobione/wszystkie” tylko dla dni przeszłych", () => {
    const st: [string, OccStatus][] = [
      ["b1:2026-11-10", "done"],
      ["b2:2026-11-10", "missed"],
      ["b3:2026-11-10", "partial"],
      ["b4:2026-11-10", "planned"],
      ["b5:2026-11-17", "done"],
      ["b6:2026-11-18", "planned"],
    ];
    const wpisy = [
      wystapienie("b1", "2026-11-10", 480),
      wystapienie("b2", "2026-11-10", 540),
      wystapienie("b3", "2026-11-10", 600),
      wystapienie("b4", "2026-11-10", 420),
      wystapienie("b5", "2026-11-17", 480),
      wystapienie("b6", "2026-11-18", 480),
    ];
    wyrenderuj(wpisy, {
      statuses: new Map(st.map(([key, status]) => [key, { key, status } as TodayBlock])),
    });
    // Dzień przeszły: 2 z 3 rozstrzygniętych (planned nie liczy się); dziś i przyszłość bez podsumowania
    expect(screen.getByTestId("podsumowanie-2026-11-10")).toHaveTextContent("2/3");
    expect(screen.queryByTestId("podsumowanie-2026-11-17")).toBeNull();
    expect(screen.queryByTestId("podsumowanie-2026-11-18")).toBeNull();
    // Dni sąsiednich miesięcy bez wpisów nie mają podsumowania
    expect(screen.queryByTestId("podsumowanie-2026-10-27")).toBeNull();
    const zrobiony = screen.getByRole("button", { name: /^Wpis b1/ });
    expect(zrobiony).toHaveTextContent("✓");
    expect(zrobiony).toHaveAccessibleName(/, Zrobione$/);
    expect(screen.getByRole("button", { name: /^Wpis b2/ })).toHaveTextContent("×");
    expect(screen.getByRole("button", { name: /^Wpis b4/ })).not.toHaveTextContent(/[✓×]/);
  });

  it("klik w „+2 więcej” woła onMoreClick", async () => {
    const onMoreClick = vi.fn();
    const wpisy = [1, 2, 3, 4, 5].map((i) =>
      wystapienie(`b${i}`, "2026-11-18", 480 + i * 60),
    );
    wyrenderuj(wpisy, { onMoreClick });
    await userEvent.click(screen.getByRole("link", { name: "+2 więcej" }));
    expect(onMoreClick).toHaveBeenCalled();
  });

  it("klik we wpis woła onEntryClick z kluczem i elementem, nie otwiera „Nowy wpis”", async () => {
    const { onEntryClick, onDayClick } = wyrenderuj([
      wystapienie("b1", "2026-11-18", 480),
    ]);
    const wpis = screen.getByRole("button", { name: /Wpis b1/ });
    await userEvent.click(wpis);
    expect(onEntryClick).toHaveBeenCalledWith("b1:2026-11-18", wpis);
    expect(onDayClick).not.toHaveBeenCalled();
  });

  it("klik w pustą część komórki woła onDayClick z datą i komórką", () => {
    const { onDayClick } = wyrenderuj([]);
    const komorka = screen.getByTestId("komorka-2026-11-19");
    fireEvent.click(komorka);
    expect(onDayClick).toHaveBeenCalledWith("2026-11-19", komorka);
  });

  it("przycisk „+” komórki działa z klawiatury i woła onDayClick", async () => {
    const { onDayClick } = wyrenderuj([]);
    await userEvent.click(
      screen.getByRole("button", { name: "Nowy wpis 19.11" }),
    );
    expect(onDayClick).toHaveBeenCalledTimes(1);
    expect(onDayClick.mock.calls[0][0]).toBe("2026-11-19");
  });

  it("szarzy dni spoza miesiąca", () => {
    wyrenderuj([]);
    expect(screen.getByTestId("komorka-2026-10-26")).toHaveClass("bg-[#fafafa]");
    expect(screen.getByTestId("numer-2026-10-26")).toHaveClass("text-[#a1a1aa]");
    expect(screen.getByTestId("komorka-2026-11-10")).not.toHaveClass("bg-[#fafafa]");
    expect(screen.getByTestId("numer-2026-11-10")).not.toHaveClass("text-[#a1a1aa]");
  });

  describe("podgląd treningów", () => {
    it("bieg wykonany jest pełny, plan z szablonu przerywany; klik prowadzi na /sport", async () => {
      const { onDayClick, onEntryClick } = wyrenderuj([], {
        sport: [trening(), planZSzablonu()],
      });
      const bieg = within(screen.getByTestId("komorka-2026-11-17")).getByRole(
        "link",
        { name: /^Spokojny/ },
      );
      // Trening zawsze z przerywaną ramką; wykonany wyblakły
      expect(bieg.style.border).toBe("1px dashed rgb(194, 65, 12)");
      expect(bieg).toHaveClass("opacity-[.72]");
      expect(bieg).toHaveAttribute(
        "href",
        "/sport?miesiac=2026-11&wybrany=s:s1",
      );
      const plan = within(screen.getByTestId("komorka-2026-11-19")).getByRole(
        "link",
        { name: /^Push/ },
      );
      expect(plan.style.border).toBe("1px dashed rgb(194, 65, 12)");
      expect(plan).toHaveAttribute("data-planned", "true");
      // Klik w trening nie otwiera „Nowy wpis” ani dymku bloku
      // jsdom nie przechodzi na inny dokument: blokujemy domyślną nawigację linku
      plan.addEventListener("click", (e) => e.preventDefault());
      fireEvent.click(plan);
      expect(onDayClick).not.toHaveBeenCalled();
      expect(onEntryClick).not.toHaveBeenCalled();
    });

    it("trening liczy się do limitu 3 wpisów i stoi wg godziny", () => {
      wyrenderuj(
        [
          wystapienie("a", "2026-11-17", 360),
          wystapienie("b", "2026-11-17", 480),
          wystapienie("c", "2026-11-17", 600),
          wystapienie("d", "2026-11-17", 720),
        ],
        { sport: [trening()] },
      );
      const komorka = within(screen.getByTestId("komorka-2026-11-17"));
      // 07:00 trening wchodzi między 06:00 a 08:00, dwa ostatnie bloki trafiają do „+2 więcej”
      expect(komorka.getByRole("button", { name: /^Wpis a/ })).toBeVisible();
      expect(komorka.getByRole("link", { name: /^Spokojny/ })).toBeVisible();
      expect(komorka.queryByText("Wpis c")).not.toBeInTheDocument();
      expect(komorka.getByText("+2 więcej")).toBeInTheDocument();
    });
  });
});

const NETFLIX: RenewalItem = {
  key: "f-ren:r1:2026-11-21",
  fieldId: "f-ren",
  pageId: "p1",
  pageTitle: "Subscriptions",
  rowId: "r1",
  date: "2026-11-21",
  next: "2026-12-21",
  title: "Netflix",
  amount: 43,
  cycle: "month",
  categoryName: "Kategoria",
  categoryLabel: "Rozrywka",
};

describe("MonthGrid: odnowienia subskrypcji", () => {
  it("„Netflix · 43,00 zł” stoi na górze dnia; przy odnowieniu 2 wpisy i reszta w „+N więcej”", async () => {
    const onRenewalClick = vi.fn();
    const wpisy = [1, 2, 3, 4].map((i) =>
      wystapienie(`b${i}`, "2026-11-21", 480 + i * 60),
    );
    wyrenderuj(wpisy, { renewals: [NETFLIX], onRenewalClick });
    const komorka = screen.getByTestId("komorka-2026-11-21");
    const przyciski = within(komorka)
      .getAllByRole("button")
      .filter((b) => !b.getAttribute("aria-label")?.startsWith("Nowy wpis"));
    expect(przyciski.map((b) => b.textContent)).toEqual([
      "Netflix · 43,00 zł",
      "09:00Wpis b1",
      "10:00Wpis b2",
    ]);
    expect(
      within(komorka).getByRole("link", { name: "+2 więcej" }),
    ).toBeInTheDocument();
    expect(przyciski[0]).toHaveClass("bg-[#f4f4f5]", "text-[#3f3f46]");
    await userEvent.click(przyciski[0]);
    expect(onRenewalClick).toHaveBeenCalledWith(NETFLIX, przyciski[0]);
  });

  it("otwarte odnowienie ma aria-expanded", () => {
    wyrenderuj([], { renewals: [NETFLIX], openRenewalKey: NETFLIX.key });
    expect(screen.getByRole("button", { name: "Netflix · 43,00 zł" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
  });
});
