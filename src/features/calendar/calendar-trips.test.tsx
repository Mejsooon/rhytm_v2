import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { akcje, changeOccurrence, toast, refresh } = vi.hoisted(() => ({
  akcje: { movePoint: vi.fn(), restoreSkipped: vi.fn(), setBookingCalendar: vi.fn(), setPointCalendar: vi.fn(), undoTrip: vi.fn() },
  changeOccurrence: vi.fn(),
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  refresh: vi.fn(),
}));
vi.mock("@/features/travel/actions", () => akcje);
vi.mock("./actions", () => ({ createBlock: vi.fn(), changeOccurrence, loadMoveBusy: vi.fn() }));
vi.mock("./settings-actions", () => ({ saveCalendarSettings: vi.fn() }));
vi.mock("@/features/categories/actions", () => ({ setCategoryHidden: vi.fn(), createCategory: vi.fn() }));
vi.mock("@/features/habits/actions", () => ({ setHabitCheck: vi.fn(), setHabitProgress: vi.fn() }));
vi.mock("@/features/today/status-actions", () => ({ setBlockStatus: vi.fn(), moveOccurrence: vi.fn(), restoreOccurrence: vi.fn() }));
vi.mock("@/features/tasks/actions", () => ({ addTask: vi.fn(), toggleTask: vi.fn(), deleteTask: vi.fn() }));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh }) }));

import { skipPreview, type TripData } from "@/features/travel/model";
import { lizbona, schedule } from "@/features/travel/test-data";
import { CalendarView } from "./calendar-view";
import type { CalendarData } from "./load-calendar";

const PIATEK = "2027-02-12";
const CZYTANIE_W_NIEDZIELE = /^Czytanie, Niedziela/;

// Tydzień z makiety: wyjazd 12–16.02, stałe bloki i treningi pominięte poza „Czytaniem”
function dane(trip: TripData = lizbona()): CalendarData {
  const plan = schedule();
  const { items } = skipPreview(plan, { from: trip.trip.start, to: trip.trip.end, today: "2026-11-17", keep: trip.trip.keep, bookings: trip.bookings });
  return {
    projects: [],
    blockProjects: new Map(),
    statuses: [],
    statusSince: "2026-11-17",
    blocks: plan.blocks,
    exceptions: items.filter((i) => i.key.startsWith("b:")).map((i) => {
      const [, block_id, occurrence_date] = i.key.split(":");
      return { block_id, occurrence_date, user_id: "u1", kind: "cancelled", new_start_local: null, new_duration_min: null, new_title: null, trip_id: trip.trip.id };
    }),
    tasks: [],
    categories: [],
    profile: { timezone: "Europe/Warsaw", weekStart: "mon", clock: "24", currency: "zł" },
    sport: [],
    trips: { context: { timezone: "Europe/Warsaw", clock: "24", currency: "zł" }, trips: [trip], skips: { [trip.trip.id]: items } },
  };
}
const ekran = (data = dane(), p: Partial<Parameters<typeof CalendarView>[0]> = {}) => <CalendarView view="tydzien" date={PIATEK} today="2026-11-17" nowMinutes={600} data={data} {...p} />;
const wpis = (nazwa: RegExp) => screen.getByRole("button", { name: nazwa });
// „Cofnij” z ostatniego toastu
const cofnij = () => toast.mock.lastCall?.[1].action.onClick();

beforeEach(() => {
  vi.clearAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true, undo: { stan: "przed" } });
});

describe("wpisy wyjazdu", () => {
  it("„Usuń z Kalendarza” chowa punkt, a „Cofnij” przywraca wyjazd", async () => {
    const user = userEvent.setup();
    render(ekran());
    await user.click(wpis(/^Pałac Pena/));
    const dymek = screen.getByRole("dialog", { name: "Pałac Pena" });
    expect(within(dymek).getByRole("link", { name: "Otwórz wyjazd" })).toHaveAttribute("href", "/podroze/lis");
    await user.click(within(dymek).getByRole("button", { name: "Usuń z Kalendarza" }));
    expect(screen.queryByRole("button", { name: /^Pałac Pena/ })).toBeNull();
    expect(akcje.setPointCalendar).toHaveBeenCalledWith("lis", "lis-p8", false);
    await waitFor(() => expect(toast).toHaveBeenCalled());
    await cofnij();
    expect(akcje.undoTrip).toHaveBeenCalledWith({ stan: "przed" });
  });

  it("nieudany zapis zostawia punkt w Kalendarzu", async () => {
    const user = userEvent.setup();
    akcje.setPointCalendar.mockResolvedValue({ ok: false, message: "x" });
    render(ekran());
    await user.click(wpis(/^Pałac Pena/));
    await user.click(screen.getByRole("button", { name: "Usuń z Kalendarza" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(wpis(/^Pałac Pena/)).toBeInTheDocument();
    expect(toast).not.toHaveBeenCalled();
  });

  it("lot przez północ na granicy widoku: druga część ma pełny dymek", async () => {
    const user = userEvent.setup();
    render(ekran(dane(), { view: "dzien", date: "2027-02-17" }));
    await user.click(wpis(/^Lot LIS → WAW/));
    expect(screen.getByRole("dialog")).toHaveTextContent("Wt. 16 lutego 19:40 – śr. 00:35");
  });

  it("miesiąc pokazuje lot przez północ raz, a klik we wpis otwiera jego dymek w tygodniu", async () => {
    const { rerender } = render(ekran(dane(), { view: "miesiac" }));
    expect(screen.getAllByRole("link", { name: /^Lot LIS → WAW/ })).toHaveLength(1);
    const link = screen.getByRole("link", { name: /^Pociąg do Sintry/ });
    expect(link).toHaveAttribute("href", "/kalendarz?widok=tydzien&data=2027-02-14");
    fireEvent.click(link);
    rerender(ekran(dane(), { date: "2027-02-14" }));
    expect(await screen.findByRole("dialog", { name: "Pociąg do Sintry" })).toBeInTheDocument();
  });

  it("agenda ma wyjazd w każdym dniu i otwiera tylko kliknięty wiersz", async () => {
    const user = userEvent.setup();
    render(ekran(dane(), { agenda: true }));
    const [piatek, sobota] = ["2027-02-12", "2027-02-13"].map((d) => within(screen.getByTestId(`agenda-${d}`)).getByRole("button", { name: /Lizbona/ }));
    await user.click(sobota);
    expect(screen.getByRole("dialog", { name: "Lizbona" })).toBeInTheDocument();
    expect(sobota).toHaveAttribute("aria-expanded", "true");
    expect(piatek).toHaveAttribute("aria-expanded", "false");
  });

  it("bez wyjazdów Kalendarz działa jak dotąd", () => {
    render(ekran({ ...dane(), trips: undefined }));
    expect(wpis(CZYTANIE_W_NIEDZIELE)).toBeInTheDocument();
  });
});

describe("pominięte zajęcia", () => {
  it("pokazują się z dymku paska, „Przywróć” zapisuje i da się cofnąć", async () => {
    const user = userEvent.setup();
    render(ekran());
    expect(wpis(CZYTANIE_W_NIEDZIELE)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Siłownia — klatka/ })).toBeNull();
    await user.click(wpis(/^Wyjazd Lizbona/));
    await user.click(screen.getByRole("button", { name: "Pokaż pominięte" }));
    await user.click(wpis(/^Siłownia — klatka.*Pominięty/));
    await user.click(screen.getByRole("button", { name: "Przywróć" }));
    expect(akcje.restoreSkipped).toHaveBeenCalledWith("lis", `t:t-klatka:${PIATEK}`);
    await waitFor(() => expect(toast).toHaveBeenCalledWith("„Siłownia — klatka” wraca do planu · pt. 12.02", expect.anything()));
    await cofnij();
    expect(akcje.undoTrip).toHaveBeenCalled();
    await user.click(wpis(/^Wyjazd Lizbona/));
    await user.click(screen.getByRole("button", { name: "Ukryj pominięte" }));
    expect(screen.queryByRole("button", { name: /Pominięty/ })).toBeNull();
  });
});

describe("przeciąganie", () => {
  // Kolumny po 100 px od x = 60, godzina = 48 px
  beforeEach(() => {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      if (this.dataset.testid === "przewijanie") return new DOMRect(0, 0, 800, 2000);
      const dzien = this.dataset.kolumna;
      return dzien ? new DOMRect(60 + ((Date.parse(dzien) - Date.parse("2027-02-08")) / 864e5) * 100, 0, 100, 1152) : new DOMRect(0, 0, 0, 0);
    });
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });
  const punkt = (dzien: number, min: number) => ({ clientX: 110 + dzien * 100, clientY: (min / 60) * 48, pointerId: 1 });
  function przeciagnij(el: Element, od: [number, number], doo: [number, number]) {
    fireEvent.pointerDown(el, { ...punkt(...od), button: 0 });
    fireEvent.pointerMove(el, { ...punkt(...doo), buttons: 1 });
    fireEvent.pointerUp(el, punkt(...doo));
  }

  it("przeciągnięty punkt zapisuje dzień i godziny w planie i od razu stoi na nowym miejscu", async () => {
    render(ekran());
    przeciagnij(wpis(/^Pałac Pena/), [6, 740], [5, 800]);
    expect(wpis(/^Pałac Pena, Sobota 13:00–16:00/)).toBeInTheDocument();
    await waitFor(() => expect(akcje.movePoint).toHaveBeenCalledWith("lis", "lis-p8", { day: 2, startMin: 780, endMin: 960 }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith("„Pałac Pena” · sob. 13:00–16:00 · w planie wyjazdu też", expect.anything()));
    await cofnij();
    expect(akcje.undoTrip).toHaveBeenCalledWith({ stan: "przed" });
  });

  it("dolna krawędź zmienia długość punktu", async () => {
    render(ekran());
    przeciagnij(screen.getByTestId("uchwyt-point:lis-p8"), [6, 900], [6, 960]);
    await waitFor(() => expect(akcje.movePoint).toHaveBeenCalledWith("lis", "lis-p8", { day: 3, startMin: 720, endMin: 960 }));
  });

  it("punkt nie wychodzi poza dni wyjazdu, a lot w ogóle się nie rusza", () => {
    render(ekran());
    przeciagnij(wpis(/^Pałac Pena/), [6, 740], [3, 740]);
    expect(toast).toHaveBeenLastCalledWith("Punkt planu musi zostać w dniach wyjazdu, 12–16 lutego.");
    przeciagnij(wpis(/^Lot WAW → LIS/), [4, 420], [5, 420]);
    expect(toast).toHaveBeenLastCalledWith("Godziny lotu zmienisz w rezerwacji.");
    expect(screen.queryByTestId("uchwyt-flight:lis-lot:1")).toBeNull();
    expect(akcje.movePoint).not.toHaveBeenCalled();
  });

  it("przeciągnięcie pominiętego zajęcia niczego nie zmienia", async () => {
    render(ekran());
    fireEvent.click(wpis(/^Wyjazd Lizbona/));
    fireEvent.click(screen.getByRole("button", { name: "Pokaż pominięte" }));
    przeciagnij(wpis(/^Siłownia — klatka.*Pominięty/), [4, 1030], [3, 1100]);
    expect(wpis(/^Siłownia — klatka, Piątek 17:00/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Nowy blok" })).toBeNull();
    expect(akcje.restoreSkipped).not.toHaveBeenCalled();
    expect(changeOccurrence).not.toHaveBeenCalled();
  });
});
