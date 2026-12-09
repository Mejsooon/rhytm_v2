import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { TaskRow } from "@/features/tasks/model";
import type { CategoryRow, RenewalItem } from "./load-calendar";
import { planZSzablonu, trening } from "./mobile/fixtures";
import type { Occurrence } from "./occurrences";
import { TimeGrid } from "./time-grid";

function wystapienie(nadpisz: Partial<Occurrence>): Occurrence {
  const blockId = nadpisz.blockId ?? "b1";
  const date = nadpisz.date ?? "2026-11-17";
  return {
    key: `${blockId}:${date}`,
    blockId,
    date,
    startMin: 480,
    durationMin: 60,
    title: "Blok",
    categoryId: "c1",
    note: null,
    remind: false,
    recurring: false,
    recurrence: null,
    modified: false,
    ...nadpisz,
  };
}

function zadanie(
  id: string,
  blockId: string,
  occurrenceDate: string,
  done: boolean,
): TaskRow {
  return {
    id,
    user_id: "u1",
    title: id,
    done,
    done_at: null,
    due_date: null,
    block_id: blockId,
    occurrence_date: occurrenceDate,
    position: 0,
    created_at: null,
  };
}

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

const TYDZIEN = [
  "2026-11-16",
  "2026-11-17",
  "2026-11-18",
  "2026-11-19",
  "2026-11-20",
  "2026-11-21",
  "2026-11-22",
];

function wyrenderuj(over: Partial<Parameters<typeof TimeGrid>[0]> = {}) {
  const onSlotClick = vi.fn();
  const onBlockClick = vi.fn();
  const wynik = render(
    <TimeGrid
      days={TYDZIEN}
      occurrences={[]}
      categories={kategorie}
      tasks={[]}
      clock="24"
      today="2026-11-17"
      nowMinutes={600}
      variant="week"
      onSlotClick={onSlotClick}
      onBlockClick={onBlockClick}
      {...over}
    />,
  );
  return { ...wynik, onSlotClick, onBlockClick };
}

describe("TimeGrid", () => {
  it("blok 08:00–09:30 ma top = 8 godzin i wysokość 1,5 h (48 px na godzinę w tygodniu)", () => {
    wyrenderuj({
      occurrences: [wystapienie({ title: "Algebra", durationMin: 90 })],
    });
    const pole = screen.getByTestId("blok-b1:2026-11-17");
    expect(pole.style.top).toBe("384px");
    expect(pole.style.height).toBe("72px");
  });

  it("zaznaczony blok leży nad sąsiadami (z-[1]), fokus podnosi go wyżej (z-[2]), plan treningu ma bg-background", () => {
    wyrenderuj({
      occurrences: [
        wystapienie({ blockId: "a", title: "A", durationMin: 30 }),
        wystapienie({
          blockId: "b",
          title: "B",
          startMin: 510,
          durationMin: 30,
        }),
      ],
      selectedKey: "a:2026-11-17",
      sport: [planZSzablonu()],
    });
    const zaznaczony = screen.getByTestId("blok-a:2026-11-17");
    expect(zaznaczony).toHaveClass("z-[1]", "focus-within:z-[2]");
    const inny = screen.getByTestId("blok-b:2026-11-17");
    expect(inny).not.toHaveClass("z-[1]");
    expect(inny).toHaveClass("focus-within:z-[2]");
    const plan = screen.getByRole("link", { name: /Push/ });
    expect(plan).toHaveClass("bg-background");
    expect(plan.style.background).toBe("");
  });

  it("w widoku dnia godzina ma 52 px", () => {
    wyrenderuj({
      days: ["2026-11-17"],
      variant: "day",
      occurrences: [wystapienie({ title: "Algebra", durationMin: 90 })],
    });
    const pole = screen.getByTestId("blok-b1:2026-11-17");
    expect(pole.style.top).toBe("416px");
    expect(pole.style.height).toBe("78px");
  });

  it("trzy nakładające się bloki dzielą szerokość na 3", () => {
    wyrenderuj({
      occurrences: [
        wystapienie({ blockId: "a", title: "A" }),
        wystapienie({ blockId: "b", title: "B" }),
        wystapienie({ blockId: "c", title: "C" }),
      ],
    });
    for (const id of ["a", "b", "c"]) {
      expect(
        parseFloat(screen.getByTestId(`blok-${id}:2026-11-17`).style.width),
      ).toBeCloseTo(100 / 3, 3);
    }
    expect(
      parseFloat(screen.getByTestId("blok-b:2026-11-17").style.left),
    ).toBeCloseTo(100 / 3, 3);
  });

  it("blok 23:00–24:00 kończy się na dolnej krawędzi siatki", () => {
    wyrenderuj({
      occurrences: [wystapienie({ startMin: 23 * 60, durationMin: 60 })],
    });
    const pole = screen.getByTestId("blok-b1:2026-11-17");
    const kolumna = screen.getByTestId("kolumna-2026-11-17");
    expect(parseInt(pole.style.top) + parseInt(pole.style.height)).toBe(
      24 * 48,
    );
    expect(kolumna.style.height).toBe(`${24 * 48}px`);
  });

  it("linia „teraz” jest tylko w kolumnie dziś", () => {
    wyrenderuj();
    const linie = screen.getAllByTestId("linia-teraz");
    expect(linie).toHaveLength(1);
    expect(screen.getByTestId("kolumna-2026-11-17")).toContainElement(linie[0]);
    expect(linie[0].style.top).toBe(`${(600 / 60) * 48}px`);
  });

  it("etykieta godziny „teraz” jest czerwona w kolumnie godzin (dzień i tydzień)", () => {
    wyrenderuj({ days: ["2026-11-17"], variant: "day" });
    const etykieta = screen.getByTestId("etykieta-teraz");
    expect(etykieta).toHaveTextContent("10:00");
    expect(etykieta).toHaveClass("text-destructive", "font-semibold");
    expect(etykieta.style.top).toBe(`${10 * 52}px`);
    // Etykieta siedzi w kolumnie godzin, nie w kolumnie dnia
    expect(screen.getByTestId("kolumna-2026-11-17")).not.toContainElement(etykieta);
    expect(screen.getByTestId("linia-teraz")).toHaveClass("border-destructive");
  });

  it("tydzień z dziś też ma etykietę „teraz”, tydzień bez dziś nie", () => {
    const { unmount } = wyrenderuj();
    expect(screen.getByTestId("etykieta-teraz")).toHaveTextContent("10:00");
    unmount();
    wyrenderuj({ days: ["2026-11-23", "2026-11-24"] });
    expect(screen.queryByTestId("etykieta-teraz")).not.toBeInTheDocument();
  });

  it("w tygodniu bez dziś nie ma linii „teraz”", () => {
    wyrenderuj({ days: ["2026-11-23", "2026-11-24"] });
    expect(screen.queryByTestId("linia-teraz")).not.toBeInTheDocument();
  });

  it("clock 12 pokazuje etykiety „5 PM”", () => {
    wyrenderuj({ clock: "12" });
    expect(screen.getByText("5 PM")).toBeInTheDocument();
    expect(screen.getByText("1 AM")).toBeInTheDocument();
    // Północ nie ma etykiety (styka się z przyklejonym nagłówkiem)
    expect(screen.queryByText("12 AM")).not.toBeInTheDocument();
  });

  it("clock 24 pokazuje etykiety „17:00”", () => {
    wyrenderuj();
    expect(screen.getByText("17:00")).toBeInTheDocument();
  });

  it("blok pokazuje tytuł i godziny bez licznika zadań i ↻ (makieta); niepełne zadania nie dają ✓", () => {
    wyrenderuj({
      occurrences: [
        wystapienie({
          title: "Seria",
          recurring: true,
          recurrence: { freq: "weekly" },
        }),
      ],
      tasks: [
        zadanie("t1", "b1", "2026-11-17", true),
        zadanie("t2", "b1", "2026-11-17", false),
        // zadanie innego wystąpienia nie liczy się
        zadanie("t4", "b1", "2026-11-10", true),
      ],
    });
    const pole = screen.getByTestId("blok-b1:2026-11-17");
    expect(pole).toHaveTextContent("Seria08:00–09:00");
    expect(pole).not.toHaveTextContent("1/2");
    expect(pole).not.toHaveTextContent("↻");
    expect(screen.getByRole("button", { name: /Seria/ })).not.toHaveAttribute("data-zrobiony");
  });

  it("blok ze wszystkimi zadaniami zrobionymi ma ✓ i jest wyblakły; liczy oryginalną datę z klucza", () => {
    wyrenderuj({
      occurrences: [
        wystapienie({
          key: "b1:2026-11-10",
          date: "2026-11-17",
          title: "Przesunięty",
        }),
      ],
      tasks: [zadanie("t1", "b1", "2026-11-10", true)],
    });
    const blok = screen.getByRole("button", { name: /Przesunięty/ });
    expect(blok).toHaveAttribute("data-zrobiony", "true");
    expect(blok).toHaveClass("opacity-[.72]");
    expect(blok.querySelector("svg.lucide-check")).not.toBeNull();
  });

  it("nazwa dostępna bloku wg makiety: tytuł, dzień i godziny, status, „cykliczny” dla serii", () => {
    wyrenderuj({
      nowMinutes: 8 * 60 + 30,
      occurrences: [
        wystapienie({ blockId: "n1", title: "Teraz", recurring: true, recurrence: { freq: "weekly" } }),
        wystapienie({ blockId: "n2", title: "Gotowe", startMin: 720 }),
        wystapienie({ blockId: "n3", title: "Później", date: "2026-11-18" }),
      ],
      tasks: [zadanie("t1", "n2", "2026-11-17", true)],
      sport: [trening(), planZSzablonu()],
    });
    expect(
      screen.getByRole("button", { name: "Teraz, Wtorek 08:00–09:00, Trwa, cykliczny" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Gotowe, Wtorek 12:00–13:00, Zrobione" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Później, Środa 08:00–09:00, Zaplanowane" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Spokojny, Wtorek 07:00–07:58, Zrobione, trening" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "Push, Czwartek 18:30–20:00, Zaplanowane, trening" }),
    ).toBeInTheDocument();
  });

  it("trwający blok (dziś, teraz w środku) ma zieloną ramkę 2 px i kropkę", () => {
    wyrenderuj({
      nowMinutes: 8 * 60 + 30,
      occurrences: [wystapienie({ title: "Teraz" })],
    });
    const blok = screen.getByRole("button", { name: /Teraz/ });
    expect(blok).toHaveAttribute("data-trwa", "true");
    expect(blok.style.boxShadow).toBe("rgb(63, 115, 80) 0px 0px 0px 2px");
  });

  it("blok: tło, ramka i tekst w odcieniach koloru kategorii (tint z makiety)", () => {
    wyrenderuj({
      categories: [{ ...kategorie[0], color: "#3b82f6" }],
      occurrences: [wystapienie({})],
    });
    const blok = screen.getByRole("button", { name: /Blok/ });
    // tło = 8% koloru na bieli, ramka = 26%, tekst = 55% koloru
    expect(blok.style.background).toBe("rgb(239, 245, 254)");
    expect(blok.style.borderTop).toBe("1px solid rgb(204, 223, 253)");
    expect(blok.style.color).toBe("rgb(32, 72, 135)");
    expect(blok).toHaveClass("rounded-[8px]");
    expect(blok.style.boxShadow).toBe("");
  });

  it("zaznaczony blok ma fokus i ciemny pierścień", () => {
    wyrenderuj({
      categories: [{ ...kategorie[0], color: "#3b82f6" }],
      occurrences: [
        wystapienie({ blockId: "z1", title: "Zaznaczony" }),
        wystapienie({ blockId: "z2", title: "Inny", startMin: 720 }),
      ],
      selectedKey: "z1:2026-11-17",
    });
    const blok = screen.getByRole("button", { name: /Zaznaczony/ });
    expect(blok.style.boxShadow).toBe("rgb(24, 24, 27) 0px 0px 0px 2px");
    // Fokus jako outline z odstępem — inline boxShadow go nie zasłoni
    expect(blok).toHaveClass(
      "focus-visible:outline-solid",
      "focus-visible:outline-2",
      "focus-visible:outline-offset-2",
      "focus-visible:outline-ring",
    );
    expect(blok.className).not.toContain("shadow-focus");
    expect(screen.getByRole("button", { name: /Inny/ }).style.boxShadow).toBe(
      "",
    );
  });

  it("blok bez kategorii jest szary", () => {
    wyrenderuj({ occurrences: [wystapienie({ categoryId: null })] });
    // #a3a3a3: ramka 26% na bieli
    expect(
      screen.getByRole("button", { name: /Blok/ }).style.borderTop,
    ).toContain("231, 231, 231");
  });

  it("klik w blok woła onBlockClick z kluczem i elementem, a nie onSlotClick", async () => {
    const { onBlockClick, onSlotClick } = wyrenderuj({
      occurrences: [wystapienie({ title: "Algebra" })],
    });
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(onBlockClick).toHaveBeenCalledWith(
      "b1:2026-11-17",
      expect.any(HTMLElement),
    );
    expect(onSlotClick).not.toHaveBeenCalled();
  });

  it("klik w puste pole kolumny woła onSlotClick z dniem i pełną pół-godziną", () => {
    const { onSlotClick } = wyrenderuj();
    const kolumna = screen.getByTestId("kolumna-2026-11-18");
    // jsdom zwraca top = 0, więc clientY to wprost przesunięcie: 100 px / 24 px = 4. półgodzina = 02:00
    fireEvent.click(kolumna, { clientY: 100 });
    expect(onSlotClick).toHaveBeenCalledWith("2026-11-18", 120);
  });

  it("najechanie na pustą kolumnę pokazuje ducha z godziną i zakresem godziny", () => {
    wyrenderuj();
    // 100 px / 24 px = 4. półgodzina = 02:00
    fireEvent.mouseMove(screen.getByTestId("kolumna-2026-11-18"), {
      clientY: 100,
    });
    expect(screen.getByText("+ 02:00–03:00")).toBeInTheDocument();
    fireEvent.mouseLeave(screen.getByTestId("kolumna-2026-11-18"));
    expect(screen.queryByText("+ 02:00–03:00")).not.toBeInTheDocument();
  });

  it("aktywny slot zostaje z duchem mimo opuszczenia kolumny i oddaje element jako kotwicę", () => {
    const onSlotAnchor = vi.fn();
    wyrenderuj({
      activeSlot: { date: "2026-11-18", startMin: 600 },
      onSlotAnchor,
    });
    expect(screen.getByText("+ 10:00–11:00")).toBeInTheDocument();
    expect(onSlotAnchor).toHaveBeenCalledWith(expect.any(HTMLElement));
    fireEvent.mouseLeave(screen.getByTestId("kolumna-2026-11-18"));
    expect(screen.getByText("+ 10:00–11:00")).toBeInTheDocument();
  });

  it("przewija siatkę na montażu do 07:00", () => {
    wyrenderuj();
    expect(screen.getByTestId("przewijanie").scrollTop).toBe(7 * 48);
  });

  it("cała doba ma stałą wysokość godziny (tydzień 48 px, dzień 52 px) i przewija się, zamiast rozciągać się na ekran", () => {
    wyrenderuj();
    expect(screen.getByTestId("kolumna-2026-11-17").style.height).toBe(`${24 * 48}px`);
    expect(screen.getByText("07:00")).toBeInTheDocument();
    expect(screen.getByText("23:00")).toBeInTheDocument();
    // Znacznik gotowości dla e2e: ustawiany po początkowym przewinięciu
    expect(screen.getByTestId("przewijanie")).toHaveAttribute("data-gotowa", "true");
  });

  it("widok dnia: godzina ma 52 px, a start przewinięcia to 07:00", () => {
    wyrenderuj({ days: ["2026-11-17"], variant: "day" });
    expect(screen.getByTestId("kolumna-2026-11-17").style.height).toBe(`${24 * 52}px`);
    expect(screen.getByTestId("przewijanie").scrollTop).toBe(7 * 52);
  });

  it("przewija do trwającego bloku zamiast do 07:00", () => {
    wyrenderuj({
      nowMinutes: 14 * 60 + 30,
      occurrences: [wystapienie({ startMin: 14 * 60, durationMin: 120 })],
    });
    expect(screen.getByTestId("przewijanie").scrollTop).toBe(14 * 48);
  });

  it("w tygodniu ma nagłówki „pon. 16”; dziś: pogrubiony dzień, numer w czarnym kwadracie, zielonkawe tło kolumny", () => {
    wyrenderuj();
    const naglowek = screen.getByTestId("naglowek-2026-11-17");
    expect(naglowek).toHaveTextContent("wt.17");
    expect(naglowek).toHaveClass("font-medium");
    const dzis = naglowek.querySelector("[data-dzis]");
    expect(dzis).toHaveTextContent("17");
    expect(dzis).toHaveClass("bg-[#18181b]", "text-white", "rounded-[9px]");
    expect(screen.getByTestId("naglowek-2026-11-16")).toHaveTextContent("pon.16");
    expect(screen.getByTestId("naglowek-2026-11-22")).toHaveTextContent("niedz.22");
    expect(
      screen.getByTestId("naglowek-2026-11-18").querySelector("[data-dzis]"),
    ).toBeNull();
    expect(screen.getByTestId("kolumna-2026-11-17").style.backgroundColor).toBe(
      "rgb(252, 253, 252)",
    );
    // Weekend bez szarego tła
    expect(screen.getByTestId("kolumna-2026-11-21").style.backgroundColor).toBe(
      "",
    );
  });

  it("przeszłość jest zakreskowana: miniony dzień cały, dziś do „teraz”, przyszłość wcale", () => {
    wyrenderuj();
    expect(screen.getByTestId("przeszlosc-2026-11-16").style.height).toBe(`${24 * 48}px`);
    expect(screen.getByTestId("przeszlosc-2026-11-17").style.height).toBe(`${10 * 48}px`);
    expect(screen.getByTestId("przeszlosc-2026-11-17")).toHaveClass("pointer-events-none");
    expect(screen.queryByTestId("przeszlosc-2026-11-18")).not.toBeInTheDocument();
  });

  it("nagłówek dni i wiersz „cały dzień” są przyklejone wewnątrz przewijanej siatki", () => {
    wyrenderuj();
    const przewijanie = screen.getByTestId("przewijanie");
    // Bez stałej maksymalnej wysokości: siatka wypełnia rodzica (flex) i sama się przewija
    expect(przewijanie.className).toContain("flex-1");
    expect(przewijanie.className).toContain("min-h-0");
    expect(przewijanie.className).toContain("overflow-auto");
    expect(przewijanie.className).not.toContain("max-h-");
    const przyklejony = screen
      .getByTestId("naglowek-2026-11-17")
      .closest(".sticky");
    expect(przyklejony).not.toBeNull();
    expect(przewijanie.contains(przyklejony)).toBe(true);
    expect(przyklejony).toHaveTextContent(/cały\s*dzień/);
  });

  it("widok dnia: ten sam nagłówek „wt. 17” i blok z tytułem i godzinami", () => {
    wyrenderuj({
      days: ["2026-11-17"],
      variant: "day",
      occurrences: [wystapienie({ title: "Algebra" })],
    });
    const naglowek = screen.getByTestId("naglowek-2026-11-17");
    expect(naglowek).toHaveTextContent("wt.17");
    expect(naglowek.querySelector("[data-dzis]")).toHaveClass("bg-[#18181b]");
    expect(screen.getByTestId("caly-dzien-2026-11-17")).toBeInTheDocument();
    expect(screen.getByTestId("blok-b1:2026-11-17")).toHaveTextContent(
      "Algebra08:00–09:00",
    );
  });

  it("pusty dzień w widoku dnia nie ma ramki „Brak bloków w tym dniu” ani przycisku „Dodaj blok” w siatce", () => {
    wyrenderuj({
      days: ["2026-11-17"],
      variant: "day",
    });
    expect(screen.queryByText(/Brak bloków w tym dniu/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Dodaj blok" })).not.toBeInTheDocument();
  });

  it("krótkie bloki (15 i 30 min) mają tylko tytuł w jednej linii i atrybut title", () => {
    wyrenderuj({
      occurrences: [
        wystapienie({
          blockId: "k1",
          title: "Kwadrans",
          startMin: 600,
          durationMin: 15,
        }),
        wystapienie({
          blockId: "k2",
          title: "Pół godziny",
          startMin: 720,
          durationMin: 30,
        }),
      ],
    });
    const k1 = screen.getByRole("button", { name: /Kwadrans/ });
    expect(k1).toHaveTextContent(/^Kwadrans$/);
    expect(k1).toHaveClass("justify-center");
    expect(k1).toHaveAttribute("title", "Kwadrans 10:00–10:15");
    expect(screen.getByRole("button", { name: /Pół godziny/ })).toHaveAttribute(
      "title",
      "Pół godziny 12:00–12:30",
    );
  });

  it("tytuł w jednej linii ucina się wielokropkiem; godziny od 40 px wysokości", () => {
    wyrenderuj({
      occurrences: [
        wystapienie({
          blockId: "t1",
          title: "Trzy kwadranse",
          startMin: 600,
          durationMin: 45,
        }),
        wystapienie({
          blockId: "t2",
          title: "Godzina",
          startMin: 720,
          durationMin: 60,
        }),
      ],
    });
    // 45 min w tygodniu = 33 px: sam tytuł
    expect(
      screen.getByRole("button", { name: /Trzy kwadranse/ }),
    ).toHaveTextContent(/^Trzy kwadranse$/);
    const godzina = screen.getByRole("button", { name: /Godzina/ });
    expect(godzina).toHaveTextContent("Godzina12:00–13:00");
    const linia = godzina.firstElementChild as HTMLElement;
    expect(linia.className).toContain("whitespace-nowrap");
    expect(linia.lastElementChild?.className).toContain("truncate");
    expect((godzina.querySelector(".tabular-nums") as HTMLElement).className).toContain("leading-[14px]");
  });

  it("dzień: blok 45 min (36 px) nie jest kompaktowy, ale godzin jeszcze nie ma (próg 40 px)", () => {
    wyrenderuj({
      days: ["2026-11-17"],
      variant: "day",
      occurrences: [
        wystapienie({
          title: "Trzy kwadranse",
          startMin: 600,
          durationMin: 45,
        }),
      ],
    });
    expect(
      screen.getByRole("button", { name: /Trzy kwadranse/ }),
    ).toHaveTextContent(/^Trzy kwadranse$/);
    expect(screen.getByRole("button", { name: /Trzy kwadranse/ })).toHaveClass("py-[5px]");
  });

  it("w trakcie przeciągania po pustej siatce pokazuje podgląd zakresu, a puszczenie wywołuje onRangeDrag", () => {
    const onRangeDrag = vi.fn();
    wyrenderuj({ onRangeDrag });
    // Przewijana siatka ma w jsdom zerowy prostokąt (puszczenie byłoby „poza siatką”)
    const przewijanie = screen.getByTestId("przewijanie");
    przewijanie.getBoundingClientRect = () => new DOMRect(0, 0, 800, 2000);
    const kolumna = screen.getByTestId("kolumna-2026-11-18");
    // Bez układu w jsdom wszystkie kolumny mają left = 0, więc dzień wybiera ostatnia kolumna;
    // sprawdzamy tylko podgląd i wywołanie
    fireEvent.pointerDown(kolumna, {
      clientX: 10,
      clientY: 480,
      button: 0,
      pointerId: 1,
    });
    fireEvent.pointerMove(kolumna, {
      buttons: 1,
      clientX: 10,
      clientY: 528,
      pointerId: 1,
    });
    expect(screen.getByTestId("podglad-przeciagania")).toHaveTextContent(
      "Nowy blok · 10:00–11:00",
    );
    fireEvent.pointerUp(kolumna, { clientX: 10, clientY: 528, pointerId: 1 });
    expect(onRangeDrag).toHaveBeenCalledWith(
      expect.objectContaining({ startMin: 600, durationMin: 60 }),
    );
    expect(
      screen.queryByTestId("podglad-przeciagania"),
    ).not.toBeInTheDocument();
  });

  it("blok ma dolny uchwyt rozciągania, a przyciski bloków nadal się klikają", async () => {
    const { onBlockClick } = wyrenderuj({
      occurrences: [wystapienie({ title: "Algebra" })],
    });
    expect(screen.getByTestId("uchwyt-b1:2026-11-17")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /Algebra/ }));
    expect(onBlockClick).toHaveBeenCalled();
  });

  describe("podgląd treningów", () => {
    it("trening ma przerywaną ramkę w kolorze Sportu, białe tło i ikonę; wykonany jest wyblakły", () => {
      wyrenderuj({ sport: [trening(), planZSzablonu()] });
      const bieg = screen.getByRole("link", { name: /Spokojny/ });
      expect(bieg.style.borderTop).toBe("1px dashed rgb(194, 65, 12)");
      expect(bieg).toHaveClass("bg-background", "opacity-[.72]");
      expect(bieg.querySelector("svg.lucide-activity")).not.toBeNull();
      expect(bieg).not.toHaveAttribute("data-planned");
      const plan = screen.getByRole("link", { name: /Push/ });
      expect(plan.style.borderTop).toBe("1px dashed rgb(194, 65, 12)");
      expect(plan).not.toHaveClass("opacity-[.72]");
      expect(plan).toHaveAttribute("data-planned", "true");
      expect(plan).toHaveTextContent("18:30–20:00");
      // 18:30 w tygodniu (48 px / h) i 1,5 h
      const pole = screen.getByTestId("sport-t:t1:2026-11-19");
      expect(pole.style.top).toBe("888px");
      expect(pole.style.height).toBe("72px");
    });

    it("klik prowadzi do dymku treningu na /sport", () => {
      wyrenderuj({ sport: [planZSzablonu()] });
      expect(screen.getByRole("link", { name: /Push/ })).toHaveAttribute(
        "href",
        "/sport?miesiac=2026-11&wybrany=t:t1:2026-11-19",
      );
    });

    it("trening nie otwiera „Nowy wpis” i nie da się go przeciągnąć", () => {
      const onBlockDrag = vi.fn();
      const onRangeDrag = vi.fn();
      const { onSlotClick } = wyrenderuj({
        sport: [trening()],
        onBlockDrag,
        onRangeDrag,
      });
      const przewijanie = screen.getByTestId("przewijanie");
      przewijanie.getBoundingClientRect = () => new DOMRect(0, 0, 800, 2000);
      const link = screen.getByRole("link", { name: /Spokojny/ });
      fireEvent.pointerDown(link, {
        clientX: 10,
        clientY: 340,
        button: 0,
        pointerId: 1,
      });
      fireEvent.pointerMove(link, {
        buttons: 1,
        clientX: 10,
        clientY: 480,
        pointerId: 1,
      });
      expect(
        screen.queryByTestId("podglad-przeciagania"),
      ).not.toBeInTheDocument();
      fireEvent.pointerUp(link, { clientX: 10, clientY: 480, pointerId: 1 });
      expect(onBlockDrag).not.toHaveBeenCalled();
      expect(onRangeDrag).not.toHaveBeenCalled();
      expect(screen.queryByTestId("uchwyt-s:s1")).not.toBeInTheDocument();
      // jsdom nie przechodzi na inny dokument: blokujemy domyślną nawigację linku
      link.addEventListener("click", (e) => e.preventDefault());
      fireEvent.click(link);
      expect(onSlotClick).not.toHaveBeenCalled();
    });

    it("dzień z samym treningiem pokazuje go w siatce", () => {
      wyrenderuj({
        days: ["2026-11-17"],
        variant: "day",
        sport: [trening()],
      });
      expect(screen.getByRole("link", { name: /Spokojny/ })).toHaveTextContent(
        "07:00–07:58",
      );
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

describe("TimeGrid: odnowienia subskrypcji", () => {
  it("tydzień: „Netflix · 43,00 zł” w wierszu „cały dzień” soboty; klik woła onRenewalClick z kotwicą", async () => {
    const onRenewalClick = vi.fn();
    wyrenderuj({ renewals: [NETFLIX], onRenewalClick });
    const sobota = screen.getByTestId("caly-dzien-2026-11-21");
    const wpis = within(sobota).getByRole("button", {
      name: "Netflix · 43,00 zł",
    });
    expect(wpis).toHaveAttribute(
      "title",
      "Odnowienie ze strony Subscriptions — tylko podgląd",
    );
    expect(wpis).toHaveAttribute("aria-expanded", "false");
    expect(wpis).toHaveClass("bg-[#f3effe]", "text-[#5b21b6]", "w-full");
    expect(wpis.querySelector("svg.lucide-credit-card")).not.toBeNull();
    expect(
      within(screen.getByTestId("caly-dzien-2026-11-20")).queryByRole("button"),
    ).toBeNull();
    await userEvent.click(wpis);
    expect(onRenewalClick).toHaveBeenCalledWith(NETFLIX, wpis);
  });

  it("bez kwoty sam tytuł; otwarte ma pierścień w kolorze odnowień", () => {
    wyrenderuj({
      renewals: [{ ...NETFLIX, amount: null }],
      openRenewalKey: NETFLIX.key,
    });
    const wpis = screen.getByRole("button", { name: "Netflix" });
    expect(wpis).toHaveAttribute("aria-expanded", "true");
    expect(wpis.style.boxShadow).toBe("rgba(91, 33, 182, 0.3) 0px 0px 0px 2px");
  });

  it("dzień: wpis w wierszu „cały dzień” jak w tygodniu", () => {
    wyrenderuj({
      days: ["2026-11-21"],
      variant: "day",
      renewals: [NETFLIX],
    });
    expect(
      within(screen.getByTestId("caly-dzien-2026-11-21")).getByRole("button", {
        name: "Netflix · 43,00 zł",
      }),
    ).toBeInTheDocument();
  });
});
