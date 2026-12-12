import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { push, deleteHabit, addHabitNote, updateHabit, createHabit, setHabitCheck, toastError } =
  vi.hoisted(() => ({
    push: vi.fn(),
    deleteHabit: vi.fn(),
    addHabitNote: vi.fn(),
    updateHabit: vi.fn(),
    createHabit: vi.fn(),
    setHabitCheck: vi.fn(),
    toastError: vi.fn(),
  }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
}));
vi.mock("./actions", () => ({
  deleteHabit,
  addHabitNote,
  updateHabit,
  createHabit,
  setHabitCheck,
}));
vi.mock("sonner", () => ({ toast: { error: toastError, success: vi.fn() } }));

import { HabitDetail } from "./habit-detail";
import type { HabitDetailData } from "./load-habits";

function dane(): HabitDetailData {
  return {
    today: "2026-11-17", // wtorek
    nowMin: 980,
    timezone: "Europe/Warsaw",
    weekStart: "mon",
    clock: "24",
    sleepGoalMin: 480,
    progress: [],
    series: [],
    habitPushOn: true,
    todayCount: 1,
    habits: [
      {
        id: "h1",
        name: "Rozciąganie",
        remindAt: "20:30",
        showOnToday: true,
        createdAt: "",
        icon: "act",
        color: "szalwia",
        links: [],
        schedules: [
          {
            validFrom: "2026-10-01",
            type: "times_per_week",
            weekdays: [],
            timesPerWeek: 3,
          },
          {
            validFrom: "2026-11-01",
            type: "weekdays",
            weekdays: [1, 3, 5, 7],
            timesPerWeek: null,
          },
        ],
      },
    ],
    // 1.11 nd, 2.11 pn, 6.11 pt, 9.11 pn, 16.11 pn zrobione; 4.11 (śr) pominięte
    checks: [
      "2026-11-01",
      "2026-11-02",
      "2026-11-06",
      "2026-11-09",
      "2026-11-16",
    ].map((date) => ({
      habitId: "h1",
      date,
    })),
    sleepLogs: [],
    notes: [
      { id: "n2", date: "2026-11-10", text: "Nowsza notatka" },
      { id: "n1", date: "2026-11-02", text: "Starsza notatka" },
    ],
  };
}

function komorka(date: string) {
  return document.querySelector(`[data-day="${date}"]`) as HTMLElement;
}

beforeEach(() => vi.clearAllMocks());

describe("HabitDetail", () => {
  it("nagłówek: okruszek i opis harmonogramu z przypomnieniem", () => {
    render(<HabitDetail data={dane()} />);
    expect(screen.getByRole("link", { name: "Nawyki i sen" })).toHaveAttribute(
      "href",
      "/nawyki",
    );
    expect(
      screen.getByRole("heading", { level: 1, name: "Rozciąganie" }),
    ).toBeInTheDocument();
    // Podtytuł: trzy odznaki jak w CHabitDetail (harmonogram, przypomnienie, „od”)
    const odznaki = within(screen.getByTestId("web-podtytul"))
      .getAllByText(/./)
      .map((o) => o.textContent);
    expect(odznaki).toEqual([
      "pn, śr, pt, nd",
      "przypomnienie 20:30",
      "od 01.10.2026",
    ]);
  });

  it("bez przypomnienia pomija tę odznakę", () => {
    const d = dane();
    d.habits[0].remindAt = null;
    render(<HabitDetail data={d} />);
    const podtytul = screen.getByTestId("web-podtytul");
    expect(within(podtytul).queryByText(/przypomnienie/)).toBeNull();
    expect(within(podtytul).getByText("pn, śr, pt, nd")).toBeInTheDocument();
    expect(within(podtytul).getByText("od 01.10.2026")).toBeInTheDocument();
  });

  it("kafelki: seria, najdłuższa seria, w tym miesiącu i łącznie (bez „Skuteczność”)", async () => {
    render(<HabitDetail data={dane()} />);
    const pasek = screen.getByRole("region", { name: "Podsumowanie nawyku" });
    expect(within(pasek).getAllByTestId("kafelek")).toHaveLength(3);
    expect(within(pasek).queryByText(/^Skuteczność ·/)).toBeNull();
    // listopad do wczoraj: zaplanowane 1, 2, 4, 6, 8, 9, 11, 13, 15, 16; zrobione 1, 2, 6, 9, 16
    expect(within(pasek).getByText("W tym miesiącu").parentElement).toHaveTextContent(
      "W tym miesiącu5z 105 pominiętych",
    );
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    const kafelek = (nazwa: string) =>
      screen.getByText(nazwa).parentElement as HTMLElement;
    // 16.11 zrobione, 14.11 (sb, poza planem) pomijane, 13.11 (pt) nieodhaczone → seria 1 dzień
    expect(kafelek("Obecna seria")).toHaveTextContent("1dzień");
    expect(kafelek("Najdłuższa seria")).toHaveTextContent(
      "Najdłuższa seria2dni",
    );
    // 01.10 → 17.11: 48 dni, czyli 7 tygodni
    expect(kafelek("Łącznie")).toHaveTextContent("Łącznie5razy7 tygodni");
  });

  it("kalendarz: zrobione, pominięte, szare i legenda", () => {
    render(<HabitDetail data={dane()} />);
    expect(
      screen.getByRole("heading", { name: "Listopad 2026" }),
    ).toBeInTheDocument();
    expect(komorka("2026-11-02")).toHaveAttribute("data-state", "zrobione");
    expect(komorka("2026-11-04")).toHaveAttribute("data-state", "pominiete"); // śr zaplanowana, bez odhaczenia
    expect(komorka("2026-11-03")).toHaveAttribute("data-state", "szare"); // wt poza planem
    expect(komorka("2026-11-18")).toHaveAttribute("data-state", "przyszlosc");
    expect(screen.getByText("zrobione")).toBeInTheDocument();
    expect(screen.getByText("pominięte")).toBeInTheDocument();
    expect(screen.getByText("przed Tobą")).toBeInTheDocument();
    expect(screen.getByText("sam numer = dzień bez nawyku")).toBeInTheDocument();
  });

  it("nawigacja miesięcy: › wyłączony w bieżącym, ‹ na miesiącu startu", async () => {
    render(<HabitDetail data={dane()} />);
    const wstecz = screen.getByRole("button", { name: "Poprzedni miesiąc" });
    const dalej = screen.getByRole("button", { name: "Następny miesiąc" });
    expect(dalej).toBeDisabled();
    expect(wstecz).toBeEnabled();
    await userEvent.click(wstecz);
    expect(
      screen.getByRole("heading", { name: "Październik 2026" }),
    ).toBeInTheDocument();
    expect(wstecz).toBeDisabled(); // nawyk ruszył 1.10
    expect(dalej).toBeEnabled();
    // X/tydz. w październiku: nieodhaczone dni w przeszłości są neutralne, nie „pominięte”
    expect(komorka("2026-10-05")).toHaveAttribute("data-state", "neutralne");
    // dni przed startem są szare
    expect(komorka("2026-09-30")).toHaveAttribute("data-state", "szare");
  });

  it("historia harmonogramu: bieżąca wersja w nagłówku, poprzednie po rozwinięciu", async () => {
    render(<HabitDetail data={dane()} />);
    const karta = screen.getByRole("region", { name: "Harmonogram · od 01.11.2026" });
    expect(within(karta).getByText("pn, śr, pt, nd")).toBeInTheDocument();
    const przycisk = within(karta).getByRole("button", { name: "Historia" });
    expect(przycisk).toHaveAttribute("aria-expanded", "false");
    expect(within(karta).queryByText("3× w tygodniu")).toBeNull();
    await userEvent.click(przycisk);
    expect(within(karta).getByRole("button", { name: "Ukryj historię" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(within(karta).getByText("01.10 – 31.10.2026")).toBeInTheDocument();
    expect(within(karta).getByText("3× w tygodniu")).toBeInTheDocument();
    expect(within(karta).getByText("poprzedni")).toBeInTheDocument();
    expect(
      within(karta).getByText("Zmiana harmonogramu nie przelicza przeszłych dni."),
    ).toBeInTheDocument();
  });

  it("jedna wersja harmonogramu: bez przycisku Historia", () => {
    const d = dane();
    d.habits[0].schedules = d.habits[0].schedules.slice(1);
    render(<HabitDetail data={d} />);
    const karta = screen.getByRole("region", { name: "Harmonogram · od 01.11.2026" });
    expect(within(karta).queryByRole("button")).toBeNull();
  });

  it("Usuń → potwierdzenie → deleteHabit → /nawyki", async () => {
    deleteHabit.mockResolvedValue({ ok: true });
    render(<HabitDetail data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Więcej akcji" }));
    await userEvent.click(screen.getByRole("button", { name: "Usuń nawyk…" }));
    expect(screen.getByText("Usunąć nawyk „Rozciąganie”?")).toBeInTheDocument();
    expect(
      screen.getByText(/^Zniknie też historia: 5 odhaczeń/),
    ).toBeInTheDocument();
    const okno = screen.getByRole("alertdialog");
    await userEvent.click(within(okno).getByRole("button", { name: "Usuń na zawsze" }));
    expect(deleteHabit).toHaveBeenCalledWith("h1");
    await waitFor(() => expect(push).toHaveBeenCalledWith("/nawyki"));
  });

  it("błąd usuwania pokazuje komunikat i zostaje na stronie", async () => {
    deleteHabit.mockResolvedValue({
      ok: false,
      message: "Nie znaleziono nawyku.",
    });
    render(<HabitDetail data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Więcej akcji" }));
    await userEvent.click(screen.getByRole("button", { name: "Usuń nawyk…" }));
    await userEvent.click(
      within(screen.getByRole("alertdialog")).getByRole("button", { name: "Usuń na zawsze" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie znaleziono nawyku.",
    );
    expect(push).not.toHaveBeenCalled();
  });

  it("Edytuj otwiera okno edycji nawyku", async () => {
    render(<HabitDetail data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Edytuj" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("notatki: lista od najnowszej, Enter zapisuje przycięty tekst", async () => {
    addHabitNote.mockResolvedValue({ ok: true });
    render(<HabitDetail data={dane()} />);
    expect(screen.getByText("10.11")).toBeInTheDocument();
    expect(screen.getByText("Nowsza notatka")).toBeInTheDocument();
    const pole = screen.getByPlaceholderText("Dodaj notatkę");
    await userEvent.type(pole, "  Mocny trening  {Enter}");
    expect(addHabitNote).toHaveBeenCalledWith(
      "h1",
      dane().today,
      "Mocny trening",
    );
    await waitFor(() => expect(pole).toHaveValue(""));
  });

  it("notatki: pusty tekst nie woła akcji, błąd widać pod polem", async () => {
    addHabitNote.mockResolvedValue({
      ok: false,
      message: "Notatka może mieć maksymalnie 500 znaków.",
    });
    render(<HabitDetail data={dane()} />);
    const pole = screen.getByPlaceholderText("Dodaj notatkę");
    await userEvent.type(pole, "   {Enter}");
    expect(addHabitNote).not.toHaveBeenCalled();
    await userEvent.type(pole, "x{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Notatka może mieć maksymalnie 500 znaków.",
    );
    expect(pole).toHaveValue("   x");
  });

  it("podwójny Enter w trakcie zapisu woła addHabitNote raz", async () => {
    let zakoncz: (w: { ok: true }) => void = () => {};
    addHabitNote.mockReturnValue(new Promise((r) => (zakoncz = r)));
    render(<HabitDetail data={dane()} />);
    const pole = screen.getByPlaceholderText("Dodaj notatkę");
    await userEvent.type(pole, "Raz{Enter}{Enter}");
    expect(addHabitNote).toHaveBeenCalledTimes(1);
    expect(pole).toHaveFocus();
    zakoncz({ ok: true });
    await waitFor(() => expect(pole).toHaveValue(""));
    expect(pole).toHaveFocus();
  });
  it("nagłówek .topbar: okruszki .crumb, Edytuj i menu „⋯”", () => {
    render(<HabitDetail data={dane()} />);
    const link = screen.getByRole("link", { name: "Nawyki i sen" });
    const okruszki = link.parentElement as HTMLElement;
    expect(okruszki.className).toContain("text-sm");
    expect(okruszki.className).toContain("text-muted-foreground");
    const naglowek = okruszki.closest("header") as HTMLElement;
    expect(naglowek).toHaveClass("min-h-14", "px-8", "py-2", "bg-white");
    expect(screen.getByRole("button", { name: "Więcej akcji" }).className).toContain("h-8");
    const edytuj = screen.getByRole("button", { name: "Edytuj" });
    expect(edytuj.querySelector("svg")).not.toBeNull();
    expect(edytuj.className).toContain("h-8");
  });

  it("długa nazwa skraca się wielokropkiem w okruszkach i tytule", () => {
    const d = dane();
    d.habits[0].name = "Bardzo długa nazwa nawyku ".repeat(8).trim();
    render(<HabitDetail data={d} />);
    const okruszek = screen
      .getByRole("link", { name: "Nawyki i sen" })
      .parentElement?.querySelector("b") as HTMLElement;
    expect(okruszek).toHaveTextContent(d.habits[0].name);
    expect(okruszek.className).toContain("truncate");
    expect(okruszek.className).toContain("min-w-0");
    const tytul = screen.getByRole("heading", { level: 1 });
    expect(tytul.className).toContain("truncate");
  });

  it("podtytuł jak .hint, kafelki jako osobne karty .card", async () => {
    render(<HabitDetail data={dane()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    // Odznaki .bdg.sec.lg z ikonami (kalendarz, dzwonek) i .bdg.out.lg dla „od”
    const podtytul = screen.getByTestId("web-podtytul");
    const harmonogram = within(podtytul).getByText("pn, śr, pt, nd");
    expect(harmonogram).toHaveClass("bg-subtle", "h-[22px]");
    expect(harmonogram.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    const przypomnienie = within(podtytul).getByText("przypomnienie 20:30");
    expect(przypomnienie).toHaveClass("bg-subtle", "h-[22px]");
    expect(przypomnienie.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    const od = within(podtytul).getByText("od 01.10.2026");
    expect(od).toHaveClass("border-input", "bg-white", "h-[22px]");
    expect(od.querySelector("svg")).toBeNull();
    // Kafelki w karcie „hero” (KpiStrip bare): etykieta 13 px / 500
    const etykieta = screen.getByText("Łącznie");
    expect(etykieta).toHaveClass("text-[13px]", "font-medium");
  });

  it("kalendarz i notatki to karty z nagłówkiem; pole notatki jak .inp", () => {
    render(<HabitDetail data={dane()} />);
    for (const nazwa of ["Listopad 2026", "Notatki"]) {
      const h = screen.getByRole("heading", { name: nazwa });
      expect(h.className).toContain("text-base");
      const karta = h.closest("section") as HTMLElement;
      expect(karta.className).toContain("rounded-lg");
      expect(karta.className).toContain("shadow-card");
    }
    expect(screen.getByPlaceholderText("Dodaj notatkę").className).toContain(
      "shadow-xs",
    );
  });

  it("komórki kalendarza jak w makiecie; dziś z pierścieniem", () => {
    render(<HabitDetail data={dane()} />);
    const zrobione = komorka("2026-11-02");
    expect(zrobione).toHaveClass("bg-brand", "rounded-[9px]", "tabular-nums");
    expect(komorka("2026-11-04")).toHaveClass("bg-[#fff7ed]");
    expect(komorka("2026-11-03")).toHaveClass("bg-transparent", "border-transparent");
    expect(komorka("2026-11-18")).toHaveClass("border-dashed");
    // dzień spoza miesiąca: przezroczysty
    expect(komorka("2026-12-01")).toHaveClass("bg-transparent");
    expect(komorka("2026-11-17").className).toContain("#18181b");
    expect(komorka("2026-11-16").className).not.toContain("#18181b");
  });

  it("web: dzień bez nawyku bez tła, neutralny biały", async () => {
    render(<HabitDetail data={dane()} />);
    const szary = komorka("2026-11-03"); // wt poza planem
    expect(szary).toHaveAttribute("data-state", "szare");
    expect(szary).toHaveClass("bg-transparent");
    // X/tydz. w październiku: neutralne białe
    await userEvent.click(
      screen.getByRole("button", { name: "Poprzedni miesiąc" }),
    );
    const neutralny = komorka("2026-10-05");
    expect(neutralny).toHaveAttribute("data-state", "neutralne");
    expect(neutralny).toHaveClass("bg-white");
  });

  it("okno usuwania w stylu .dlg: opis 14 px, Usuń destructive z koszem", async () => {
    render(<HabitDetail data={dane()} />);
    await userEvent.click(screen.getByRole("button", { name: "Więcej akcji" }));
    await userEvent.click(screen.getByRole("button", { name: "Usuń nawyk…" }));
    const okno = screen.getByRole("alertdialog");
    expect(
      within(okno).getByText(/^Zniknie też historia: 5 odhaczeń/)
        .className,
    ).toContain("text-sm");
    const usun = within(okno).getByRole("button", { name: "Usuń na zawsze" });
    expect(usun.className).toContain("bg-destructive");
    expect(usun.querySelector("svg")).not.toBeNull();
    expect(
      within(okno).getByRole("button", { name: "Anuluj" }).className,
    ).toContain("bg-transparent");
  });
});

describe("HabitDetail (Northwind)", () => {
  it("„Skuteczność tygodniowa” (8 tygodni) i „Następny raz” w karcie podsumowania", () => {
    render(<HabitDetail data={dane()} />);
    expect(
      screen.getByRole("img", { name: /^Skuteczność w ostatnich 8 tygodniach:/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Następny raz" })).toBeInTheDocument();
    expect(screen.queryByText(/Zrobiłem dziś dodatkowo/)).toBeNull();
  });

  it("okruszki zaczynają się od „rhytm”", () => {
    render(<HabitDetail data={dane()} />);
    expect(screen.getByText("rhytm")).toBeInTheDocument();
  });

  it("przypięcie: plakietka i menu czytają pole „pinned”, nie „showOnToday”", async () => {
    const d = dane();
    d.habits[0].pinned = true;
    render(<HabitDetail data={d} />);
    expect(within(screen.getByTestId("web-podtytul")).getByText("w pasku bocznym")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Więcej akcji" }));
    expect(screen.getByRole("button", { name: "Odepnij" })).toBeInTheDocument();
  });
});

// 3 z 4: codziennie od 14.11, dziś 17.11, zrobione 14–16
function trzyZCzterech(): HabitDetailData {
  const d = dane();
  d.habits[0].schedules = [{ validFrom: "2026-11-14", type: "daily", weekdays: [], timesPerWeek: null }];
  d.checks = ["2026-11-14", "2026-11-15", "2026-11-16"].map((date) => ({ habitId: "h1", date }));
  return d;
}

describe("HabitDetail: karta skuteczności (NWHabitDetail)", () => {
  it("pierścień 132 px ze skutecznością 30 dni, po zmianie zakresu „od” daty startu", async () => {
    render(<HabitDetail data={trzyZCzterech()} />);
    const karta = screen.getByRole("region", { name: "Podsumowanie nawyku" });
    const pierscien = within(karta).getByRole("img", { name: "Skuteczność 75%" });
    expect(pierscien).toHaveAttribute("width", "132");
    expect(pierscien.querySelectorAll("circle")[1]).toHaveAttribute("stroke-dasharray", "75 100");
    expect(within(karta).getByText("30 dni")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    expect(within(karta).getByRole("img", { name: "Skuteczność 75%" })).toBeInTheDocument();
    expect(within(karta).getByText("od 14.11")).toBeInTheDocument();
    expect(within(karta).getByText("od początku")).toBeInTheDocument();
  });

  it("„Od początku” liczy od pierwszej wersji (01.10)", async () => {
    render(<HabitDetail data={dane()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    expect(screen.getByText("od 01.10")).toBeInTheDocument();
  });

  it("„Następny raz” w lewej kolumnie: dzień, data słownie i przypomnienie", () => {
    render(<HabitDetail data={dane()} />);
    const lewa = screen.getByRole("heading", { name: "Skuteczność" }).closest("div.bg-brand-soft") as HTMLElement;
    expect(lewa).not.toBeNull();
    const nastepny = within(lewa).getByRole("heading", { name: "Następny raz" }).parentElement as HTMLElement;
    // dziś wt 17.11 poza planem → śr 18.11
    expect(nastepny).toHaveTextContent("18Środa, 18 listopadaprzypomnienie o 20:30");
    expect(nastepny).toHaveTextContent("Dziś (wtorek) nie ma go w planie, więc seria się nie psuje.");
  });

  it("8 słupków tygodni z podpisem N/3, kolory wg wyniku, bieżący pogrubiony", () => {
    const d = dane();
    d.habits[0].schedules = d.habits[0].schedules.slice(0, 1); // 3× w tygodniu od 01.10
    // tydzień 9.11: 3/3, tydzień 2.11: 2/3, tydzień 26.10: 1/3, bieżący 16.11: 1/3
    d.checks = ["2026-10-27", "2026-11-02", "2026-11-04", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-16"].map(
      (date) => ({ habitId: "h1", date }),
    );
    render(<HabitDetail data={d} />);
    expect(screen.getByText("ostatnie 8 tygodni · cel 3 z 3")).toBeInTheDocument();
    const wykres = screen.getByRole("img", { name: /^Skuteczność w ostatnich 8 tygodniach:/ });
    const slupki = Array.from(wykres.children) as HTMLElement[];
    expect(slupki).toHaveLength(8);
    expect(slupki.map((s) => s.firstElementChild?.textContent)).toEqual([
      "0/3", "0/3", "0/3", "0/3", "1/3", "2/3", "3/3", "1/3",
    ]);
    const kolor = (i: number) => (slupki[i].querySelector("i") as HTMLElement).className;
    expect(kolor(6)).toContain("bg-brand");
    expect(kolor(5)).toContain("bg-data");
    expect(kolor(4)).toContain("bg-brand-border");
    // brak wyniku: słupek o minimalnej wysokości 4 %
    expect((slupki[0].querySelector("i") as HTMLElement).style.height).toBe("4%");
    expect(slupki[7]).toHaveClass("font-semibold");
    expect(slupki[6]).not.toHaveClass("font-semibold");
  });

  it("800–1100 px: karta podsumowania i siatka pod nią przechodzą w jedną kolumnę", () => {
    render(<HabitDetail data={dane()} />);
    const karta = screen.getByRole("region", { name: "Podsumowanie nawyku" });
    expect(karta).toHaveClass("grid-cols-[304px_minmax(0,1fr)]", "max-[1100px]:grid-cols-1");
    const dol = screen.getByRole("heading", { name: "Listopad 2026" }).closest("section")?.parentElement as HTMLElement;
    expect(dol).toHaveClass("grid-cols-[minmax(0,1fr)_360px]", "max-[1100px]:grid-cols-1");
  });

  it("nawyk bez historii: bez NaN, pierścień pusty", () => {
    const d = dane();
    d.habits[0].schedules = [{ validFrom: "2026-11-17", type: "times_per_week", weekdays: [], timesPerWeek: 3 }];
    d.checks = [];
    render(<HabitDetail data={d} />);
    const web = screen.getByTestId("web-nawyk");
    expect(web.textContent).not.toMatch(/NaN|undefined|Infinity/);
    expect(web.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(screen.getByRole("img", { name: "Skuteczność 0%" })).toBeInTheDocument();
  });

  it("nawyk bez wersji harmonogramu renderuje się bez NaN", () => {
    const d = dane();
    d.habits[0].schedules = [];
    d.checks = [];
    render(<HabitDetail data={d} />);
    const web = screen.getByTestId("web-nawyk");
    expect(web.innerHTML).not.toMatch(/NaN|Infinity/);
    expect(screen.getByRole("img", { name: "Skuteczność: brak danych" })).toBeInTheDocument();
  });
});

describe("HabitDetail: klikalny kalendarz", () => {
  it("klik w zrobiony dzień odznacza go przez setHabitCheck, w pominięty odhacza", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    render(<HabitDetail data={dane()} />);
    await userEvent.click(komorka("2026-11-16"));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-16", false);
    await waitFor(() => expect(komorka("2026-11-16")).toHaveAttribute("data-state", "pominiete"));
    await userEvent.click(komorka("2026-11-04"));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-04", true);
    await waitFor(() => expect(komorka("2026-11-04")).toHaveAttribute("data-state", "zrobione"));
    expect(toastError).not.toHaveBeenCalled();
  });

  it("odhaczenie przelicza kafelki od razu (stan ze store, nie ze stałych danych)", async () => {
    setHabitCheck.mockReturnValue(new Promise(() => {}));
    render(<HabitDetail data={dane()} />);
    await userEvent.click(komorka("2026-11-04"));
    expect(screen.getByText("W tym miesiącu").parentElement).toHaveTextContent("W tym miesiącu6z 10");
  });

  it("błąd zapisu: komórka wraca i pokazuje się toast", async () => {
    setHabitCheck.mockResolvedValue({ ok: false, message: "x" });
    render(<HabitDetail data={dane()} />);
    await userEvent.click(komorka("2026-11-16"));
    await waitFor(() => expect(toastError).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie."));
    expect(komorka("2026-11-16")).toHaveAttribute("data-state", "zrobione");
    expect(komorka("2026-11-16")).toHaveAttribute("aria-pressed", "true");
  });

  it("szybkie podwójne kliknięcie: drugi zapis czeka na pierwszy, przy błędzie stan wraca", async () => {
    const odpowiedzi: ((w: { ok: boolean }) => void)[] = [];
    setHabitCheck.mockImplementation(() => new Promise((r) => odpowiedzi.push(r)));
    render(<HabitDetail data={dane()} />);
    await userEvent.dblClick(komorka("2026-11-04"));
    expect(setHabitCheck.mock.calls).toEqual([["h1", "2026-11-04", true]]);
    expect(komorka("2026-11-04")).toHaveAttribute("data-state", "pominiete");
    odpowiedzi[0]({ ok: false });
    await waitFor(() => expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-04", false));
    odpowiedzi[1]({ ok: false });
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    expect(komorka("2026-11-04")).toHaveAttribute("data-state", "pominiete");
    expect(komorka("2026-11-04")).toHaveAttribute("aria-pressed", "false");
  });
});

// Codziennie od 01.11, dziś 17.11 (dziś nieodhaczone nie przerywa serii)
function codziennie(dni: number[], od = "2026-11-01"): HabitDetailData {
  const d = dane();
  d.habits[0].schedules = [{ validFrom: od, type: "daily", weekdays: [], timesPerWeek: null }];
  d.checks = dni.map((n) => ({ habitId: "h1", date: `2026-11-${String(n).padStart(2, "0")}` }));
  return d;
}
const plakietkaRekordu = () =>
  within(screen.getByText("Najdłuższa seria").parentElement as HTMLElement).queryByText("nowy rekord");

describe("HabitDetail: poprawki po przeglądzie", () => {
  it("nawyk ilościowy: dzień częściowy ma opis „częściowo”, klik odhacza cały cel", async () => {
    setHabitCheck.mockResolvedValue({ ok: true });
    const d = dane();
    d.habits[0].goalQty = 3;
    d.progress = [{ habitId: d.habits[0].id, date: "2026-11-13", qty: 1 }];
    render(<HabitDetail data={d} />);
    const dzien = screen.getByRole("button", { name: "13 listopada 2026 · częściowo" });
    expect(dzien).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(dzien);
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-13", true);
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "13 listopada 2026 · zrobione" })).toHaveAttribute("aria-pressed", "true"),
    );
    // zrobiony dzień wraca do „bez wpisu” (pominięty w planie)
    await userEvent.click(screen.getByRole("button", { name: "13 listopada 2026 · zrobione" }));
    expect(setHabitCheck).toHaveBeenLastCalledWith("h1", "2026-11-13", false);
  });

  it("nawyk z początkiem w przyszłości: „Łącznie” bez ujemnych tygodni", async () => {
    const d = dane();
    d.habits[0].schedules = [{ validFrom: "2026-11-30", type: "daily", weekdays: [], timesPerWeek: null }];
    d.checks = [];
    render(<HabitDetail data={d} />);
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    const kafelek = screen.getByText("Łącznie").parentElement as HTMLElement;
    expect(kafelek).toHaveTextContent("Łącznie0razy");
    expect(kafelek.textContent).not.toMatch(/-|tydz|tygod/);
  });

  it("„nowy rekord”: przy serii ostro dłuższej od poprzedniego rekordu", () => {
    render(<HabitDetail data={codziennie([1, 2, 13, 14, 15, 16])} />);
    expect(plakietkaRekordu()).not.toBeNull();
  });

  it("„nowy rekord”: nie przy wyrównaniu rekordu", () => {
    render(<HabitDetail data={codziennie([1, 2, 3, 4, 13, 14, 15, 16])} />);
    expect(plakietkaRekordu()).toBeNull();
  });

  it("„nowy rekord”: nie przy serii 1 i 2 dni nowego nawyku", () => {
    const { unmount } = render(<HabitDetail data={codziennie([16], "2026-11-16")} />);
    expect(plakietkaRekordu()).toBeNull();
    unmount();
    render(<HabitDetail data={codziennie([15, 16], "2026-11-15")} />);
    expect(plakietkaRekordu()).toBeNull();
  });

  it("„nowy rekord” przy serii tygodniowej: 3 tygodnie po rekordzie 1 tygodnia", () => {
    const d = dane();
    d.habits[0].schedules = d.habits[0].schedules.slice(0, 1); // 3× w tygodniu od 01.10
    d.checks = [
      "2026-10-05", "2026-10-06", "2026-10-07",
      "2026-10-26", "2026-10-27", "2026-10-28",
      "2026-11-02", "2026-11-03", "2026-11-04",
      "2026-11-09", "2026-11-10", "2026-11-11",
      "2026-11-16",
    ].map((date) => ({ habitId: "h1", date }));
    render(<HabitDetail data={d} />);
    expect(plakietkaRekordu()).not.toBeNull();
  });

  it("„Od początku” nie liczy odhaczeń poza planem, tak jak 30 dni", async () => {
    const d = dane();
    d.today = "2026-11-09"; // pn
    d.habits[0].schedules = [{ validFrom: "2026-11-02", type: "weekdays", weekdays: [1], timesPerWeek: null }];
    // 3.11 (wt) to odhaczenie osierocone zmianą harmonogramu
    d.checks = ["2026-11-02", "2026-11-03"].map((date) => ({ habitId: "h1", date }));
    render(<HabitDetail data={d} />);
    expect(screen.getByRole("img", { name: "Skuteczność 50%" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Od początku" }));
    expect(screen.getByRole("img", { name: "Skuteczność 50%" })).toBeInTheDocument();
  });

  it("plakietka skuteczności: 0 pkt neutralnie, spadek z minusem „−”", () => {
    const zero = codziennie([], "2026-09-01");
    const { unmount } = render(<HabitDetail data={zero} />);
    expect(screen.getByText("0 pkt vs wcześniej")).toHaveClass("bg-subtle");
    unmount();
    const spadek = codziennie([], "2026-09-01");
    // pełne poprzednie 30 dni (19.09–18.10), puste ostatnie
    for (let i = 0; i < 30; i++) {
      const dzien = new Date(Date.UTC(2026, 8, 19 + i)).toISOString().slice(0, 10);
      spadek.checks.push({ habitId: "h1", date: dzien });
    }
    render(<HabitDetail data={spadek} />);
    expect(screen.getByText("−100 pkt vs wcześniej")).toHaveClass("bg-warning-soft");
  });
});
