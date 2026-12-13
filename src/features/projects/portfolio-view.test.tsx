import { startTransition, use, useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => akcje);
vi.mock("./area-actions", () => ({}));

import type { ProjectsData } from "./model";
import { PortfolioView } from "./portfolio-view";
import { PROJEKTY, projectsData, projekt, zadanie, ZAJETE } from "./test-data";

const UNDO = { id: "u" };
const BEZ_PYTANIA = { closeOpen: false, removeCalendar: false };
beforeEach(() => {
  vi.resetAllMocks();
  let v = 0;
  akcje.changeProject.mockImplementation(async () => ({ ok: true, undo: UNDO, updatedAt: `2026-11-17T15:00:0${++v}+00:00` }));
  akcje.undoProject.mockResolvedValue({ ok: true });
  akcje.planAttention.mockResolvedValue({ ok: true, undo: UNDO });
  akcje.loadProjectBusy.mockResolvedValue({ ok: true, busy: ZAJETE });
});

type Wynik = { ok: boolean; message?: string; undo?: unknown; updatedAt?: string };
// Zapis, na który odpowiada test
function odroczony() {
  let koniec!: (w: Wynik) => void;
  const obietnica = new Promise<Wynik>((r) => (koniec = r));
  return { obietnica, koniec };
}
const pokaz = (o: Parameters<typeof projectsData>[0] = {}) => render(<PortfolioView data={projectsData(o)} />);
const karta = (nazwa: string | RegExp) => within(screen.getByRole("region", { name: nazwa }));
const przycisk = (nazwa: string | RegExp) => screen.getByRole("button", { name: nazwa });
const tablica = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("radio", { name: "Tablica" }));
const naTablicy = (kolumna: string, tytul: string) => karta(kolumna).queryByRole("article", { name: tytul });
function przeciagnij(tytul: string, kolumna: string) {
  const dataTransfer = { setData: vi.fn() };
  fireEvent.dragStart(screen.getByRole("article", { name: tytul }), { dataTransfer });
  fireEvent.dragOver(screen.getByRole("region", { name: kolumna }), { dataTransfer });
  fireEvent.drop(screen.getByRole("region", { name: kolumna }), { dataTransfer });
}
const teksty = () => toast.mock.calls.map((c) => c[0]);

describe("Tablica", () => {
  it("przeciągnięcie na „Wstrzymane” zapisuje stan, a „Cofnij” go oddaje", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.changeProject.mockReturnValueOnce(zapis.obietnica);
    pokaz();
    await tablica(user);

    przeciagnij("rhytm v3", "Wstrzymane");
    await user.click(przycisk("Wstrzymaj projekt"));
    // Karta jest na miejscu przed odpowiedzią serwera
    expect(naTablicy("Wstrzymane", "rhytm v3")).toBeInTheDocument();
    expect(naTablicy("W toku", "rhytm v3")).not.toBeInTheDocument();
    await waitFor(() => expect(akcje.changeProject).toHaveBeenCalledExactlyOnceWith("v3", { kind: "status", to: "hold", leave: BEZ_PYTANIA }, PROJEKTY[0].updatedAt));

    await act(async () => zapis.koniec({ ok: true, undo: UNDO, updatedAt: "2026-11-17T15:00:00+00:00" }));
    expect(teksty()).toEqual(["Wstrzymano „rhytm v3” · usunięto 2 bloki · został 1 blok"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("nieudany zapis oddaje kartę i pokazuje błąd", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.changeProject.mockReturnValueOnce(zapis.obietnica);
    pokaz();
    await tablica(user);

    przeciagnij("NetScope", "W toku");
    expect(naTablicy("W toku", "NetScope")).toBeInTheDocument();
    await act(async () => zapis.koniec({ ok: false, message: "Projekt zmienił się w innym oknie. Odśwież stronę." }));
    expect(naTablicy("Planowane", "NetScope")).toBeInTheDocument();
    expect(toast.error).toHaveBeenCalledWith("Projekt zmienił się w innym oknie. Odśwież stronę.");
    expect(toast).not.toHaveBeenCalled();
  });

  it("upuszczenie w trakcie zapisu czeka na niego i liczy na jego wersji", async () => {
    const user = userEvent.setup();
    const pierwszy = odroczony();
    akcje.changeProject.mockReturnValueOnce(pierwszy.obietnica);
    pokaz();
    await tablica(user);

    przeciagnij("NetScope", "W toku");
    przeciagnij("NetScope", "Wstrzymane");
    expect(naTablicy("Wstrzymane", "NetScope")).toBeInTheDocument();
    await waitFor(() => expect(akcje.changeProject).toHaveBeenCalledTimes(1));
    await act(async () => pierwszy.koniec({ ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" }));
    expect(akcje.changeProject).toHaveBeenLastCalledWith("ns", { kind: "status", to: "hold", leave: BEZ_PYTANIA }, "2026-11-17T16:00:00+00:00");
  });

  it("karta nie wraca na chwilę do starej kolumny, gdy przychodzą nowe dane", async () => {
    const user = userEvent.setup();
    const odpowiedz = odroczony();
    const po = projectsData({ projects: PROJEKTY.map((p) => (p.id === "ns" ? { ...p, status: "hold" as const } : p)) });
    // Jak w Next: router dostaje obietnicę nowych danych w chwili wywołania akcji
    let ustaw!: (d: Promise<ProjectsData>) => void;
    function Ekran() {
      const [d, setD] = useState<ProjectsData | Promise<ProjectsData>>(() => projectsData());
      ustaw = setD;
      return <PortfolioView data={d instanceof Promise ? use(d) : d} />;
    }
    akcje.changeProject.mockImplementationOnce(() => {
      startTransition(() => ustaw(odpowiedz.obietnica.then(() => po)));
      return odpowiedz.obietnica;
    });
    render(<Ekran />);
    await tablica(user);
    przeciagnij("NetScope", "Wstrzymane");
    let wStarej = 0;
    const obserwator = new MutationObserver(() => (wStarej += naTablicy("Planowane", "NetScope") ? 1 : 0));
    obserwator.observe(document.body, { childList: true, subtree: true });
    await act(async () => odpowiedz.koniec({ ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" }));
    obserwator.disconnect();
    expect(naTablicy("Wstrzymane", "NetScope")).toBeInTheDocument();
    expect(wStarej).toBe(0);
  });

  it("upuszczenie na tę samą kolumnę niczego nie zapisuje", async () => {
    const user = userEvent.setup();
    pokaz();
    await tablica(user);
    przeciagnij("NetScope", "Planowane");
    expect(akcje.changeProject).not.toHaveBeenCalled();
  });
});

describe("Menu projektu", () => {
  it("dwa szybkie kliknięcia to jeden zapis, a wznowienie mówi o stałym bloku", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.changeProject.mockReturnValue(zapis.obietnica);
    pokaz({ projects: [projekt({ id: "a", title: "Sieci", status: "hold", plan: { days: [2, 4], startMin: 1140 } })] });
    await user.click(screen.getByRole("tab", { name: /Wstrzymane/ }));
    await user.click(przycisk("Akcje: Sieci"));
    const wznow = screen.getByRole("menuitem", { name: "Wznów" });
    fireEvent.click(wznow);
    fireEvent.click(wznow);
    await waitFor(() => expect(akcje.changeProject).toHaveBeenCalledTimes(1));
    expect(screen.getByText("Nic nie jest wstrzymane.")).toBeInTheDocument();
    await act(async () => zapis.koniec({ ok: true, undo: UNDO }));
    expect(akcje.changeProject).toHaveBeenCalledTimes(1);
    expect(teksty()).toEqual(["Wznowiono „Sieci” · bloki: wt i czw, 19:00"]);
  });

  it("zakończenie podaje pominięte zadania, a usunięcie los bloków", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Akcje: rhytm v3"));
    await user.click(screen.getByRole("menuitem", { name: "Zakończ projekt" }));
    await user.click(przycisk("Zakończ projekt"));
    await waitFor(() => expect(teksty()).toEqual(["Zakończono „rhytm v3” · 14/24 · pominięto 10 · usunięto 2 bloki · został 1 blok"]));

    await user.click(przycisk("Akcje: Strona Fanaberia"));
    await user.click(screen.getByRole("menuitem", { name: "Usuń projekt" }));
    await user.click(przycisk("Usuń projekt"));
    await waitFor(() => expect(teksty()[1]).toBe("Usunięto „Strona Fanaberia” · zostały 2 bloki bez projektu"));
    expect(akcje.changeProject).toHaveBeenLastCalledWith("fb", { kind: "delete", leave: BEZ_PYTANIA }, expect.any(String));
  });

  it("wejście w „W toku” bez miejsca na stały blok mówi o tym w komunikacie", async () => {
    const user = userEvent.setup();
    akcje.changeProject.mockResolvedValue({ ok: true, undo: UNDO, notice: "termin-minal" });
    pokaz({ projects: [projekt({ id: "a", title: "Sieci", status: "plan", plan: { days: [2], startMin: 1140 } })] });
    await user.click(screen.getByRole("tab", { name: /Planowane/ }));
    await user.click(przycisk("Akcje: Sieci"));
    await user.click(screen.getByRole("menuitem", { name: "Zacznij teraz" }));
    await waitFor(() => expect(teksty()).toEqual(["Zaczynasz „Sieci” · do terminu nie ma już miejsca, bloków nie dodano"]));
  });
});

describe("Tabela", () => {
  const nazwy = () => within(screen.getByRole("tabpanel")).queryAllByRole("row").slice(1).map((w) => within(w).getByRole("link").textContent);

  it("szuka po nazwie obszaru i sortuje po terminie", async () => {
    const user = userEvent.setup();
    pokaz();
    expect(nazwy()[0]).toMatch(/^Projekt z baz danych/);
    await user.click(przycisk("Termin"));
    expect(nazwy().map((n) => n!.slice(0, 9))).toEqual(["Projekt z", "Strona Fa", "rhytm v3W", "Chainlock"]);

    await user.type(screen.getByRole("textbox", { name: "Szukaj projektu" }), "klie");
    expect(nazwy()).toHaveLength(1);
    expect(nazwy()[0]).toMatch(/^Strona Fanaberia/);
    await user.type(screen.getByRole("textbox", { name: "Szukaj projektu" }), "x");
    expect(screen.getByText("Brak projektów pasujących do „kliex”.")).toBeInTheDocument();
  });

  it("filtr obszaru działa na tabelę i oś, a obszar, który opustoszał, wraca do „Wszystkie”", async () => {
    const user = userEvent.setup();
    const { rerender } = pokaz();
    await user.click(screen.getByRole("radio", { name: /^Studia/ }));
    expect(nazwy()).toHaveLength(1);
    expect(karta(/Oś czasu/).getAllByRole("link")).toHaveLength(1);

    rerender(<PortfolioView data={projectsData({ projects: PROJEKTY.filter((p) => p.areaId !== "Studia") })} />);
    expect(screen.getByRole("radio", { name: /^Wszystkie/ })).toBeChecked();
    expect(nazwy()).toHaveLength(3);
  });
});

describe("Wymaga uwagi", () => {
  it("„Zaplanuj w Kalendarzu” tylko proponuje, zapisuje dopiero „Dodaj 2 bloki”, raz mimo dwóch kliknięć", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Zaplanuj w Kalendarzu"));
    const propozycje = within(await screen.findByRole("list", { name: "Proponowane wolne terminy" }));
    expect(propozycje.getAllByRole("listitem").map((x) => x.textContent)).toEqual(["Środa, 18.1120:00–22:00", "Czwartek, 19.1117:00–19:00"]);
    expect(akcje.planAttention).not.toHaveBeenCalled();

    const zapis = odroczony();
    akcje.planAttention.mockReturnValueOnce(zapis.obietnica);
    // Oba kliknięcia, zanim przycisk zdąży się wyłączyć
    const dodaj = przycisk("Dodaj 2 bloki");
    await act(async () => {
      dodaj.click();
      dodaj.click();
    });
    expect(akcje.planAttention).toHaveBeenCalledExactlyOnceWith("dr", [
      { date: "2026-11-18", startMin: 1200 },
      { date: "2026-11-19", startMin: 1020 },
    ]);
    await act(async () => zapis.koniec({ ok: true, undo: UNDO }));
    // Propozycja znika od razu, także zanim przyjdą dane z blokami
    expect(screen.queryByRole("list", { name: "Proponowane wolne terminy" })).not.toBeInTheDocument();
    expect(teksty()).toEqual(["Dodano 2 bloki „Projekt z baz danych — drony”: śr. 18.11 20:00, czw. 19.11 17:00"]);
  });

  it("propozycja zostaje po odświeżeniu danych, znika po zmianie projektu, a nieudany zapis jej nie zabiera", async () => {
    const user = userEvent.setup();
    const { rerender } = pokaz();
    const nowe = (updatedAt?: string) =>
      rerender(<PortfolioView data={projectsData({ projects: PROJEKTY.map((p) => ({ ...p, updatedAt: updatedAt ?? p.updatedAt })) })} />);
    await user.click(przycisk("Zaplanuj w Kalendarzu"));
    await screen.findByRole("button", { name: "Dodaj 2 bloki" });
    nowe();
    akcje.planAttention.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    await user.click(przycisk("Dodaj 2 bloki"));
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać.");
    await waitFor(() => expect(przycisk("Dodaj 2 bloki")).toBeEnabled());
    nowe("2026-11-17T16:00:00+00:00");
    expect(przycisk("Zaplanuj w Kalendarzu")).toBeInTheDocument();
  });

  it("„Anuluj” wraca do przycisku, a błąd odczytu Kalendarza nie pokazuje terminów", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Zaplanuj w Kalendarzu"));
    await user.click(await screen.findByRole("button", { name: "Anuluj" }));
    akcje.loadProjectBusy.mockResolvedValueOnce({ ok: false });
    await user.click(przycisk("Zaplanuj w Kalendarzu"));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(przycisk("Zaplanuj w Kalendarzu")).toBeInTheDocument();
    expect(akcje.planAttention).not.toHaveBeenCalled();
  });

  it("zadania z blokami, termin, który minął, i brak wolnych miejsc nie dają nic do dodania", async () => {
    const user = userEvent.setup();
    const blok = (date: string) => ({ blockId: date, rowId: date, date, startMin: 600, endMin: 720, own: true });
    const zagrozony = { start: "2026-10-01", resumedOn: null };
    pokaz({
      projects: [
        projekt({ id: "a", title: "Zaplanowany", ...zagrozony, due: "2026-11-20", tasks: [zadanie({ id: "1", block: blok("2026-11-18") }), zadanie({ id: "2", block: blok("2026-11-19") })] }),
        projekt({ id: "b", title: "Spóźniony", ...zagrozony, due: "2026-11-10", tasks: [zadanie()] }),
        projekt({ id: "c", title: "Zajęty", ...zagrozony, due: "2026-11-18", tasks: [zadanie()] }),
      ],
    });
    const uwaga = karta(/Wymaga uwagi/);
    expect(uwaga.getByText("2 bloki w Kalendarzu · 18.11 i 19.11")).toBeInTheDocument();
    expect(uwaga.getByText(/termin minął/)).toBeInTheDocument();

    akcje.loadProjectBusy.mockResolvedValueOnce({ ok: true, busy: [{ day: "2026-11-18", startMin: 0, endMin: 1440, title: "Wyjazd" }] });
    await user.click(przycisk("Zaplanuj w Kalendarzu"));
    expect(await uwaga.findByText(/nie ma już wolnych 2 h/)).toBeInTheDocument();
    expect(uwaga.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("Puste i niepełne dane", () => {
  it("puste konto pokazuje teksty i przycisk dodawania", async () => {
    const user = userEvent.setup();
    pokaz({ projects: [] });
    expect(karta(/^:: 02/).getByText("Nie masz projektów w toku.")).toBeInTheDocument();
    expect(karta(/^:: 02/).getByRole("button", { name: "Dodaj projekt" })).toBeInTheDocument();
    for (const tekst of ["Brak projektów na osi", "Wszystko idzie na czas", "Brak terminów w projektach w toku."]) expect(screen.getByText(tekst)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/NaN|undefined|null/);
    await tablica(user);
    expect(screen.getAllByText("Przeciągnij tutaj")).toHaveLength(4);
  });

  it("projekt bez dat, kamieni i zadań jest na osi z opisem „bez dat”", () => {
    pokaz({ projects: [projekt({ title: "Pomysł", status: "plan" })] });
    expect(karta(/Oś czasu/).getByText("bez dat · dodaj start i termin")).toBeInTheDocument();
    expect(karta(/Oś czasu/).getByText(/ · bez dat: Pomysł$/)).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/NaN|undefined|null/);
  });
});
