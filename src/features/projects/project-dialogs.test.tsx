import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, akcje, obszary } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  akcje: { addProject: vi.fn(), changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
  obszary: { saveArea: vi.fn(), deleteArea: vi.fn(), undoDeleteArea: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => akcje);
vi.mock("./area-actions", () => obszary);

import { AddProjectDialog } from "./add-project-dialog";
import { AreasDialog } from "./areas-dialog";
import { EditProjectDialog } from "./edit-project-dialog";
import type { Project, ProjectsData } from "./model";
import { PortfolioView } from "./portfolio-view";
import { PROJEKTY, projectsData, projekt, zadania, zadanie, ZAJETE } from "./test-data";

const UNDO = { id: "u" };
const V3 = PROJEKTY[0];
beforeEach(() => {
  vi.resetAllMocks();
  akcje.addProject.mockResolvedValue({ ok: true, id: "nowy", undo: UNDO });
  akcje.changeProject.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" });
  akcje.undoProject.mockResolvedValue({ ok: true });
  akcje.loadProjectBusy.mockResolvedValue({ ok: true, busy: ZAJETE });
  obszary.saveArea.mockResolvedValue({ ok: true, id: "wol" });
  obszary.deleteArea.mockResolvedValue({ ok: true, undo: UNDO });
  obszary.undoDeleteArea.mockResolvedValue({ ok: true });
});

const okno = (nazwa: string | RegExp) => within(screen.getByRole("dialog", { name: nazwa }));
const przycisk = (nazwa: string | RegExp) => screen.getByRole("button", { name: nazwa });
const pole = (nazwa: string) => screen.getByRole("textbox", { name: nazwa });
const alerty = () => screen.queryAllByRole("alert").map((e) => e.textContent);
const teksty = () => toast.mock.calls.map((c) => c[0]);
const blok = (dzien: string) => screen.getByRole("button", { name: dzien });
type Uzytkownik = ReturnType<typeof userEvent.setup>;
async function data(user: Uzytkownik, nazwa: string, dzien: RegExp) {
  await user.click(przycisk(new RegExp(`^${nazwa}: `)));
  await user.click(okno("Wybierz datę").getByRole("button", { name: dzien }));
}

describe("Dodaj projekt", () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const pokaz = (o: Partial<ProjectsData> = {}, areaId: string | null = null) => render(<AddProjectDialog data={projectsData(o)} areaId={areaId} onClose={onClose} onSaved={onSaved} />);
  const zapisz = (user: Uzytkownik) => user.click(przycisk("Dodaj projekt"));

  it("złe pola mówią, co poprawić, i nic nie zapisują", async () => {
    const user = userEvent.setup();
    pokaz();
    await zapisz(user);
    expect(alerty()).toEqual(["Podaj nazwę projektu."]);
    expect(pole("Nazwa projektu")).toHaveFocus();

    await user.type(pole("Nazwa projektu"), "Sieci");
    await data(user, "Termin projektu", /20 listopada/);
    await data(user, "Start projektu", /24 listopada/);
    await user.type(pole("Repozytorium"), "sieci lab");
    await data(user, "Kamień 1 — data", /19 listopada/);
    await user.click(screen.getByRole("switch"));
    await user.clear(pole("Godzina bloków"));
    await user.type(pole("Godzina bloków"), "23:45");
    await zapisz(user);
    expect(alerty()).toEqual([
      "Termin nie może być przed startem.",
      "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji.",
      "Każdy kamień z datą potrzebuje nazwy.",
      "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.",
    ]);

    await user.type(pole("Kamień 1 — nazwa"), "Topologia");
    await data(user, "Termin projektu", /30 listopada/);
    for (const d of ["wtorek", "piątek"]) await user.click(blok(d));
    expect(alerty()).toEqual([
      "Wpisz np. sieci-lab, Mejsooon/sieci-lab albo framer.com/strona — bez spacji.",
      "Kamienie muszą mieścić się między startem a terminem.",
      "Wybierz przynajmniej jeden dzień.",
      "Wpisz godzinę jako gg:mm. Blok musi skończyć się przed północą.",
    ]);
    expect(akcje.addProject).not.toHaveBeenCalled();
  });

  it("zapisuje projekt z kamieniami i stałym blokiem, a „Cofnij” go usuwa", async () => {
    const user = userEvent.setup();
    pokaz({}, "Studia");
    await user.type(pole("Nazwa projektu"), " Sieci ");
    await user.click(screen.getByRole("radio", { name: "W toku" }));
    await data(user, "Termin projektu", /30 listopada/);
    await user.type(pole("Kamień 1 — nazwa"), "Topologia");
    await data(user, "Kamień 1 — data", /20 listopada/);
    await user.click(przycisk("Dodaj kamień"));
    expect(pole("Kamień 2 — nazwa")).toHaveFocus();
    await user.type(pole("Kamień 2 — nazwa"), "Raport");
    await data(user, "Kamień 2 — data", /30 listopada/);
    // Pusty wiersz nie przeszkadza
    await user.click(przycisk("Dodaj kamień"));
    await user.click(screen.getByRole("switch"));
    expect(await screen.findByText("Co tydzień od 17.11 do 30.11 · termin wolny")).toBeInTheDocument();
    await zapisz(user);

    expect(akcje.addProject).toHaveBeenCalledExactlyOnceWith({
      title: "Sieci",
      areaId: "Studia",
      status: "wip",
      start: "2026-11-17",
      due: "2026-11-30",
      repo: "",
      description: "",
      planHours: 3,
      series: { days: [2, 5], startMin: 1200 },
      milestones: [
        { id: null, name: "Topologia", from: "2026-11-17", to: "2026-11-20" },
        { id: null, name: "Raport", from: "2026-11-21", to: "2026-11-30" },
      ],
    });
    expect(teksty()).toEqual(["Dodano „Sieci” · 2 kamienie · bloki: wt i pt, 20:00"]);
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ areaId: "Studia", status: "wip" }));
    expect(onClose).toHaveBeenCalled();
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("projekt bez dat i kamieni też się zapisuje, a brak miejsca na bloki widać w komunikacie", async () => {
    const user = userEvent.setup();
    akcje.addProject.mockResolvedValue({ ok: true, id: "nowy", undo: UNDO, notice: "termin-minal" });
    pokaz();
    await user.type(pole("Nazwa projektu"), "Pomysł");
    await user.click(przycisk("Wyczyść start"));
    await user.click(screen.getByRole("switch"));
    await user.type(pole("Nazwa projektu"), "{Enter}");
    expect(akcje.addProject).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ start: null, due: null, milestones: [], status: "plan" }));
    expect(teksty()).toEqual(["Dodano „Pomysł” · do terminu nie ma już miejsca, bloków nie dodano"]);
    expect(document.body).not.toHaveTextContent(/NaN|undefined|null/);
  });

  it("nietknięta podpowiedź idzie za planem, po wybraniu dnia zmienia się tylko długość", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("switch"));
    expect(await screen.findByText("Wt i pt, 20:00–21:30 · 2 × 1 h 30 min = 3 h")).toBeInTheDocument();
    await user.click(przycisk("Więcej godzin w tygodniu"));
    await user.click(przycisk("Więcej godzin w tygodniu"));
    expect(screen.getByText(/^Śr, czw i pt, 20:00–21:45/)).toBeInTheDocument();

    await user.click(blok("czwartek"));
    await user.click(przycisk("Mniej godzin w tygodniu"));
    expect(screen.getByText("Śr i pt, 20:00–22:00 · 2 × 2 h = 4 h")).toBeInTheDocument();
    await user.click(przycisk("Więcej godzin w tygodniu"));
    await user.click(przycisk("Więcej godzin w tygodniu"));
    expect(screen.getByText("Śr i pt, 20:00–23:00 · 2 × 3 h = 6 h")).toBeInTheDocument();
  });

  it("spóźniona odpowiedź Kalendarza nie zmienia wybranych dni, a błąd nie twierdzi, że termin jest wolny", async () => {
    const user = userEvent.setup();
    let odpowiedz!: (w: unknown) => void;
    akcje.loadProjectBusy.mockReturnValueOnce(new Promise((r) => (odpowiedz = r)));
    const { unmount } = pokaz();
    await user.click(screen.getByRole("switch"));
    await user.click(blok("środa"));
    const przed = screen.getByText(/, 19:00–20:00 · 3 × 1 h/).textContent;
    await act(async () => odpowiedz({ ok: true, busy: ZAJETE }));
    expect(screen.getByText(przed!)).toBeInTheDocument();
    expect(screen.getByText(/19:00 zajmuje „Bazy danych — projekt”/)).toBeInTheDocument();
    unmount();

    akcje.loadProjectBusy.mockResolvedValueOnce({ ok: false });
    pokaz();
    await user.click(screen.getByRole("switch"));
    expect(screen.getByText("Co tydzień od startu projektu")).toBeInTheDocument();
    expect(screen.queryByText(/zajmuje|termin wolny/)).not.toBeInTheDocument();
  });

  it("obszar bierze z filtra, inaczej z ostatnio dodanego projektu", () => {
    const { unmount } = pokaz({ lastAreaId: "Klient" }, "Studia");
    expect(screen.getByRole("radio", { name: "Studia" })).toBeChecked();
    unmount();
    const drugi = pokaz({ lastAreaId: "Klient" });
    expect(screen.getByRole("radio", { name: "Klient" })).toBeChecked();
    drugi.unmount();
    pokaz({ lastAreaId: null });
    expect(screen.getByRole("radio", { name: "Własne" })).toBeChecked();
  });

  it("„+ Nowy” dodaje obszar i go wybiera; Enter i Escape w jego polu nie ruszają projektu", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.type(pole("Nazwa projektu"), "Sieci");
    await user.click(przycisk("+ Nowy"));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: "Nowy obszar" })).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await user.click(przycisk("+ Nowy"));
    await user.type(pole("Nowy obszar"), "wszystkie{Enter}");
    expect(alerty()).toEqual(["Taki obszar już jest."]);
    await user.clear(pole("Nowy obszar"));
    await user.type(pole("Nowy obszar"), "Wolontariat{Enter}");
    expect(await screen.findByRole("radio", { name: "Wolontariat" })).toBeChecked();
    expect(obszary.saveArea).toHaveBeenCalledExactlyOnceWith({ id: null, name: "Wolontariat" });
    expect(akcje.addProject).not.toHaveBeenCalled();

    await zapisz(user);
    expect(akcje.addProject).toHaveBeenCalledWith(expect.objectContaining({ areaId: "wol" }));
  });

  it("niezapisany nowy obszar i kamień bez daty wstrzymują zapis, fokus idzie do nich", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.type(pole("Nazwa projektu"), "Sieci");
    await user.type(pole("Kamień 1 — nazwa"), "Topologia");
    await user.click(przycisk("+ Nowy"));
    await user.type(pole("Nowy obszar"), "Wolontariat");
    await zapisz(user);
    expect(pole("Nowy obszar")).toHaveFocus();
    await user.keyboard("{Escape}");
    await zapisz(user);
    expect(przycisk(/^Kamień 1 — data: /)).toHaveFocus();
    expect(akcje.addProject).not.toHaveBeenCalled();
  });

  it("dwa szybkie kliknięcia to jeden projekt, a błąd serwera zostawia okno", async () => {
    const user = userEvent.setup();
    akcje.addProject.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    pokaz();
    await user.type(pole("Nazwa projektu"), "Sieci");
    const dodaj = przycisk("Dodaj projekt");
    await act(async () => {
      dodaj.click();
      dodaj.click();
    });
    expect(akcje.addProject).toHaveBeenCalledTimes(1);
    expect(alerty()).toEqual(["Nie udało się zapisać."]);
    expect(pole("Nazwa projektu")).toHaveValue("Sieci");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("Edytuj projekt", () => {
  const onSaved = vi.fn();
  const onClose = vi.fn();
  const pokaz = (p: Project = V3) => render(<EditProjectDialog project={p} data={projectsData({ projects: [p] })} onClose={onClose} onSaved={onSaved} />);
  const zapisz = (user: Uzytkownik) => user.click(przycisk("Zapisz projekt"));
  const wartosci = () => akcje.changeProject.mock.lastCall![1].values;

  it("termin wcześniejszy niż kamień i stare repo nie blokują zmiany samego opisu", async () => {
    const user = userEvent.setup();
    const p = projekt({
      id: "a",
      title: "Stary",
      start: "2026-10-01",
      due: "2026-11-10",
      repo: "moje stare repo",
      milestones: [{ id: "m", name: "Całość", from: "2026-10-01", to: "2026-11-30" }],
    });
    pokaz(p);
    await user.type(pole("Opis projektu"), "Nowy opis");
    await zapisz(user);
    expect(akcje.changeProject).toHaveBeenCalledExactlyOnceWith(
      "a",
      {
        kind: "edit",
        values: {
          title: "Stary", areaId: "Własne", status: "wip", start: "2026-10-01", due: "2026-11-10", repo: "moje stare repo", description: "Nowy opis", planHours: 3, series: null,
          milestones: [{ id: "m", name: "Całość", from: "2026-10-01", to: "2026-11-30" }],
        },
      },
      p.updatedAt,
      0,
    );
    expect(onSaved).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });

  it("po zapisie podaje kondycję i prognozę, a „Cofnij” oddaje projekt", async () => {
    const user = userEvent.setup();
    pokaz();
    await data(user, "Termin projektu", /\b2 grudnia/);
    await zapisz(user);
    expect(wartosci().due).toBe("2026-12-02");
    expect(teksty()).toEqual(["Zapisano projekt · Na czas · prognoza 28.11 · termin 02.12"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(akcje.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("walidacja kamieni podaje numer, a kamienia z zadaniami nie da się usunąć", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Usuń kamień 1"));
    expect(alerty()).toEqual(["Kamień „Makiety Data Design” ma 8 zadań. Przenieś je do innego kamienia, zanim go usuniesz."]);

    await user.clear(pole("Nazwa projektu"));
    await user.click(przycisk("Dodaj kamień"));
    expect(pole("Nazwa kamienia 4")).toHaveFocus();
    await zapisz(user);
    expect(alerty()).toEqual(["Wpisz nazwę projektu.", "Kamień 4: wpisz nazwę."]);
    await user.type(pole("Nazwa kamienia 4"), "Po wydaniu");
    await data(user, "Koniec kamienia 4", /15 grudnia/);
    expect(alerty()).toEqual(["Wpisz nazwę projektu.", "Kamień 4: „do” jest przed „od”."]);
    expect(akcje.changeProject).not.toHaveBeenCalled();
    await user.click(przycisk("Usuń kamień 4"));
    expect(alerty()).toEqual(["Wpisz nazwę projektu."]);
  });

  it("zakończenie pyta o otwarte zadania i bloki; „Anuluj” wraca do wpisanych danych, wybór trafia do zapisu", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.type(pole("Opis projektu"), " Koniec.");
    await user.click(screen.getByRole("radio", { name: "Zrobiony" }));
    await zapisz(user);
    const pytanie = okno("Zakończyć „rhytm v3”?");
    expect(pytanie.getByText("Zostało 10 otwartych zadań z 24.")).toBeInTheDocument();
    expect(pytanie.getByText("Znikną 2 przyszłe bloki z projektu. Minione i trwające zostają.")).toBeInTheDocument();
    expect(akcje.changeProject).not.toHaveBeenCalled();

    await user.click(pytanie.getByRole("button", { name: "Anuluj" }));
    // Zrobiony projekt nie ma stałego bloku
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
    expect(pole("Opis projektu")).toHaveValue(`${V3.description} Koniec.`);
    expect(onClose).not.toHaveBeenCalled();

    await zapisz(user);
    const znowu = okno("Zakończyć „rhytm v3”?");
    await user.click(znowu.getByRole("radio", { name: /Oznacz wszystkie jako zrobione/ }));
    await user.click(znowu.getByRole("radio", { name: /^Usuń/ }));
    await user.click(znowu.getByRole("button", { name: "Zakończ projekt" }));
    expect(akcje.changeProject).toHaveBeenCalledExactlyOnceWith(
      "v3",
      { kind: "edit", values: expect.objectContaining({ status: "done", description: `${V3.description} Koniec.` }), leave: { closeOpen: true, removeCalendar: true } },
      V3.updatedAt,
      0,
    );
    expect(teksty()).toEqual(["Zakończono „rhytm v3” · 24/24 · usunięto 3 bloki"]);
  });

  it("pokazuje stały blok z Kalendarza, a zadania, które przepadną, wymagają zgody", async () => {
    const user = userEvent.setup();
    const p = projekt({
      id: "a",
      title: "Sieci",
      due: "2026-12-20",
      planHours: 4,
      plan: { days: [1, 3], startMin: 1140 },
      series: { blockId: "s", days: [2, 4], startMin: 1080, durationMin: 120, until: "2026-12-20", ended: false, firstDay: "2026-11-03" },
    });
    akcje.changeProject.mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 2 });
    pokaz(p);
    expect(screen.getByRole("switch")).toBeChecked();
    expect(akcje.loadProjectBusy).toHaveBeenCalledExactlyOnceWith("a");
    expect(await screen.findByText(/^Wt i czw, 18:00–20:00/)).toBeInTheDocument();
    // Zapisane dni zostają, zmienia się tylko długość
    await user.click(przycisk("Mniej godzin w tygodniu"));
    expect(screen.getByText(/^Wt i czw, 18:00–19:30/)).toBeInTheDocument();
    await user.click(blok("czwartek"));
    await zapisz(user);

    const zgoda = within(await screen.findByRole("alertdialog"));
    expect(zgoda.getByText(/2 zadania wpisane do tych bloków znikną/)).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
    await user.click(zgoda.getByRole("button", { name: "Wróć" }));
    expect(blok("czwartek")).toHaveAttribute("aria-pressed", "false");
    expect(onClose).not.toHaveBeenCalled();

    akcje.changeProject.mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 2 });
    await zapisz(user);
    await user.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Zmień mimo to" }));
    expect(akcje.changeProject).toHaveBeenCalledTimes(3);
    expect(akcje.changeProject).toHaveBeenLastCalledWith("a", { kind: "edit", values: expect.objectContaining({ series: { days: [2], startMin: 1080 }, planHours: 3 }) }, p.updatedAt, 2);
    expect(onClose).toHaveBeenCalled();
  });

  it("seria usunięta w Kalendarzu to wyłączony przełącznik, a wstrzymany projekt pokazuje zapamiętany plan", async () => {
    const user = userEvent.setup();
    const plan = { days: [1, 3], startMin: 1140 };
    const { unmount } = pokaz(projekt({ id: "a", plan }));
    expect(screen.getByRole("switch")).not.toBeChecked();
    await zapisz(user);
    expect(wartosci().series).toBeNull();
    unmount();

    pokaz(projekt({ id: "b", status: "hold", plan }));
    expect(screen.getByRole("switch")).toBeChecked();
    expect(screen.getByText(/^Pn i śr, 19:00/)).toBeInTheDocument();
    await zapisz(user);
    expect(wartosci().series).toEqual(plan);
  });

  it("blok skrócony w Kalendarzu ma w opisie swoją długość, a po zmianie dni długość z planu", async () => {
    const user = userEvent.setup();
    const s = { days: [2, 4], startMin: 1080 };
    akcje.loadProjectBusy.mockResolvedValue({ ok: true, busy: [{ day: "2026-11-17", startMin: 1140, endMin: 1200, title: "Bieg" }] });
    const p = projekt({ id: "a", due: "2026-12-20", planHours: 4, plan: s, series: { ...s, blockId: "s", durationMin: 60, until: "2026-12-20", ended: false, firstDay: "2026-11-03" } });
    const { unmount } = pokaz(p);
    expect(await screen.findByText(/termin wolny/)).toBeInTheDocument();
    expect(screen.getByText("Wt i czw, 18:00–19:00 · 2 × 1 h = 2 h z 4 h planu")).toBeInTheDocument();
    expect(screen.queryByText(/zajmuje/)).not.toBeInTheDocument();
    await user.click(blok("czwartek"));
    expect(screen.getByText("Wt, 18:00–22:00 · 1 × 4 h = 4 h")).toBeInTheDocument();
    expect(screen.getByText(/zajmuje „Bieg”/)).toBeInTheDocument();
    await user.click(blok("czwartek"));
    expect(screen.getByText(/^Wt i czw, 18:00–19:00/)).toBeInTheDocument();
    unmount();

    pokaz(projekt({ id: "b", planHours: 4, plan: { days: [2], startMin: 1380 }, series: { days: [2], startMin: 1380, blockId: "s", durationMin: 30, until: null, ended: false, firstDay: "2026-11-03" } }));
    expect(screen.getByText(/^Wt, 23:00–23:30/)).toBeInTheDocument();
  });

  it("zakończenie nie wysyła stałego bloku, nawet z niedokończoną godziną", async () => {
    const user = userEvent.setup();
    pokaz(projekt({ id: "a", plan: { days: [2], startMin: 1140 }, series: { days: [2], startMin: 1140, blockId: "s", durationMin: 180, until: null, ended: false, firstDay: "2026-11-03" } }));
    await user.clear(pole("Godzina bloków"));
    await user.click(screen.getByRole("radio", { name: "Zrobiony" }));
    await zapisz(user);
    expect(wartosci()).toMatchObject({ status: "done", series: null });
  });

  it("kolejne pytanie o zadania, gdy w międzyczasie przybyło następne", async () => {
    const user = userEvent.setup();
    akcje.changeProject.mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 1 }).mockResolvedValueOnce({ ok: false, message: "x", confirmLost: 3 });
    pokaz(projekt({ id: "a" }));
    await zapisz(user);
    await user.click(await screen.findByRole("button", { name: "Zmień mimo to" }));
    expect(await screen.findByText(/3 zadania wpisane/)).toBeInTheDocument();
    await user.click(przycisk("Zmień mimo to"));
    expect(akcje.changeProject.mock.calls.map((c) => c[3])).toEqual([0, 1, 3]);
  });

  it("zła data dostaje fokus, a miniony termin po „Wyczyść” można wybrać z powrotem", async () => {
    const user = userEvent.setup();
    pokaz(projekt({ id: "a", start: "2026-11-01", due: "2026-11-10", milestones: [{ id: "m", name: "Całość", from: "2026-11-01", to: "2026-11-20" }] }));
    await user.click(przycisk("Wyczyść termin"));
    await user.click(przycisk(/^Termin projektu: /));
    for (const d of [/\b9 listopada/, /\b11 listopada/, /16 listopada/]) expect(okno("Wybierz datę").getByRole("button", { name: d })).toBeDisabled();
    await user.click(okno("Wybierz datę").getByRole("button", { name: /\b10 listopada/ }));
    await data(user, "Koniec kamienia 1", /15 listopada/);
    await data(user, "Początek kamienia 1", /16 listopada/);
    await zapisz(user);
    expect(przycisk(/^Koniec kamienia 1: /)).toHaveFocus();

    await data(user, "Start projektu", /12 listopada/);
    await zapisz(user);
    expect(alerty()).toContain("Termin nie może być przed startem.");
    expect(przycisk(/^Termin projektu: /)).toHaveFocus();
    expect(akcje.changeProject).not.toHaveBeenCalled();
  });

  it("niezapisany nowy obszar wstrzymuje zapis projektu", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("+ Nowy"));
    await user.type(pole("Nowy obszar"), "Wolontariat");
    await zapisz(user);
    expect(akcje.changeProject).not.toHaveBeenCalled();
    expect(pole("Nowy obszar")).toHaveFocus();
    await user.clear(pole("Nowy obszar"));
    await zapisz(user);
    expect(akcje.changeProject).toHaveBeenCalledTimes(1);
  });

  it("godzina serii zmieniona w Kalendarzu na późną nie blokuje zapisu innych pól", async () => {
    const user = userEvent.setup();
    const s = { days: [2], startMin: 1380 };
    pokaz(projekt({ id: "a", plan: s, series: { ...s, blockId: "s", durationMin: 30, until: null, ended: false, firstDay: "2026-11-03" } }));
    await user.type(pole("Opis projektu"), "x");
    await zapisz(user);
    expect(wartosci().series).toEqual(s);
  });
});

describe("Obszary", () => {
  const pokaz = (o: Partial<ProjectsData> = {}) => render(<AreasDialog data={projectsData(o)} onClose={vi.fn()} />);

  it("pusty obszar znika bez pytania, a „Cofnij” go oddaje", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Usuń obszar: Praca"));
    expect(obszary.deleteArea).toHaveBeenCalledExactlyOnceWith("Praca", null);
    expect(teksty()).toEqual(["Usunięto obszar „Praca”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(obszary.undoDeleteArea).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("obszar z projektami pyta, dokąd je przenieść", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(przycisk("Usuń obszar: Klient"));
    const pytanie = okno("Usunąć „Klient”?");
    expect(pytanie.getByText("Ma 1 projekt. Wybierz, dokąd go przenieść.")).toBeInTheDocument();
    expect(pytanie.getByRole("radio", { name: "Własne" })).toBeChecked();
    await user.click(pytanie.getByRole("button", { name: "Wróć" }));
    expect(obszary.deleteArea).not.toHaveBeenCalled();

    await user.click(przycisk("Usuń obszar: Własne"));
    expect(screen.getByRole("radio", { name: "Studia" })).toBeChecked();
    await user.click(screen.getByRole("radio", { name: "Praca" }));
    await user.click(przycisk("Przenieś i usuń"));
    expect(obszary.deleteArea).toHaveBeenCalledExactlyOnceWith("Własne", "Praca");
    expect(teksty()).toEqual(["Usunięto obszar „Własne” · 6 projektów w „Praca”"]);
    expect(screen.getByRole("dialog", { name: "Obszary" })).toBeInTheDocument();
  });

  it("zmiana nazwy ma „Cofnij”, zajęta nazwa nie przechodzi, a ostatniego obszaru nie da się usunąć", async () => {
    const user = userEvent.setup();
    const { unmount } = pokaz();
    obszary.saveArea.mockResolvedValue({ ok: true, id: "Klient", before: { id: "Klient", name: "Klient" } });
    await user.click(przycisk("Edytuj obszar: Klient"));
    await user.clear(pole("Nazwa obszaru"));
    await user.type(pole("Nazwa obszaru"), "PRACA{Enter}");
    expect(alerty()).toEqual(["Taki obszar już jest."]);
    await user.clear(pole("Nazwa obszaru"));
    await user.type(pole("Nazwa obszaru"), "Zlecenia{Enter}");
    expect(teksty()).toEqual(["Zapisano obszar „Zlecenia”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(obszary.saveArea).toHaveBeenLastCalledWith({ id: "Klient", name: "Klient" });
    unmount();

    pokaz({ areas: [{ id: "Własne", name: "Własne" }] });
    expect(screen.queryByRole("button", { name: /^Usuń obszar/ })).not.toBeInTheDocument();
  });
});

describe("Pytanie przy wyjściu w portfelu", () => {
  const pokaz = (projects = PROJEKTY) => render(<PortfolioView data={projectsData({ projects })} />);
  const tablica = (user: Uzytkownik) => user.click(screen.getByRole("radio", { name: "Tablica" }));
  const naTablicy = (kolumna: string, tytul: string) => within(screen.getByRole("region", { name: kolumna })).queryByRole("article", { name: tytul });
  function przeciagnij(tytul: string, kolumna: string) {
    const dataTransfer = { setData: vi.fn() };
    fireEvent.dragStart(screen.getByRole("article", { name: tytul }), { dataTransfer });
    fireEvent.dragOver(screen.getByRole("region", { name: kolumna }), { dataTransfer });
    fireEvent.drop(screen.getByRole("region", { name: kolumna }), { dataTransfer });
  }
  async function zMenu(user: Uzytkownik, tytul: string, pozycja: string) {
    await user.click(przycisk(`Akcje: ${tytul}`));
    await user.click(screen.getByRole("menuitem", { name: pozycja }));
  }

  it("„Anuluj” po przeciągnięciu zostawia kartę na miejscu i nic nie zapisuje", async () => {
    const user = userEvent.setup();
    pokaz();
    await tablica(user);
    przeciagnij("rhytm v3", "Wstrzymane");
    const pytanie = okno("Wstrzymać „rhytm v3”?");
    expect(pytanie.queryByText("Otwarte zadania")).not.toBeInTheDocument();
    await user.click(pytanie.getByRole("button", { name: "Anuluj" }));
    expect(naTablicy("W toku", "rhytm v3")).toBeInTheDocument();
    expect(akcje.changeProject).not.toHaveBeenCalled();
  });

  it("zakończenie z „Oznacz wszystkie” wysyła wybór i od razu pokazuje pełny postęp", async () => {
    const user = userEvent.setup();
    let koniec!: (w: unknown) => void;
    akcje.changeProject.mockReturnValueOnce(new Promise((r) => (koniec = r)));
    pokaz([projekt({ id: "a", title: "Sieci", tasks: [zadanie({ id: "1", doneOn: "2026-11-10" }), ...zadania(2)] })]);
    await tablica(user);
    przeciagnij("Sieci", "Zrobione");
    await user.click(screen.getByRole("radio", { name: /Oznacz wszystkie jako zrobione/ }));
    await user.click(przycisk("Zakończ projekt"));
    expect(within(naTablicy("Zrobione", "Sieci")!).getByText("3/3")).toBeInTheDocument();
    await waitFor(() => expect(akcje.changeProject).toHaveBeenCalledExactlyOnceWith("a", { kind: "status", to: "done", leave: { closeOpen: true, removeCalendar: false } }, expect.any(String)));
    await act(async () => koniec({ ok: true, undo: UNDO }));
    expect(teksty()).toEqual(["Zakończono „Sieci” · 3/3"]);
  });

  it("projekt bez otwartych zadań i bloków z Kalendarza kończy się od razu", async () => {
    const user = userEvent.setup();
    pokaz([projekt({ id: "a", title: "Sieci", tasks: [zadanie({ doneOn: "2026-11-10" })] })]);
    await zMenu(user, "Sieci", "Zakończ projekt");
    await waitFor(() => expect(teksty()).toEqual(["Zakończono „Sieci” · 1/1"]));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("usunięcie pyta tylko o bloki z Kalendarza", async () => {
    const user = userEvent.setup();
    pokaz();
    await zMenu(user, "Strona Fanaberia", "Usuń projekt");
    const pytanie = okno("Usunąć „Strona Fanaberia”?");
    expect(pytanie.getByText("2 bloki dodane w Kalendarzu")).toBeInTheDocument();
    expect(pytanie.getByText("Zostaną w Kalendarzu jako „Bez projektu”.")).toBeInTheDocument();
    await user.click(pytanie.getByRole("radio", { name: /^Usuń/ }));
    await user.click(pytanie.getByRole("button", { name: "Usuń projekt" }));
    await waitFor(() => expect(teksty()).toEqual(["Usunięto „Strona Fanaberia” · usunięto 2 bloki"]));
    expect(akcje.changeProject).toHaveBeenCalledWith("fb", { kind: "delete", leave: { closeOpen: false, removeCalendar: true } }, expect.any(String));
  });

  it("dodany projekt widać: ekran przechodzi na jego zakładkę i zdejmuje filtr innego obszaru", async () => {
    const user = userEvent.setup();
    pokaz();
    await user.click(screen.getByRole("radio", { name: /^Studia/ }));
    await user.type(pole("Szukaj projektu"), "baz");
    await user.click(przycisk("Dodaj projekt"));
    const nowy = okno("Dodaj projekt");
    expect(nowy.getByRole("radio", { name: "Studia" })).toBeChecked();
    await user.type(nowy.getByRole("textbox", { name: "Nazwa projektu" }), "Sieci");
    await user.click(nowy.getByRole("radio", { name: "Klient" }));
    await user.click(nowy.getByRole("button", { name: "Dodaj projekt" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("tab", { name: /Planowane/ })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("radio", { name: /^Wszystkie/ })).toBeChecked();
    expect(pole("Szukaj projektu")).toHaveValue("");
  });
});
