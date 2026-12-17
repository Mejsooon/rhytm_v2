import { StrictMode, useState } from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { router, toast, projekty, akcje, tablica } = vi.hoisted(() => ({
  tablica: { onStatus: null as ((t: Task, to: "done") => void) | null },
  router: { refresh: vi.fn(), replace: vi.fn(), push: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn() }),
  projekty: { changeProject: vi.fn(), undoProject: vi.fn(), planAttention: vi.fn(), loadProjectBusy: vi.fn() },
  akcje: { addTask: vi.fn(), saveTask: vi.fn(), setTaskStatus: vi.fn(), deleteTask: vi.fn() },
}));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("sonner", () => ({ toast }));
vi.mock("./project-actions", () => projekty);
vi.mock("./task-actions", () => akcje);
vi.mock("./area-actions", () => ({}));
// Prawdziwa tablica; test może zawołać jej akcję drugi raz ze starym zadaniem
vi.mock("./tasks-board", async (oryginal) => {
  const o = await oryginal<typeof import("./tasks-board")>();
  return {
    ...o,
    TasksBoard: (p: Parameters<typeof o.TasksBoard>[0]) => {
      tablica.onStatus = p.onStatus;
      return <o.TasksBoard {...p} />;
    },
  };
});

import type { Project, Task } from "./model";
import { ProjectView } from "./project-view";
import { PROJEKTY, projectsData, projekt, zadania, zadanie } from "./test-data";

const UNDO = { id: "u" };
const V3 = PROJEKTY[0];
beforeEach(() => {
  vi.resetAllMocks();
  let v = 0;
  for (const a of Object.values(akcje)) a.mockImplementation(async () => ({ ok: true, undo: UNDO, updatedAt: `2026-11-17T15:00:0${++v}+00:00` }));
  projekty.changeProject.mockResolvedValue({ ok: true, undo: UNDO, updatedAt: "2026-11-17T15:00:00+00:00" });
  projekty.undoProject.mockResolvedValue({ ok: true });
});

type Wynik = { ok: boolean; message?: string; undo?: unknown; updatedAt?: string };
// Zapis, na który odpowiada test
function odroczony() {
  let koniec!: (w: Wynik) => void;
  const obietnica = new Promise<Wynik>((r) => (koniec = r));
  return { obietnica, koniec };
}
const OK = { ok: true, undo: UNDO, updatedAt: "2026-11-17T16:00:00+00:00" };

const ekran = (p: Project, taskId: string | null = null) => <ProjectView data={projectsData({ projects: [p] })} taskId={taskId} />;
const przycisk = (nazwa: string | RegExp) => screen.getByRole("button", { name: nazwa });
const ptaszek = (tytul: string) => screen.getByRole("checkbox", { name: `Zrobione: ${tytul}` });
const kolumna = (nazwa: string) => within(screen.getByRole("region", { name: nazwa }));
const wKolumnie = (nazwa: string, tytul: string) => kolumna(nazwa).queryByRole("article", { name: tytul });
const odczyt = (nazwa: string) => screen.getByRole("group", { name: nazwa });
const okno = () => within(screen.getByRole("dialog"));
const teksty = () => toast.mock.calls.map((c) => c[0]);
function przeciagnij(tytul: string, nazwa: string) {
  const dataTransfer = { setData: vi.fn() };
  fireEvent.dragStart(screen.getByRole("article", { name: tytul }), { dataTransfer });
  fireEvent.dragOver(screen.getByRole("region", { name: nazwa }), { dataTransfer });
  fireEvent.drop(screen.getByRole("region", { name: nazwa }), { dataTransfer });
}

describe("Zmiana statusu", () => {
  it("dwa szybkie kliknięcia „ptaszka” zapisują się po kolei i zostaje drugie", async () => {
    const user = userEvent.setup();
    const pierwszy = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(pierwszy.obietnica);
    render(ekran(V3));

    await user.click(ptaszek("Wykresy"));
    await user.click(ptaszek("Wykresy"));
    expect(wKolumnie("Do zrobienia", "Wykresy")).toBeInTheDocument();
    expect(akcje.setTaskStatus.mock.calls).toEqual([["t15", "done"]]);
    await act(async () => pierwszy.koniec(OK));
    expect(akcje.setTaskStatus.mock.calls).toEqual([["t15", "done"], ["t15", "todo"]]);
  });

  it("postęp, kamień i prognoza zmieniają się przed odpowiedzią serwera, a toast podaje prognozę", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(zapis.obietnica);
    render(ekran(V3));
    expect(odczyt("Kondycja")).toHaveTextContent("prognoza 28.11");

    await user.click(ptaszek("Projekty"));
    expect(odczyt("Postęp")).toHaveTextContent("Makiety 7/8");
    expect(odczyt("Kondycja")).toHaveTextContent("prognoza 26.11");
    expect(toast).not.toHaveBeenCalled();
    await act(async () => zapis.koniec(OK));
    expect(teksty()).toEqual(["„Projekty” → Zrobione · 15/24 · prognoza 26.11"]);
  });

  it("ostatnie zadanie kamienia ogłasza kamień", async () => {
    const user = userEvent.setup();
    render(ekran({ ...V3, tasks: V3.tasks.filter((t) => t.title !== "Projekty") }));
    await user.click(ptaszek("Ustawienia i kosz"));
    await waitFor(() => expect(teksty()).toEqual(["Kamień „Makiety Data Design” zrobiony · 7/7 · prognoza 25.11"]));
  });

  it("karta upuszczona w trakcie zapisu innej nie ginie, a nieudany zapis oddaje tylko swoją", async () => {
    const pierwszy = odroczony();
    const drugi = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(pierwszy.obietnica).mockReturnValueOnce(drugi.obietnica);
    const { rerender } = render(ekran(V3));
    przeciagnij("Wykresy", "W toku");
    przeciagnij("Testy e2e", "Zrobione");
    expect(wKolumnie("W toku", "Wykresy")).toBeInTheDocument();
    expect(wKolumnie("Zrobione", "Testy e2e")).toBeInTheDocument();
    await waitFor(() => expect(akcje.setTaskStatus.mock.calls).toEqual([["t15", "doing"], ["t23", "done"]]));

    await act(async () => drugi.koniec({ ok: false, message: "Nie znaleziono zadania." }));
    expect(toast.error).toHaveBeenCalledWith("Nie znaleziono zadania.");
    await act(async () => {
      pierwszy.koniec(OK);
      rerender(ekran({ ...V3, tasks: V3.tasks.map((t) => (t.id === "t15" ? { ...t, status: "doing" as const } : t)) }));
    });
    expect(wKolumnie("W toku", "Wykresy")).toBeInTheDocument();
    expect(wKolumnie("Do zrobienia", "Testy e2e")).toBeInTheDocument();
    expect(screen.getAllByRole("article", { name: "Testy e2e" })).toHaveLength(1);
  });

  it("menu przenosi zadanie, a upuszczenie na tę samą kolumnę nic nie zapisuje", async () => {
    const user = userEvent.setup();
    render(ekran(V3));
    przeciagnij("Wykresy", "Do zrobienia");
    expect(akcje.setTaskStatus).not.toHaveBeenCalled();
    await user.click(przycisk("Akcje: Wykresy"));
    await user.click(screen.getByRole("menuitem", { name: "W toku" }));
    await waitFor(() => expect(akcje.setTaskStatus).toHaveBeenCalledExactlyOnceWith("t15", "doing"));
  });
});

describe("Ostatnie zadanie", () => {
  const prawie = projekt({ id: "g", title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: [...zadania(1, { doneOn: "2026-11-16" }), zadanie({ id: "o", title: "Raport" })] });

  it("toast ma „Zakończ projekt” i „Cofnij”, a zakończenie pyta o bloki z Kalendarza", async () => {
    const user = userEvent.setup();
    render(ekran({ ...prawie, future: [V3.future[2]] }));
    await user.click(ptaszek("Raport"));
    await waitFor(() => expect(teksty()).toEqual(["Wszystkie zadania zrobione · 2/2"]));
    const { action, cancel } = toast.mock.lastCall![1];
    expect([action.label, cancel.label]).toEqual(["Zakończ projekt", "Cofnij"]);

    act(() => action.onClick());
    expect(projekty.changeProject).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
    await user.click(okno().getByRole("button", { name: "Anuluj" }));
    await act(() => cancel.onClick());
    expect(projekty.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
  });

  it("„Zakończ projekt” z toastu liczy zadania z tej chwili, nie z chwili odhaczenia", async () => {
    const user = userEvent.setup();
    const { rerender } = render(ekran(prawie));
    await user.click(ptaszek("Raport"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    rerender(ekran({ ...prawie, tasks: [...prawie.tasks, zadanie({ id: "n", title: "Nowe" })] }));
    act(() => toast.mock.lastCall![1].action.onClick());
    expect(projekty.changeProject).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
  });
});

describe("„Zakończ projekt” z toastu po wyjściu ze strony", () => {
  const otwarty = projekt({ id: "g", title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: [zadanie({ id: "o", title: "Raport" })] });
  const gotowy = { ...otwarty, tasks: [zadanie({ id: "o", title: "Raport", doneOn: "2026-11-17" })] };
  async function odhaczIWyjdz() {
    const user = userEvent.setup();
    const { unmount } = render(ekran(otwarty));
    await user.click(ptaszek("Raport"));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    unmount();
    act(() => toast.mock.lastCall![1].action.onClick());
    expect(router.push).toHaveBeenCalledExactlyOnceWith("/projekty/g");
    expect(projekty.changeProject).not.toHaveBeenCalled();
  }

  it("wraca do projektu i pyta na podstawie świeżych danych, nie tych z pamięci", async () => {
    await odhaczIWyjdz();
    // Strona z pamięci podręcznej nie ma jeszcze nowego zadania; dochodzi z odświeżeniem
    let pokaz!: (p: Project) => void;
    function Ekran() {
      const [p, setP] = useState(gotowy);
      pokaz = setP;
      return ekran(p);
    }
    router.refresh.mockImplementationOnce(() => pokaz({ ...gotowy, tasks: [...gotowy.tasks, zadanie({ id: "n", title: "Nowe" })] }));
    render(<Ekran />);
    expect(await screen.findByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
    expect(projekty.changeProject).not.toHaveBeenCalled();
  });

  it("w trybie ścisłym też czeka na świeże dane", async () => {
    await odhaczIWyjdz();
    let pokaz!: (p: Project) => void;
    function Ekran() {
      const [p, setP] = useState(gotowy);
      pokaz = setP;
      return ekran(p);
    }
    router.refresh.mockImplementation(() => pokaz({ ...gotowy, tasks: [...gotowy.tasks, zadanie({ id: "n", title: "Nowe" })] }));
    render(<Ekran />, { wrapper: StrictMode });
    expect(await screen.findByRole("dialog", { name: "Zakończyć „Sieci”?" })).toBeInTheDocument();
    expect(projekty.changeProject).not.toHaveBeenCalled();
  });

  it("bez pytania kończy raz, a inny projekt nie reaguje", async () => {
    await odhaczIWyjdz();
    const { unmount } = render(ekran(V3));
    expect(router.refresh).not.toHaveBeenCalled();
    unmount();
    render(ekran(gotowy));
    await waitFor(() => expect(projekty.changeProject).toHaveBeenCalledExactlyOnceWith("g", expect.objectContaining({ kind: "status", to: "done" }), gotowy.updatedAt));
  });
});

describe("Fokus po zmianie kolumny", () => {
  const wNowej = (nazwa: string, tytul: string) => kolumna(nazwa).getByRole("checkbox", { name: `Zrobione: ${tytul}` });

  it("idzie za kartą po „ptaszku”, menu i zapisie okna", async () => {
    const user = userEvent.setup();
    const otwarte = { ...V3, tasks: V3.tasks.filter((t) => t.status !== "done") };
    const { rerender } = render(ekran(otwarte));
    // Zapis w toku: po nim karta wróciłaby na miejsce, bo dane testu się nie zmieniają
    const status = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(status.obietnica);
    ptaszek("Wykresy").focus();
    await user.keyboard(" ");
    expect(wNowej("Zrobione", "Wykresy")).toHaveFocus();
    await act(async () => status.koniec(OK));

    const zMenu = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(zMenu.obietnica);
    await user.click(przycisk("Akcje: Testy e2e"));
    await user.click(screen.getByRole("menuitem", { name: "W toku" }));
    await waitFor(() => expect(wNowej("W toku", "Testy e2e")).toHaveFocus());
    await act(async () => zMenu.koniec(OK));

    const zapis = odroczony();
    akcje.saveTask.mockReturnValueOnce(zapis.obietnica);
    await user.click(przycisk("Sport mobile"));
    await user.click(okno().getByRole("radio", { name: "W toku" }));
    await user.click(przycisk("Zapisz"));
    await act(async () => {
      zapis.koniec(OK);
      rerender(ekran({ ...otwarte, tasks: otwarte.tasks.map((t) => (t.title === "Sport mobile" ? { ...t, status: "doing" as const } : t)) }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(wNowej("W toku", "Sport mobile")).toHaveFocus();
  });

  it("gdy karta trafia pod „Pokaż jeszcze”, idzie na ten przycisk", async () => {
    const user = userEvent.setup();
    render(ekran(projekt({ tasks: [...zadania(6, { doneOn: "2026-11-17" }), zadanie({ id: "s", title: "Siódme" })] })));
    const zapis = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(zapis.obietnica);
    ptaszek("Siódme").focus();
    await user.keyboard(" ");
    expect(przycisk("Pokaż jeszcze 1")).toHaveFocus();
    // Niedokończone przejście wstrzymałoby też następne testy
    await act(async () => zapis.koniec(OK));
  });

  it("odrzucone powtórzenie nie zabiera go przy następnym odświeżeniu", async () => {
    const { rerender } = render(ekran(V3));
    const zapis = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(zapis.obietnica);
    const stare = V3.tasks.find((t) => t.title === "Wykresy")!;
    const { onStatus } = tablica;
    // Dwa kliknięcia naraz: drugie nie odbiera fokusu pierwszemu
    await act(async () => {
      onStatus!(stare, "done");
      onStatus!(stare, "done");
    });
    expect(wNowej("Zrobione", "Wykresy")).toHaveFocus();

    act(() => przycisk("Edytuj").focus());
    await act(async () => onStatus!(stare, "done"));
    rerender(ekran({ ...V3 }));
    expect(przycisk("Edytuj")).toHaveFocus();
    expect(akcje.setTaskStatus).toHaveBeenCalledOnce();
    await act(async () => zapis.koniec(OK));
  });

  it("przeciąganie myszą go nie rusza", async () => {
    render(ekran(V3));
    przeciagnij("Wykresy", "W toku");
    await waitFor(() => expect(akcje.setTaskStatus).toHaveBeenCalled());
    expect(ptaszek("Wykresy")).not.toHaveFocus();
  });
});

it("zapis zadania nie wyłącza „Edytuj”, zapis projektu tak", async () => {
  const user = userEvent.setup();
  const zapisy = [odroczony(), odroczony()];
  akcje.setTaskStatus.mockReturnValueOnce(zapisy[0].obietnica);
  const { unmount } = render(ekran(V3));
  await user.click(ptaszek("Wykresy"));
  expect(przycisk("Edytuj")).toBeEnabled();
  unmount();

  projekty.changeProject.mockReturnValueOnce(zapisy[1].obietnica);
  render(ekran(projekt({ title: "Sieci", start: "2026-11-01", due: "2026-12-01", tasks: zadania(2, { doneOn: "2026-11-16" }) })));
  await user.click(przycisk("Zakończ projekt"));
  expect(przycisk("Edytuj")).toBeDisabled();
  await act(async () => zapisy.forEach((z) => z.koniec(OK)));
});

describe("Szybkie dodawanie", () => {
  const dodaj = (stan: string) => przycisk(`Dodaj zadanie: ${stan}`);

  it("dwa razy Enter dodaje jedno zadanie do bieżącego kamienia, a pole zostaje puste i aktywne", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.addTask.mockReturnValueOnce(zapis.obietnica);
    render(ekran(V3));
    await user.click(dodaj("W toku"));
    const pole = screen.getByRole("textbox", { name: "Nowe zadanie: W toku" });
    await user.type(pole, "Pomoc");
    await act(async () => {
      fireEvent.keyDown(pole, { key: "Enter" });
      fireEvent.keyDown(pole, { key: "Enter" });
    });
    expect(wKolumnie("W toku", "Pomoc")).toBeInTheDocument();
    expect(pole).toHaveValue("");
    expect(pole).toHaveFocus();
    expect(akcje.addTask).toHaveBeenCalledExactlyOnceWith("v3", { title: "Pomoc", milestoneId: "m1", status: "doing", priority: "mid", due: null, note: "", block: null });
    // Zadanie bez id z serwera nie przyjmuje jeszcze zmian
    expect(ptaszek("Pomoc")).toBeDisabled();
    await act(async () => zapis.koniec(OK));
    expect(teksty()).toEqual(["Dodano „Pomoc” · Makiety · 25 zadań"]);
  });

  it("wpisuje do kamienia z filtra, a błąd zdejmuje kartę i oddaje tekst", async () => {
    const user = userEvent.setup();
    akcje.addTask.mockResolvedValueOnce({ ok: false, message: "Nie udało się zapisać." });
    render(ekran(V3));
    await user.click(przycisk("Filtruj zadania: Telefon i wydanie"));
    await user.click(dodaj("Do zrobienia"));
    const pole = screen.getByRole("textbox", { name: /Nowe zadanie/ });
    await user.type(pole, "Splash{Enter}");
    expect(akcje.addTask).toHaveBeenCalledWith("v3", expect.objectContaining({ milestoneId: "m3" }));
    await waitFor(() => expect(pole).toHaveValue("Splash"));
    await waitFor(() => expect(wKolumnie("Do zrobienia", "Splash")).not.toBeInTheDocument());
    expect(toast.error).toHaveBeenCalledWith("Nie dodano „Splash”. Nie udało się zapisać.");
    await user.keyboard("{Escape}");
    expect(pole).not.toBeInTheDocument();
  });
});

describe("Okno zadania", () => {
  const otworz = async (user: ReturnType<typeof userEvent.setup>, tytul = "Projekty") => user.click(przycisk(tytul));
  const BLOK = { date: "2026-11-18", startMin: 540, endMin: 660 };

  it("wyłączenie bloku wysyła null i blok z otwarcia, choć dane pod oknem się zmieniły; wpisane wartości zostają", async () => {
    const user = userEvent.setup();
    akcje.saveTask.mockResolvedValueOnce({ ok: false, message: "Blok zmienił się w Kalendarzu. Odśwież stronę." });
    const { rerender } = render(ekran(V3));
    await otworz(user);
    await user.type(okno().getByRole("textbox", { name: "Nazwa zadania" }), " 2");
    await user.click(okno().getByRole("switch", { name: "Zaplanuj blok w Kalendarzu" }));
    const inny = { blockId: "x", rowId: "y", date: "2026-11-19", startMin: 600, endMin: 660, own: true };
    rerender(ekran({ ...V3, tasks: V3.tasks.map((t) => (t.id === "t7" ? { ...t, title: "Inna", updatedAt: "2026-11-17T14:00:00+00:00", block: inny, future: [inny] } : t)) }));

    await user.click(przycisk("Zapisz"));
    const wejscie = { title: "Projekty 2", milestoneId: "m1", status: "doing", priority: "hi", due: "2026-11-18", note: V3.tasks[6].note, block: null };
    expect(akcje.saveTask).toHaveBeenCalledExactlyOnceWith("t7", wejscie, { updatedAt: V3.tasks[6].updatedAt, block: BLOK });
    expect(await okno().findByRole("alert")).toHaveTextContent("Blok zmienił się w Kalendarzu. Odśwież stronę.");
    expect(okno().getByRole("textbox", { name: "Nazwa zadania" })).toHaveValue("Projekty 2");
  });

  it("nietknięty blok wraca taki sam, a zmiana statusu i bloku są w toaście", async () => {
    const user = userEvent.setup();
    render(ekran(V3));
    await otworz(user);
    await user.click(przycisk("Zapisz"));
    expect(akcje.saveTask).toHaveBeenCalledWith("t7", expect.objectContaining({ block: BLOK }), expect.objectContaining({ block: BLOK }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(teksty()).toEqual(["Zapisano „Projekty”"]);

    await otworz(user);
    await user.click(okno().getByRole("radio", { name: "Zrobione" }));
    await user.click(okno().getByRole("switch"));
    await user.click(przycisk("Zapisz"));
    await waitFor(() => expect(teksty()[1]).toBe("„Projekty” → Zrobione · 15/24 · prognoza 26.11 · blok zdjęty z Kalendarza"));
  });

  it("okno otwarte zaraz po odhaczeniu zapisuje na wersji z tego odhaczenia", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.setTaskStatus.mockReturnValueOnce(zapis.obietnica);
    render(ekran(V3));
    await user.click(ptaszek("Wykresy"));
    await otworz(user, "Wykresy");
    await user.click(przycisk("Zapisz"));
    expect(akcje.saveTask).not.toHaveBeenCalled();
    await act(async () => zapis.koniec(OK));
    expect(akcje.saveTask).toHaveBeenCalledExactlyOnceWith("t15", expect.objectContaining({ status: "done" }), { updatedAt: OK.updatedAt, block: null });
  });

  it("blok w przeszłości, zła godzina i pusta nazwa zatrzymują zapis", async () => {
    const user = userEvent.setup();
    render(ekran({ ...V3, tasks: V3.tasks.map((t) => (t.id === "t7" ? { ...t, block: { ...t.block!, date: "2026-11-17", startMin: 1000, endMin: 1060 } } : t)) }));
    await otworz(user);
    const od = okno().getByRole("textbox", { name: "Początek bloku" });
    const wpisz = async (tekst: string) => {
      await user.clear(od);
      await user.type(od, tekst);
      await user.click(przycisk("Zapisz"));
    };
    await wpisz("16:00");
    expect(okno().getByRole("alert")).toHaveTextContent("Blok w przeszłości: teraz jest 17.11, 16:20.");
    await wpisz("18:00");
    expect(okno().getByRole("alert")).toHaveTextContent("Podaj dzień do 15.12.2026 i godziny gg:mm, koniec po początku.");
    await user.clear(okno().getByRole("textbox", { name: "Nazwa zadania" }));
    await user.click(przycisk("Zapisz"));
    expect(okno().getByText("Wpisz nazwę zadania.")).toBeInTheDocument();
    expect(akcje.saveTask).not.toHaveBeenCalled();
  });

  it("nowe zadanie z blokiem dodaje się raz mimo dwóch kliknięć", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.addTask.mockReturnValueOnce(zapis.obietnica);
    render(ekran(V3));
    await user.click(przycisk("Dodaj zadanie"));
    await user.type(okno().getByRole("textbox", { name: "Nazwa zadania" }), "Pomoc");
    await user.click(okno().getByRole("radio", { name: "Bez kamienia" }));
    await user.click(okno().getByRole("switch"));
    const zapisz = okno().getByRole("button", { name: "Dodaj zadanie" });
    act(() => {
      zapisz.click();
      zapisz.click();
    });
    await act(async () => zapis.koniec(OK));
    expect(akcje.addTask).toHaveBeenCalledExactlyOnceWith("v3", {
      title: "Pomoc",
      milestoneId: null,
      status: "todo",
      priority: "mid",
      due: null,
      note: "",
      block: { date: "2026-11-19", startMin: 1080, endMin: 1200 },
    });
    expect(teksty()).toEqual(["Dodano „Pomoc” · 25 zadań · blok czw. 19.11 · 18:00–20:00"]);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("Usunięcie", () => {
  it("z okna znika od razu, „Cofnij” woła undoProject, a odmowę pokazuje", async () => {
    const user = userEvent.setup();
    const zapis = odroczony();
    akcje.deleteTask.mockReturnValueOnce(zapis.obietnica);
    projekty.undoProject.mockResolvedValueOnce({ ok: false, message: "Dane są nowsze. Odśwież stronę." });
    render(ekran(V3));
    await user.click(przycisk("Wykresy"));
    await user.click(okno().getByRole("button", { name: "Usuń zadanie" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("article", { name: "Wykresy" })).not.toBeInTheDocument();
    expect(odczyt("Postęp")).toHaveTextContent("/ 23");
    expect(akcje.deleteTask).toHaveBeenCalledExactlyOnceWith("t15");
    await act(async () => zapis.koniec(OK));
    expect(teksty()).toEqual(["Usunięto zadanie „Wykresy”"]);
    await act(() => toast.mock.lastCall![1].action.onClick());
    expect(projekty.undoProject).toHaveBeenCalledExactlyOnceWith(UNDO);
    expect(toast.error).toHaveBeenCalledWith("Dane są nowsze. Odśwież stronę.");
  });
});

describe("?zadanie=", () => {
  it("otwiera okno raz, a po zamknięciu parametr znika", async () => {
    const user = userEvent.setup();
    const { rerender } = render(ekran(V3, "t15"));
    expect(okno().getByRole("textbox", { name: "Nazwa zadania" })).toHaveValue("Wykresy");
    await user.click(okno().getByRole("button", { name: "Anuluj" }));
    expect(router.replace).toHaveBeenCalledExactlyOnceWith("/projekty/v3", { scroll: false });
    rerender(ekran({ ...V3 }, "t15"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Ten sam adres jeszcze raz, np. z Ctrl K
    rerender(ekran(V3, null));
    rerender(ekran(V3, "t15"));
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("drugie zadanie przy otwartym oknie pokazuje swoje pola, a kończący się zapis pierwszego go nie zamyka", async () => {
    const user = userEvent.setup();
    const pierwszy = odroczony();
    akcje.saveTask.mockReturnValueOnce(pierwszy.obietnica);
    const { rerender } = render(ekran(V3, "t15"));
    const nazwa = () => okno().getByRole("textbox", { name: "Nazwa zadania" });
    await user.type(nazwa(), " 2");
    await user.click(przycisk("Zapisz"));
    rerender(ekran(V3, "t23"));
    expect(nazwa()).toHaveValue("Testy e2e");
    await act(async () => pierwszy.koniec(OK));
    expect(nazwa()).toHaveValue("Testy e2e");
    expect(router.replace).not.toHaveBeenCalled();

    await user.click(przycisk("Zapisz"));
    expect(akcje.saveTask).toHaveBeenLastCalledWith("t23", expect.objectContaining({ title: "Testy e2e", milestoneId: "m3" }), expect.anything());
  });

  it("nieznane id pokazuje zwykłą stronę", () => {
    render(ekran(V3, "brak"));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(wKolumnie("W toku", "Projekty")).toBeInTheDocument();
  });
});

describe("Lista i skrajne dane", () => {
  it("kamienie o tym samym pierwszym słowie są rozróżnialne na karcie, w filtrze i w oknie", async () => {
    const user = userEvent.setup();
    const kamienie = ["Etap 1", "Etap 2", "Testy końcowe"].map((name, i) => ({ id: `k${i}`, name, from: "2026-11-01", to: "2026-12-01" }));
    render(ekran(projekt({ milestones: kamienie, tasks: kamienie.map((m) => zadanie({ id: m.id, title: `Z ${m.name}`, milestoneId: m.id })) })));
    for (const nazwa of ["Etap 1", "Etap 2", "Testy"]) {
      expect(screen.getByRole("radio", { name: nazwa })).toBeInTheDocument();
      expect(within(screen.getByRole("article", { name: new RegExp(`Z ${nazwa}`) })).getByText(nazwa)).toBeInTheDocument();
    }
    await user.click(przycisk("Dodaj zadanie"));
    for (const nazwa of ["Etap 1", "Etap 2", "Testy końcowe"]) expect(okno().getByRole("radio", { name: nazwa })).toBeInTheDocument();
  });

  const lista = (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("radio", { name: "Lista" }));

  it("lista ma grupę „Bez kamienia” i odhacza zadania", async () => {
    const user = userEvent.setup();
    render(ekran({ ...V3, tasks: [...V3.tasks, zadanie({ id: "luz", title: "Luźne" })] }));
    await lista(user);
    const wiersze = screen.getAllByRole("row").map((w) => w.textContent!);
    expect(wiersze.filter((w) => / · \d+\/\d+/.test(w))).toEqual([
      "Makiety Data Design · 6/8 · 01.11–24.11",
      "Komponenty w kodzie · 6/9 · 25.11–05.12",
      "Telefon i wydanie · 2/7 · 06.12–15.12",
      "Bez kamienia · 0/1",
    ]);
    await user.click(ptaszek("Luźne"));
    expect(akcje.setTaskStatus).toHaveBeenCalledExactlyOnceWith("luz", "done");
  });

  it("200 zadań: otwarte widać wszystkie, zrobione po 6 z „Pokaż jeszcze”", async () => {
    const user = userEvent.setup();
    render(ekran(projekt({ tasks: [...zadania(200), ...zadania(200, { doneOn: "2026-11-16" })] })));
    expect(kolumna("Do zrobienia").getAllByRole("article")).toHaveLength(200);
    expect(kolumna("Zrobione").getAllByRole("article")).toHaveLength(6);
    await user.click(przycisk("Pokaż jeszcze 194"));
    expect(kolumna("Zrobione").getAllByRole("article")).toHaveLength(200);
  }, 20_000);

  it("w zakończonym projekcie otwarte zadania są pominięte", async () => {
    const user = userEvent.setup();
    render(ekran({ ...V3, status: "done", finishedOn: "2026-11-16" }));
    expect(kolumna("Do zrobienia").getAllByText("pominięte")).toHaveLength(9);
    await lista(user);
    expect(screen.getAllByText("Pominięte", { selector: "td *" })).toHaveLength(10);
  });
});
