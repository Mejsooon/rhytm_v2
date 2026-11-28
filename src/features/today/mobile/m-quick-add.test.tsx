import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createGymSession, saveActivity, saveSleepLog, push, createBlock, saveRun, createHabit, refresh, toastSuccess } = vi.hoisted(
  () => ({
    createGymSession: vi.fn(),
    saveActivity: vi.fn(),
    saveSleepLog: vi.fn(),
    push: vi.fn(),
    createBlock: vi.fn(),
    saveRun: vi.fn(),
    createHabit: vi.fn(),
    refresh: vi.fn(),
    toastSuccess: vi.fn(),
  }),
);
vi.mock("@/features/calendar/actions", () => ({ createBlock }));
vi.mock("@/features/sport/actions", () => ({ saveRun, createGymSession }));
vi.mock("@/features/sport/activity-actions", () => ({ saveActivity }));
vi.mock("@/features/habits/actions", () => ({ createHabit, saveSleepLog }));
vi.mock("sonner", () => ({ toast: { success: toastSuccess } }));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh, push }),
}));

import { kategoria } from "@/features/calendar/mobile/fixtures";
import { quickWhenOptions } from "../model";
import { MQuickAdd } from "./m-quick-add";

// Wtorek 17.11.2026, 10:20, tydzień od poniedziałku → następny tydzień od Pn 23.11
const kategorie = [
  { ...kategoria("sys", "Sport", "#c2410c"), is_system: true, position: 0 },
  { ...kategoria("ukr", "Ukryta", "#999999"), hidden: true, position: 1 },
  { ...kategoria("c3", "Praca", "#0070f3"), position: 3 },
  { ...kategoria("c2", "Studia", "#15803d"), position: 2 },
];

function pokaz(onClose = vi.fn()) {
  render(
    <MQuickAdd
      today="2026-11-17"
      nowMin={10 * 60 + 20}
      weekStart="mon"
      categories={kategorie}
      templates={[{ id: "t1", name: "Push" }]}
      kinds={[{ name: "Tenis", color: "#65a30d", hasDistance: false, met: 7 }, { name: "Rower", color: "#0891b2", hasDistance: true, met: 7 }]}
      sleepLogs={[]}
      onFullActivity={vi.fn()}
      onClose={onClose}
    />,
  );
  return onClose;
}

function chipy() {
  const kiedy = screen.queryByRole("group", { name: "Kiedy" });
  return kiedy
    ? within(kiedy)
        .getAllByRole("button")
        .map((b) => b.textContent)
    : [];
}

beforeEach(() => {
  createBlock.mockResolvedValue({ ok: true });
  saveRun.mockResolvedValue({ ok: true });
  createHabit.mockResolvedValue({ ok: true });
  createGymSession.mockResolvedValue({ ok: true, id: "s9" });
  saveActivity.mockResolvedValue({ ok: true });
  saveSleepLog.mockResolvedValue({ ok: true });
});
afterEach(() => vi.clearAllMocks());

describe("MQuickAdd", () => {
  it("segment zmienia etykietę, placeholder i chipy", async () => {
    const user = userEvent.setup();
    pokaz();
    expect(
      screen.getByRole("dialog", { name: "Szybko dodaj" }),
    ).toBeInTheDocument();
    // Domyślny rodzaj to „Blok”; rodzaju „Zadanie” nie ma (zadanie należy do bloku)
    expect(screen.queryByRole("radio", { name: "Zadanie" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Blok" })).toBeChecked();
    expect(screen.getByLabelText("Blok w kalendarzu")).toHaveAttribute(
      "placeholder",
      "Nazwa bloku, np. Nauka SQL",
    );
    expect(chipy()).toEqual(["Dziś", "Dziś 18:00", "Jutro", "Pn 23.11"]);

    await user.click(screen.getByRole("radio", { name: "Bieg" }));
    expect(screen.getByLabelText("Bieg")).toHaveAttribute(
      "placeholder",
      "Np. 10 km spokojnie",
    );
    expect(chipy()).toEqual(["Dziś", "Dziś 18:00", "Jutro", "Pn 23.11"]);

    await user.click(screen.getByRole("radio", { name: "Nawyk" }));
    expect(screen.getByLabelText("Nawyk")).toHaveAttribute(
      "placeholder",
      "Np. Woda 2 l",
    );
    // Nawyk: bez chipów „Kiedy”
    expect(chipy()).toEqual([]);
    expect(screen.queryByText("Kiedy")).not.toBeInTheDocument();
  });

  it("przycisk typu jest nieaktywny przy pustym polu", async () => {
    const user = userEvent.setup();
    pokaz();
    const dodaj = screen.getByRole("button", { name: "Dodaj blok" });
    expect(dodaj).toBeDisabled();
    await user.type(screen.getByLabelText("Blok w kalendarzu"), "   ");
    expect(dodaj).toBeDisabled();
    await user.type(screen.getByLabelText("Blok w kalendarzu"), "Pranie");
    expect(dodaj).toBeEnabled();
  });

  it("blok „Dziś 18:00” → 18:00–19:00 z pierwszą widoczną kategorią", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Blok" }));
    await user.type(screen.getByLabelText("Blok w kalendarzu"), "Nauka SQL");
    await user.click(screen.getByRole("button", { name: "Dziś 18:00" }));
    await user.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(createBlock).toHaveBeenCalledWith({
      title: "Nauka SQL",
      categoryId: "c2",
      date: "2026-11-17",
      startMin: 18 * 60,
      durationMin: 60,
      recurrence: null,
      note: "",
      remind: true,
    });
  });

  it("bieg „8 km spokojnie” „Jutro” → plan easy 8 km jutro 18:00", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Bieg" }));
    await user.type(screen.getByLabelText("Bieg"), "8 km spokojnie");
    await user.click(screen.getByRole("button", { name: "Jutro" }));
    await user.click(screen.getByRole("button", { name: "Zaplanuj bieg" }));
    expect(saveRun).toHaveBeenCalledWith({
      kind: "easy",
      date: "2026-11-18",
      start: "18:00",
      distanceKm: 8,
      durationS: null,
      difficulty: null,
      note: "",
      showInCalendar: true,
    });
  });

  it("nawyk → codzienny z nazwą z pola", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Nawyk" }));
    await user.type(screen.getByLabelText("Nawyk"), "Woda 2 l");
    await user.click(screen.getByRole("button", { name: "Dodaj nawyk" }));
    expect(createHabit).toHaveBeenCalledWith({
      name: "Woda 2 l",
      schedule: { type: "daily", weekdays: [], timesPerWeek: null },
      remindAt: null,
      showOnToday: true,
    });
  });

  it("błąd zostaje w arkuszu", async () => {
    createBlock.mockResolvedValue({
      ok: false,
      message: "Nie udało się zapisać. Spróbuj ponownie.",
    });
    const user = userEvent.setup();
    const onClose = pokaz();
    await user.type(screen.getByLabelText("Blok w kalendarzu"), "Pranie");
    await user.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Nie udało się zapisać. Spróbuj ponownie.",
    );
    expect(onClose).not.toHaveBeenCalled();
    expect(toastSuccess).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("link „Pełny formularz bloku” niesie datę, godzinę i tytuł", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Blok" }));
    await user.type(screen.getByLabelText("Blok w kalendarzu"), "Nauka & SQL");
    await user.click(screen.getByRole("button", { name: "Jutro" }));
    expect(
      screen.getByRole("link", { name: /Pełny formularz bloku/ }),
    ).toHaveAttribute(
      "href",
      "/kalendarz?nowy=blok&data=2026-11-18&godzina=09:00&tytul=Nauka%20%26%20SQL",
    );
    expect(
      screen.queryByRole("link", { name: /Pełny formularz biegu/ }),
    ).not.toBeInTheDocument();
  });

  it("link „Pełny formularz biegu” niesie datę i godzinę", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Bieg" }));
    expect(
      screen.getByRole("link", { name: /Pełny formularz biegu/ }),
    ).toHaveAttribute("href", "/sport?nowy=bieg&data=2026-11-17&godzina=11:00");
  });

  it("stuknięcie „Pełny formularz” zamyka arkusz (Activity nie trzyma go otwartego)", async () => {
    const user = userEvent.setup();
    const onClose = pokaz();
    await user.click(screen.getByRole("radio", { name: "Blok" }));
    // jsdom nie nawiguje między dokumentami — blokujemy domyślną akcję linku (bez szumu w logu)
    const bezNawigacji = (e: Event) => e.preventDefault();
    document.addEventListener("click", bezNawigacji);
    await user.click(
      screen.getByRole("link", { name: /Pełny formularz bloku/ }),
    );
    document.removeEventListener("click", bezNawigacji);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("„Zamknij” zamyka arkusz", async () => {
    const user = userEvent.setup();
    const onClose = pokaz();
    await user.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("bez rodzaju „Zadanie”, domyślnie Blok", () => {
    pokaz();
    expect(screen.getByRole("radio", { name: "Blok" })).toBeChecked();
    expect(screen.queryByRole("radio", { name: "Zadanie" })).not.toBeInTheDocument();
  });

  it("chipy „Kiedy” mają aria-pressed i nigdy nie ma „Bez daty”", async () => {
    const user = userEvent.setup();
    pokaz();
    for (const rodzaj of ["Blok", "Bieg"]) {
      await user.click(screen.getByRole("radio", { name: rodzaj }));
      const kiedy = screen.getByRole("group", { name: "Kiedy" });
      expect(within(kiedy).getAllByRole("button").length).toBeGreaterThan(0);
      for (const chip of within(kiedy).getAllByRole("button")) {
        expect(chip).toHaveAttribute("aria-pressed");
      }
      expect(
        within(kiedy).getByRole("button", { name: "Dziś" }),
      ).toHaveAttribute("aria-pressed", "true");
      expect(
        screen.queryByRole("button", { name: "Bez daty" }),
      ).not.toBeInTheDocument();
    }
  });

  it("quickWhenOptions nie zwraca „Bez daty” dla żadnego rodzaju", () => {
    for (const rodzaj of ["block", "run", "habit"] as const) {
      const etykiety = quickWhenOptions(
        rodzaj,
        "2026-11-17",
        10 * 60 + 20,
        "mon",
      ).map((o) => o.label);
      expect(etykiety).not.toContain("Bez daty");
    }
  });

  it("stopka: przycisk typu na całą szerokość", () => {
    pokaz();
    expect(screen.getByRole("button", { name: "Dodaj blok" }).className).toContain(
      "w-full",
    );
  });

  it("sześć typów w kolejności z makiety", () => {
    pokaz();
    const rodzaje = within(screen.getByRole("radiogroup", { name: "Rodzaj" })).getAllByRole("radio");
    expect(rodzaje.map((r) => r.textContent)).toEqual(["Blok", "Bieg", "Siłownia", "Aktywność", "Sen", "Nawyk"]);
  });

  it("siłownia: szablon i „Pusty”; „Zaplanuj trening” zapisuje, „Rozpocznij teraz” otwiera dziennik", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Siłownia" }));
    const szablony = screen.getByRole("group", { name: "Szablon" });
    expect(within(szablony).getAllByRole("button").map((b) => b.textContent)).toEqual(["Push", "Pusty"]);
    await user.click(screen.getByRole("button", { name: "Jutro" }));
    await user.click(screen.getByRole("button", { name: "Zaplanuj trening" }));
    expect(createGymSession).toHaveBeenCalledWith({ date: "2026-11-18", start: "18:00", templateId: "t1" });
    await user.click(screen.getByRole("button", { name: "Rozpocznij teraz" }));
    expect(createGymSession).toHaveBeenLastCalledWith({ date: "2026-11-17", start: "10:20", templateId: "t1" });
    // „Rozpocznij teraz” stoi w stopce, pod przyciskiem głównym (CMQuickAdd)
    expect(screen.getByRole("button", { name: "Rozpocznij teraz" }).parentElement).toBe(screen.getByRole("button", { name: "Zaplanuj trening" }).parentElement);
    expect(push).toHaveBeenCalledWith("/sport/trening/s9");
  });

  it("aktywność: wybrany rodzaj jako plan; podwójne stuknięcie zapisuje raz", async () => {
    // Zapis w toku: drugie stuknięcie nie może wysłać go drugi raz
    saveActivity.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Aktywność" }));
    await user.click(screen.getByRole("button", { name: "Rower" }));
    await user.dblClick(screen.getByRole("button", { name: "Zapisz aktywność" }));
    expect(saveActivity).toHaveBeenCalledTimes(1);
    expect(saveActivity).toHaveBeenCalledWith(expect.objectContaining({ kind: "Rower", hasDistance: true, done: false, date: "2026-11-17", start: "11:00" }));
  });

  it("sen: godziny i długość, bez „Kiedy”", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Sen" }));
    expect(screen.queryByText("Kiedy")).not.toBeInTheDocument();
    expect(screen.getByText("Długość: 7 h 30 min · noc 16/17.11")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(saveSleepLog).toHaveBeenCalledWith(expect.objectContaining({ date: "2026-11-17", sleptAt: "23:40", wokeAt: "07:10" }));
    expect(screen.getByRole("link", { name: /Pełny wpis snu/ })).toHaveAttribute("href", "/nawyki?tab=sen&nowy=sen");
  });

  it("zmiana typu nie przenosi wybranego szablonu na rodzaj aktywności", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: "Siłownia" }));
    await user.click(screen.getByRole("button", { name: "Pusty" }));
    await user.click(screen.getByRole("radio", { name: "Aktywność" }));
    expect(screen.getByRole("button", { name: "Tenis" })).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("radio", { name: "Siłownia" }));
    expect(screen.getByRole("button", { name: "Push" })).toHaveAttribute("aria-pressed", "true");
  });
});
