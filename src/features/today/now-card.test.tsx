import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CategoryRow } from "@/features/calendar/load-calendar";
import type { TaskRow } from "@/features/tasks/model";
import type { OccStatus, TodayBlock } from "./status-model";
import { NowCard } from "./now-card";

// Wtorek 2026-11-17, wczoraj pn 2026-11-16
const DZIS = "2026-11-17";
let n = 0;
function blok(day: string, status: OccStatus, o: Partial<TodayBlock> = {}): TodayBlock {
  n += 1;
  return {
    key: `b${n}:${day}`,
    blockId: `b${n}`,
    origDate: day,
    day,
    startMin: 600,
    durationMin: 60,
    title: `Blok ${n}`,
    categoryId: null,
    tasksDone: 0,
    tasksTotal: 0,
    status,
    reason: null,
    moves: 0,
    movedAt: null,
    decidedAt: null,
    ...o,
  };
}

function zadanie(id: string, b: TodayBlock, title: string, done: boolean, position: number): TaskRow {
  return {
    id,
    block_id: b.blockId,
    occurrence_date: b.origDate,
    title,
    done,
    done_at: null,
    due_date: null,
    position,
    created_at: null,
    user_id: "u",
  };
}

const KATEGORIE: CategoryRow[] = [
  { id: "sport", name: "Sport", color: "#C2410C", created_at: null, hidden: false, is_system: false, position: 0, user_id: "u" },
  { id: "studia", name: "Studia", color: "#1d4ed8", created_at: null, hidden: false, is_system: false, position: 1, user_id: "u" },
];

function karta(o: Partial<Parameters<typeof NowCard>[0]> = {}) {
  const props = {
    blocks: [] as TodayBlock[],
    tasks: [] as TaskRow[],
    today: DZIS,
    nowMin: 16 * 60 + 20,
    clock: "24" as const,
    newAccount: false,
    categories: KATEGORIE,
    last: null,
    onStatus: vi.fn(() => Promise.resolve()),
    onReject: vi.fn(),
    onSummary: vi.fn(),
    onUndo: vi.fn(),
    onAddBlock: vi.fn(),
    onToggleTask: vi.fn(),
    ...o,
  };
  render(<NowCard {...props} />);
  return props;
}

describe("NowCard — trwa blok", () => {
  it("pokazuje czas do końca, pasek i zadania; Zakończ / Pomiń / odhaczenie", () => {
    const b = blok(DZIS, "running", { startMin: 960, durationMin: 60, title: "Bieg 8 km", categoryId: "sport" });
    const p = karta({
      blocks: [b],
      tasks: [zadanie("t2", b, "8 km w tempie 5:30", false, 1), zadanie("t1", b, "Rozgrzewka 10 min", true, 0)],
    });
    expect(screen.getByText("TRWA · zostało 40 min")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Bieg 8 km" })).toHaveAttribute("href", "/kalendarz");
    expect(screen.getByText("16:00–17:00 · Sport")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33");
    expect(screen.getByRole("heading", { name: /Teraz/ })).toHaveTextContent("Teraz1");

    const lista = screen.getAllByRole("listitem").map((li) => li.textContent);
    expect(lista).toEqual(["Rozgrzewka 10 min", "8 km w tempie 5:30"]);
    fireEvent.click(screen.getByRole("checkbox", { name: "Zaznacz: 8 km w tempie 5:30" }));
    expect(p.onToggleTask).toHaveBeenCalledWith("t2", true);
    fireEvent.click(screen.getByRole("checkbox", { name: "Odznacz: Rozgrzewka 10 min" }));
    expect(p.onToggleTask).toHaveBeenCalledWith("t1", false);

    fireEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    expect(p.onStatus).toHaveBeenCalledWith(b, "done");
  });

  it("Pomiń woła missed; przyciski są zablokowane, dopóki trwa zapis", async () => {
    let skoncz: () => void = () => {};
    const onStatus = vi.fn(() => new Promise<void>((r) => (skoncz = r)));
    const b = blok(DZIS, "running", { startMin: 960, durationMin: 60 });
    karta({ blocks: [b], onStatus });
    fireEvent.click(screen.getByRole("button", { name: "Pomiń" }));
    expect(onStatus).toHaveBeenCalledWith(b, "missed");
    expect(screen.getByRole("button", { name: "Zakończ" })).toBeDisabled();
    await act(async () => skoncz());
    expect(screen.getByRole("button", { name: "Zakończ" })).toBeEnabled();
  });

  it("dwa kliki w tej samej klatce zapisują raz (zanim przycisk zdąży się zablokować)", () => {
    const onStatus = vi.fn(() => new Promise<void>(() => {}));
    const b = blok(DZIS, "running", { startMin: 960, durationMin: 60 });
    karta({ blocks: [b], onStatus });
    const zakoncz = screen.getByRole("button", { name: "Zakończ" });
    act(() => {
      zakoncz.click();
      zakoncz.click();
    });
    expect(onStatus).toHaveBeenCalledTimes(1);
  });

  it("odrzucony zapis odblokowuje przycisk bez nieobsłużonego błędu", async () => {
    let odrzuc: (e: Error) => void = () => {};
    const onStatus = vi.fn(() => new Promise<void>((_, r) => (odrzuc = r)));
    const b = blok(DZIS, "running", { startMin: 960, durationMin: 60 });
    karta({ blocks: [b], onStatus });
    fireEvent.click(screen.getByRole("button", { name: "Zakończ" }));
    expect(screen.getByRole("button", { name: "Zakończ" })).toBeDisabled();
    await act(async () => odrzuc(new Error("sieć")));
    expect(screen.getByRole("button", { name: "Zakończ" })).toBeEnabled();
  });
});

describe("NowCard — Jak poszło?", () => {
  it("pyta o skończony blok z sugestią; Niezrobione i Później", () => {
    const b = blok(DZIS, "pending", { startMin: 960, durationMin: 60, title: "Bieg 8 km", tasksDone: 2, tasksTotal: 3 });
    const nauka = blok(DZIS, "planned", { startMin: 18 * 60 + 30, durationMin: 90, title: "Nauka" });
    const p = karta({ blocks: [b, nauka], nowMin: 17 * 60 + 5 });
    expect(screen.getByText("JAK POSZŁO? · skończył się o 17:00")).toBeInTheDocument();
    expect(screen.getByText("Sugestia: zrobiony.")).toBeInTheDocument();
    expect(screen.getByText("2 z 3 zadań odhaczone.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Teraz/ })).toHaveTextContent("Teraz2");

    fireEvent.click(screen.getByRole("button", { name: "Niezrobione" }));
    expect(p.onReject).toHaveBeenCalledWith(b);
    fireEvent.click(screen.getByRole("button", { name: "Zrobione" }));
    expect(p.onStatus).toHaveBeenCalledWith(b, "done");

    fireEvent.click(screen.getByRole("button", { name: "Później" }));
    expect(screen.queryByText(/JAK POSZŁO/)).not.toBeInTheDocument();
    expect(screen.getByText("Później zapytamy ponownie")).toBeInTheDocument();
    expect(screen.getByText("Wolne do 18:30")).toBeInTheDocument();
    expect(screen.getByText("Następny: Nauka.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Wstaw coś w wolny czas" }));
    expect(p.onAddBlock).toHaveBeenCalledWith(17 * 60 + 15);
  });
});

describe("NowCard — wolne i koniec dnia", () => {
  it("wolne po decyzji: nagłówek z ostatniej decyzji dziś", () => {
    const b = blok(DZIS, "done", { startMin: 900, title: "Bieg", decidedAt: "2026-11-17T15:30:00Z" });
    const c = blok(DZIS, "missed", { startMin: 600, title: "Czytanie", decidedAt: "2026-11-17T10:00:00Z" });
    const nauka = blok(DZIS, "planned", { startMin: 18 * 60 + 30, title: "Nauka" });
    karta({ blocks: [b, c, nauka] });
    expect(screen.getByText("✓ Bieg zrobiony")).toBeInTheDocument();
    expect(screen.getByText("Wolne do 18:30")).toBeInTheDocument();
    expect(screen.getByText("Następny: Nauka.")).toBeInTheDocument();
  });

  it("wolne po bloku skończonym o czasie i niezrobionym: „{t}: niezrobiony”", () => {
    const b = blok(DZIS, "missed", { startMin: 900, title: "Bieg", decidedAt: "2026-11-17T15:10:00Z" });
    const nauka = blok(DZIS, "planned", { startMin: 18 * 60 + 30, title: "Nauka" });
    karta({ blocks: [b, nauka] });
    expect(screen.getByText("Bieg: niezrobiony")).toBeInTheDocument();
    expect(screen.getByText("Wolne do 18:30")).toBeInTheDocument();
  });

  it("wolne po przeniesieniu: „{t}: przeniesiony”", () => {
    const b = blok("2026-11-18", "planned", {
      origDate: DZIS,
      startMin: 900,
      title: "Bieg",
      moves: 1,
      movedAt: "2026-11-17T15:10:00Z",
    });
    const zrobiony = blok(DZIS, "done", { startMin: 600, title: "Czytanie", decidedAt: "2026-11-17T11:00:00Z" });
    const nauka = blok(DZIS, "planned", { startMin: 18 * 60 + 30, title: "Nauka" });
    karta({ blocks: [b, zrobiony, nauka] });
    expect(screen.getByText("Bieg: przeniesiony")).toBeInTheDocument();
  });

  it("Pomiń w trakcie bloku: „{t} pominięty”, „Masz chwilę oddechu”", () => {
    const b = blok(DZIS, "missed", { startMin: 960, durationMin: 60, title: "Bieg", decidedAt: "2026-11-17T15:20:00Z" });
    const nauka = blok(DZIS, "planned", { startMin: 18 * 60 + 30, title: "Nauka" });
    karta({ blocks: [b, nauka] });
    expect(screen.getByText("Bieg pominięty")).toBeInTheDocument();
    expect(screen.getByText("Masz chwilę oddechu")).toBeInTheDocument();
    expect(screen.getByText("Wolne do 18:30. Następny: Nauka.")).toBeInTheDocument();
  });

  it("koniec dnia z pending: podsumowanie", () => {
    const bloki = [600, 780, 960, 1290].map((s) => blok(DZIS, "pending", { startMin: s, durationMin: 30 }));
    const p = karta({ blocks: bloki, nowMin: 22 * 60 + 5 });
    expect(screen.getByText("KONIEC DNIA · 22:05")).toBeInTheDocument();
    expect(screen.getByText("Czas na podsumowanie")).toBeInTheDocument();
    expect(screen.getByText("4 bloki czekają na decyzję. Zajmie to minutę.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Podsumuj dzień" }));
    expect(p.onSummary).toHaveBeenCalled();
  });

  it("koniec dnia bez pending: Dzień podsumowany i jutro", () => {
    const bloki = [
      blok(DZIS, "done", { startMin: 600 }),
      blok("2026-11-18", "planned", { startMin: 420, title: "Poranna rutyna" }),
    ];
    karta({ blocks: bloki, nowMin: 22 * 60 + 5 });
    expect(screen.getByText("Dzień podsumowany")).toBeInTheDocument();
    expect(screen.getByText("Dobranoc. Jutro o 07:00: Poranna rutyna.")).toBeInTheDocument();
  });

  it("dziś bez bloków i nowe konto", () => {
    const p = karta();
    expect(screen.getByText("NIC TERAZ NIE TRWA")).toBeInTheDocument();
    expect(screen.getByText("Masz wolny dzień")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Wstaw coś w wolny czas" }));
    expect(p.onAddBlock).toHaveBeenCalledWith(16 * 60 + 30);
  });

  it("nowe konto: Zaplanuj pierwszy blok, Nic zaplanowanego", () => {
    const p = karta({ newAccount: true });
    expect(screen.getByText("Zaplanuj pierwszy blok")).toBeInTheDocument();
    expect(screen.getByText("Nic zaplanowanego")).toBeInTheDocument();
    expect(screen.getByText("Po skończonym bloku zapytamy, jak poszło.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(p.onAddBlock).toHaveBeenCalledWith(null);
  });
});

describe("NowCard — Do potwierdzenia", () => {
  it("wiersze z listy pending, ✓, ✗ i Cofnij", () => {
    const m = blok("2026-11-16", "pending", {
      startMin: 480,
      durationMin: 120,
      title: "Matematyka — ćwiczenia",
      categoryId: "studia",
      tasksDone: 1,
      tasksTotal: 3,
    });
    const w = blok(DZIS, "pending", { startMin: 780, durationMin: 90, title: "Wykład" });
    const p = karta({ blocks: [m, w], last: { text: "„Bieg” zrobione", canUndo: true } });
    const sekcja = screen.getByRole("region", { name: /Do potwierdzenia/ });
    expect(within(sekcja).getByRole("heading")).toHaveTextContent("Do potwierdzenia2");
    expect(within(sekcja).getByText("wczoraj 08:00–10:00 · 1/3 zadań")).toBeInTheDocument();
    expect(within(sekcja).getByText("dziś 13:00–14:30")).toBeInTheDocument();
    fireEvent.click(within(sekcja).getByRole("button", { name: "Oznacz „Matematyka — ćwiczenia” jako zrobione" }));
    expect(p.onStatus).toHaveBeenCalledWith(m, "done");
    fireEvent.click(within(sekcja).getByRole("button", { name: "Niezrobione: „Wykład” — zostaw albo przenieś" }));
    expect(p.onReject).toHaveBeenCalledWith(w);
    fireEvent.click(within(sekcja).getByRole("button", { name: "Podsumuj wszystkie" }));
    expect(p.onSummary).toHaveBeenCalled();
    expect(within(sekcja).getByText("„Bieg” zrobione")).toBeInTheDocument();
    fireEvent.click(within(sekcja).getByRole("button", { name: "Cofnij" }));
    expect(p.onUndo).toHaveBeenCalled();
  });

  it("starszy dzień z datą, pusto i bez Cofnij", () => {
    karta({ last: { text: "Ostatnio: „Bieg” — zrobione o 12:30", canUndo: false } });
    const sekcja = screen.getByRole("region", { name: /Do potwierdzenia/ });
    expect(within(sekcja).getByText("Wszystko potwierdzone.")).toBeInTheDocument();
    expect(within(sekcja).getByText("Ostatnio: „Bieg” — zrobione o 12:30")).toBeInTheDocument();
    expect(within(sekcja).queryByRole("button", { name: "Cofnij" })).not.toBeInTheDocument();
    expect(within(sekcja).queryByRole("button", { name: "Podsumuj wszystkie" })).not.toBeInTheDocument();
  });

  it("data dla dnia sprzed wczoraj", () => {
    karta({ blocks: [blok("2026-11-13", "pending", { startMin: 600, title: "Stary" })] });
    expect(screen.getByText("pt 13.11 10:00–11:00")).toBeInTheDocument();
  });

  it("data bez zera wiodącego, jak w oknach (pt 5.12)", () => {
    karta({ today: "2026-12-08", blocks: [blok("2026-12-05", "pending", { startMin: 600, title: "Stary" })] });
    expect(screen.getByText("sob 5.12 10:00–11:00")).toBeInTheDocument();
  });
});

describe("NowCard — Dalej dziś", () => {
  it("plakietka za X do 3 h, pora dnia dalej", () => {
    const b1 = blok(DZIS, "planned", { startMin: 18 * 60 + 30, durationMin: 90, title: "Nauka", categoryId: "studia", tasksTotal: 4 });
    const b2 = blok(DZIS, "planned", { startMin: 21 * 60 + 30, durationMin: 30, title: "Czytanie" });
    karta({ blocks: [b2, b1] });
    const sekcja = screen.getByRole("region", { name: /Dalej dziś/ });
    const kalendarz = within(sekcja).getByRole("link", { name: "Kalendarz" });
    expect(kalendarz).toHaveAttribute("href", "/kalendarz");
    // Link jak w makiecie: zielony (#2f5239) i podkreślony
    expect(kalendarz).toHaveClass("text-[#2f5239]", "underline");
    expect(kalendarz).not.toHaveClass("no-underline");
    expect(within(sekcja).getByText("za 2 h 10 min")).toBeInTheDocument();
    expect(within(sekcja).getByText("18:30–20:00 · 0/4 zadań")).toBeInTheDocument();
    expect(within(sekcja).getByText("wieczór")).toBeInTheDocument();
    expect(within(sekcja).getByText("St")).toBeInTheDocument();
    const tytuly = within(sekcja).getAllByText(/Nauka|Czytanie/).map((e) => e.textContent);
    expect(tytuly).toEqual(["Nauka", "Czytanie"]);
  });

  it("pusto: jutro o …", () => {
    karta({
      blocks: [blok(DZIS, "done", { startMin: 600 }), blok("2026-11-18", "planned", { startMin: 420, title: "Poranna rutyna" })],
      nowMin: 22 * 60,
    });
    const sekcja = screen.getByRole("region", { name: /Dalej dziś/ });
    expect(within(sekcja).getByText("Na dziś to wszystko. Jutro o 07:00: Poranna rutyna.")).toBeInTheDocument();
  });

  it("pusto bez jutra", () => {
    karta({ blocks: [blok(DZIS, "done", { startMin: 600 })], nowMin: 22 * 60 });
    expect(screen.getByText("Na dziś to wszystko.")).toBeInTheDocument();
  });
});
