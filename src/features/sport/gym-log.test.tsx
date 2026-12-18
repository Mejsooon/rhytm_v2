import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { akcje, saveExercise, gym, router, toast } = vi.hoisted(() => ({
  akcje: {
    updateSet: vi.fn(),
    addSet: vi.fn(),
    deleteSets: vi.fn(),
    addExercise: vi.fn(),
    moveExercise: vi.fn(),
    copyWorkout: vi.fn(),
    updateExercise: vi.fn(),
    saveSessionAsTemplate: vi.fn(),
  },
  saveExercise: vi.fn(),
  gym: { saveGymLog: vi.fn(), cancelGymLog: vi.fn(), switchDraftTemplate: vi.fn() },
  router: { push: vi.fn(), replace: vi.fn(), refresh: vi.fn() },
  toast: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn(), dismiss: vi.fn() }),
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/notifications/inbox", () => ({ NotificationBell: () => null }));
vi.mock("./actions", () => akcje);
vi.mock("./gym-actions", () => gym);
vi.mock("./exercise-actions", () => ({ saveExercise }));

import { workoutData, SESSION, TEMPLATE_PULL } from "./gym-test-data";
import { GymView } from "./gym-view";
import type { WorkoutData } from "./load-sport";
import { INTERRUPTED_CHANGE } from "./model";
import { DIPS, TEMPLATE_PUSH, BENCH_PRESS } from "./sport-test-data";

const WYC = "Wyciskanie na ławce";
const pole = (nr: number | string, co: string) => screen.getByRole("textbox", { name: `${WYC}, seria ${nr}, ${co}` });
const przycisk = (name: string | RegExp) => screen.getByRole("button", { name });
const okno = (name: string) => screen.getByRole("dialog", { name });
const cofnij = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());

const planPush = [BENCH_PRESS, DIPS].map((exercise_id, i) => ({
  id: `i${i}`, user_id: "u1", template_id: TEMPLATE_PUSH, exercise_id, position: i + 1, sets_count: 3, reps_text: "8", rest_s: 90,
}));
// Szkic otwarty z marszu; `puste` = bez żadnej wpisanej serii
function szkic({ puste = false, ...zmiany }: Partial<WorkoutData> & { puste?: boolean } = {}): WorkoutData {
  const d = workoutData(zmiany);
  d.session = { ...d.session, draft: true, end_local: "2026-11-19T16:05:00", difficulty: 5, ...zmiany.session };
  if (puste) d.sets = d.sets.map((s) => ({ ...s, weight_kg: null, reps: null, done: false }));
  return d;
}
function zakonczony(): WorkoutData {
  const d = workoutData();
  d.session = { ...d.session, completed: true, end_local: "2026-11-19T15:54:00", difficulty: 7, note: "dobra energia" };
  d.sets = d.sets.filter((s) => s.done);
  return d;
}
const otworzZapis = async () => {
  await userEvent.click(przycisk("Zapisz trening"));
  return within(okno("Zapisać trening?"));
};

beforeEach(() => {
  vi.resetAllMocks();
  sessionStorage.clear();
  for (const a of [...Object.values(akcje), ...Object.values(gym), saveExercise]) a.mockResolvedValue({ ok: true, id: SESSION });
});

describe("termin z adresu", () => {
  const zAdresu = { date: "2026-11-18", start: "09:00" };
  const termin = () => ["Data", "Start"].map((n) => (screen.getByRole("textbox", { name: n }) as HTMLInputElement).value);

  it("plan otwarty z wpisaną godziną pokazuje ją i dopiero zapis ją wysyła", async () => {
    const d = szkic();
    d.session = { ...d.session, draft: false };
    render(<GymView data={d} initial={zAdresu} />);
    expect(termin()).toEqual(["18.11.2026", "09:00"]);
    await userEvent.click((await otworzZapis()).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, expect.objectContaining(zAdresu)));
  });

  it("edycja zrobionego treningu nie bierze terminu z adresu", async () => {
    render(<GymView data={zakonczony()} initial={zAdresu} />);
    await userEvent.click(przycisk("Edytuj"));
    expect(termin()[0]).toBe("19.11.2026");
  });
});

describe("serie", () => {
  it("zapis czeka na serię w toku i jej nie gubi", async () => {
    let odpowiedz!: (v: { ok: true }) => void;
    akcje.updateSet.mockReturnValue(new Promise((r) => (odpowiedz = r)));
    render(<GymView data={szkic()} />);
    await userEvent.type(pole(4, "ciężar"), "72,5");
    await userEvent.type(pole(4, "powtórzenia"), "4");
    const o = await otworzZapis();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    expect(akcje.updateSet).toHaveBeenCalledTimes(1);
    expect(gym.saveGymLog).not.toHaveBeenCalled();
    await act(async () => odpowiedz({ ok: true }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledTimes(1));
    expect(akcje.updateSet).toHaveBeenLastCalledWith("w4", { weight_kg: 72.5, reps: 4 });
  });

  it("nieudany zapis serii zatrzymuje zapis treningu, wartość zostaje w polu", async () => {
    akcje.updateSet.mockRejectedValue(new Error("sieć"));
    render(<GymView data={szkic()} />);
    await userEvent.type(pole(4, "powtórzenia"), "4{Enter}");
    expect(await screen.findByText("Ta seria się nie zapisała.")).toBeInTheDocument();
    const o = await otworzZapis();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    expect(await o.findByRole("alert")).toBeInTheDocument();
    expect(gym.saveGymLog).not.toHaveBeenCalled();

    // Sieć wróciła: ten sam przycisk dosyła serię i zapisuje trening
    akcje.updateSet.mockResolvedValue({ ok: true });
    await userEvent.click(o.getByRole("button", { name: "Wróć do edycji" }));
    expect(pole(4, "powtórzenia")).toHaveValue("4");
    await userEvent.click((await otworzZapis()).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalled());
    expect(akcje.updateSet).toHaveBeenLastCalledWith("w4", { reps: 4 });
  });

  it("Poprzednio kopiuje ciężar i powtórzenia", async () => {
    render(<GymView data={szkic({ puste: true })} />);
    await userEvent.click(przycisk(/^Wpisz poprzedni wynik 70 × 5/));
    expect(pole(2, "ciężar")).toHaveValue("70");
    expect(pole(2, "powtórzenia")).toHaveValue("5");
    expect(akcje.updateSet).toHaveBeenCalledWith("w2", { weight_kg: 70, reps: 5 });
  });

  it("typ serii zmienia się 1 → R → D → F → 1", async () => {
    render(<GymView data={szkic()} />);
    const wiersz = () => within(screen.getByRole("region", { name: WYC })).getAllByRole("row")[1];
    const typ = () => within(wiersz()).getByRole("button", { name: /kliknij, żeby zmienić/ });
    const napisy = [typ().textContent];
    for (let i = 0; i < 4; i++) {
      await userEvent.click(typ());
      napisy.push(typ().textContent);
    }
    expect(napisy).toEqual(["1", "R", "D", "F", "1"]);
    expect(akcje.updateSet.mock.calls.map(([, p]) => p.set_type)).toEqual(["W", "D", "F", "N"]);
  });

  it("usunięte ćwiczenie wraca z seriami po Cofnij", async () => {
    render(<GymView data={szkic()} />);
    await userEvent.click(przycisk(`Opcje ćwiczenia ${WYC}`));
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń z treningu" }));
    expect(screen.queryByRole("region", { name: WYC })).toBeNull();
    await cofnij();
    expect(pole(3, "ciężar")).toHaveValue("72,5");
    expect(akcje.deleteSets).not.toHaveBeenCalled();
  });

  it("usunięte ćwiczenie schodzi z bazy przed zapisem treningu", async () => {
    const d = szkic();
    d.sets = d.sets.map((s) => (s.exercise_id === DIPS ? { ...s, reps: 10 } : s));
    render(<GymView data={d} />);
    await userEvent.click(przycisk(`Opcje ćwiczenia ${WYC}`));
    await userEvent.click(screen.getByRole("menuitem", { name: "Usuń z treningu" }));
    await userEvent.click((await otworzZapis()).getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalled());
    expect(akcje.deleteSets).toHaveBeenCalledWith(["w1", "w2", "w3", "w4"]);
    expect(akcje.deleteSets.mock.invocationCallOrder[0]).toBeLessThan(gym.saveGymLog.mock.invocationCallOrder[0]);
  });

  it("ćwiczenie na czas zapisuje sekundy", async () => {
    const d = szkic({ puste: true });
    d.exercises = d.exercises.map((e) => (e.id === BENCH_PRESS ? { ...e, kind: "dur" } : e));
    render(<GymView data={d} />);
    await userEvent.type(pole(1, "czas"), "1:30{Enter}");
    expect(akcje.updateSet).toHaveBeenCalledWith("w1", { duration_s: 90 });
    expect(screen.queryByRole("textbox", { name: `${WYC}, seria 1, ciężar` })).toBeNull();
  });

  it("dodawanie ćwiczeń: obecne w treningu są zablokowane, a nowe idzie do treningu razem z zaznaczonymi", async () => {
    render(<GymView data={szkic()} />);
    await userEvent.click(przycisk("Dodaj ćwiczenie"));
    const o = within(okno("Dodaj ćwiczenie"));
    await userEvent.click(o.getByRole("checkbox", { name: new RegExp(WYC) }));
    await userEvent.click(o.getByRole("checkbox", { name: /Martwy ciąg rumuński/ }));
    await userEvent.click(o.getByRole("radio", { name: "Plecy" }));
    await userEvent.type(o.getByRole("searchbox", { name: "Szukaj ćwiczenia" }), "Wioślarz");
    await userEvent.click(o.getByRole("button", { name: /^Utwórz „Wioślarz”/ }));
    const form = within(okno("Nowe ćwiczenie"));
    await userEvent.click(form.getByRole("radio", { name: /Dystans i czas/ }));
    await userEvent.click(form.getByRole("button", { name: "Dodaj do treningu" }));
    expect(saveExercise).toHaveBeenCalledWith(expect.objectContaining({ name: "Wioślarz", kind: "dist", group: "Plecy" }));
    await waitFor(() => expect(akcje.addExercise.mock.calls).toEqual([[SESSION, "Martwy ciąg rumuński"], [SESSION, "Wioślarz"]]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("własne ćwiczenie z wpisaną serią ma zablokowany sposób mierzenia", async () => {
    const d = szkic();
    d.exercises = d.exercises.map((e) => (e.id === BENCH_PRESS ? { ...e, name: "Wypychanie" } : e));
    render(<GymView data={d} />);
    await userEvent.click(przycisk("Opcje ćwiczenia Wypychanie"));
    await userEvent.click(screen.getByRole("menuitem", { name: "Edytuj ćwiczenie" }));
    const form = within(okno("Edytuj ćwiczenie"));
    expect(form.getByText(/więc sposobu mierzenia nie zmienisz/)).toBeInTheDocument();
    expect(form.queryByRole("radio", { name: /^Czas/ })).toBeNull();
  });
});

describe("zapis i wyjście", () => {
  it("bez oceny trudności trening się nie zapisuje", async () => {
    const d = szkic();
    d.session = { ...d.session, difficulty: null };
    render(<GymView data={d} />);
    const o = await otworzZapis();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    expect(o.getByRole("alert")).toHaveTextContent("Wybierz trudność, żeby zapisać trening.");
    expect(gym.saveGymLog).not.toHaveBeenCalled();
    await userEvent.click(o.getByRole("radio", { name: "8" }));
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, expect.objectContaining({ difficulty: 8 })));
  });

  it("zapisuje termin, trudność i notatkę", async () => {
    render(<GymView data={szkic()} />);
    fireEvent.change(screen.getByRole("textbox", { name: "Data" }), { target: { value: "18.11.2026" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Czas trwania" }), { target: { value: "0:50" } });
    const o = await otworzZapis();
    await userEvent.click(o.getByRole("radio", { name: "7" }));
    await userEvent.type(o.getByRole("textbox", { name: /Notatka/ }), "ok");
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() =>
      expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, { date: "2026-11-18", start: "15:00", durationMin: 50, difficulty: 7, note: "ok", updateTemplate: false }),
    );
  });

  it("przyszła data i zły czas zatrzymują zapis, a plan na później dostaje dzisiejszą datę", async () => {
    const d = workoutData();
    d.session = { ...d.session, start_local: "2026-11-21T18:00:00", end_local: "2026-11-21T19:00:00" };
    render(<GymView data={d} />);
    const data = screen.getByRole("textbox", { name: "Data" });
    expect(data).toHaveValue("19.11.2026");
    expect(screen.queryByRole("radiogroup", { name: "Szablon" })).toBeNull();
    fireEvent.change(data, { target: { value: "20.11.2026" } });
    expect(screen.getByRole("alert")).toHaveTextContent("Zrobiony trening nie może być w przyszłości.");
    await userEvent.click(przycisk("Zapisz trening"));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.change(data, { target: { value: "31.02.2026" } });
    await userEvent.click(przycisk("Zapisz trening"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("bez wpisanej serii Zapisz trening jest nieaktywne", async () => {
    render(<GymView data={szkic({ puste: true })} />);
    expect(przycisk("Zapisz trening")).toBeDisabled();
    await userEvent.type(pole(1, "ciężar"), "60");
    expect(przycisk("Zapisz trening")).toBeDisabled();
    await userEvent.type(pole(1, "powtórzenia"), "5");
    expect(przycisk("Zapisz trening")).toBeEnabled();
  });

  it("zapisany trening z błędem szablonu: ponowienie z tego samego okna, bez Anuluj", async () => {
    gym.saveGymLog.mockResolvedValueOnce({ ok: false, saved: true, message: "Trening jest zapisany, ale szablon się nie zmienił. Spróbuj ponownie." });
    const d = szkic();
    const { rerender } = render(<GymView data={d} />);
    const o = await otworzZapis();
    await userEvent.click(o.getByRole("switch", { name: "Zaktualizuj szablon Push" }));
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    // Odświeżone dane mówią już, że trening jest zrobiony, a okno zostaje
    rerender(<GymView data={{ ...d, session: { ...d.session, draft: false, completed: true, kcal: 999 } }} />);
    expect(await o.findByRole("alert")).toHaveTextContent("Trening jest zapisany");
    // Zapisane kcal zostają, dopóki nie zmieni się czas albo trudność
    expect(o.getByText("≈ 999")).toBeInTheDocument();
    await userEvent.click(o.getByRole("radio", { name: "9" }));
    expect(o.getByText("≈ 390")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Anuluj", hidden: true })).toBeNull();
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(gym.saveGymLog).toHaveBeenCalledTimes(2));
    expect(gym.saveGymLog).toHaveBeenLastCalledWith(SESSION, expect.objectContaining({ updateTemplate: true }));
    expect(await screen.findByRole("button", { name: "Edytuj" })).toBeInTheDocument();
  });

  it("bez szablonu przełącznik zapisuje nowy szablon po treningu", async () => {
    const d = szkic({ templateName: null });
    d.session = { ...d.session, template_id: null, title: "Trening siłowy" };
    render(<GymView data={d} />);
    const o = await otworzZapis();
    await userEvent.click(o.getByRole("switch", { name: "Zapisz jako szablon" }));
    await userEvent.click(o.getByRole("button", { name: "Zapisz trening" }));
    await waitFor(() => expect(akcje.saveSessionAsTemplate).toHaveBeenCalledWith(SESSION, "Trening siłowy"));
    expect(gym.saveGymLog.mock.invocationCallOrder[0]).toBeLessThan(akcje.saveSessionAsTemplate.mock.invocationCallOrder[0]);
  });

  it("Anuluj bez serii wychodzi bez pytania, z seriami pyta", async () => {
    const { unmount } = render(<GymView data={szkic({ puste: true })} />);
    await userEvent.click(przycisk("Anuluj"));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/sport?miesiac=2026-11"));
    expect(gym.cancelGymLog).toHaveBeenCalledWith(SESSION);
    unmount();

    gym.cancelGymLog.mockClear();
    render(<GymView data={szkic()} />);
    await userEvent.click(przycisk("Anuluj"));
    const pytanie = within(screen.getByRole("alertdialog", { name: "Odrzucić trening?" }));
    expect(gym.cancelGymLog).not.toHaveBeenCalled();
    await userEvent.click(pytanie.getByRole("button", { name: "Odrzuć trening" }));
    await waitFor(() => expect(gym.cancelGymLog).toHaveBeenCalledWith(SESSION));
  });

  it("nieudane anulowanie zostaje na ekranie", async () => {
    gym.cancelGymLog.mockResolvedValue({ ok: false, message: "Ups." });
    render(<GymView data={szkic({ puste: true })} />);
    await userEvent.click(przycisk("Anuluj"));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Ups."));
    expect(router.replace).not.toHaveBeenCalled();
    expect(przycisk("Anuluj")).toBeEnabled();
  });

  it("zmiana szablonu przy wpisanych seriach pyta", async () => {
    const { unmount } = render(<GymView data={szkic()} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pull" }));
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
    await userEvent.click(within(screen.getByRole("alertdialog", { name: "Zmienić szablon?" })).getByRole("button", { name: "Zmień szablon" }));
    await waitFor(() => expect(gym.switchDraftTemplate).toHaveBeenCalledWith(SESSION, TEMPLATE_PULL));
    unmount();

    render(<GymView data={szkic({ puste: true, templateItems: planPush })} />);
    await userEvent.click(screen.getByRole("radio", { name: "Pusty" }));
    await waitFor(() => expect(gym.switchDraftTemplate).toHaveBeenLastCalledWith(SESSION, null));
  });

  it("klik w wybrany szablon nic nie robi, dopiero po przerwanej zmianie ją ponawia", async () => {
    render(<GymView data={szkic({ puste: true, templateItems: planPush })} />);
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();

    gym.switchDraftTemplate.mockResolvedValueOnce({ ok: false, message: INTERRUPTED_CHANGE });
    await userEvent.click(screen.getByRole("radio", { name: "Pull" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(INTERRUPTED_CHANGE));
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    await waitFor(() => expect(gym.switchDraftTemplate).toHaveBeenLastCalledWith(SESSION, TEMPLATE_PUSH));
    // Udana zmiana kończy wyjątek
    gym.switchDraftTemplate.mockClear();
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
  });

  it("pusty wpis z dodanymi ćwiczeniami bez serii pyta przed zmianą szablonu", async () => {
    const d = szkic({ puste: true, templateName: null });
    d.session = { ...d.session, template_id: null };
    render(<GymView data={d} />);
    await userEvent.click(screen.getByRole("radio", { name: "Push" }));
    expect(screen.getByRole("alertdialog", { name: "Zmienić szablon?" })).toBeInTheDocument();
    expect(gym.switchDraftTemplate).not.toHaveBeenCalled();
  });

  it("czas trwania idzie za szablonem, chyba że wpisano własny", async () => {
    const d = szkic({ puste: true });
    const { rerender } = render(<GymView data={d} />);
    const czas = screen.getByRole("textbox", { name: "Czas trwania" });
    const poZmianie = (koniec: string) => rerender(<GymView data={{ ...d, session: { ...d.session, end_local: koniec } }} />);
    poZmianie("2026-11-19T15:40:00");
    expect(czas).toHaveValue("0:40");
    fireEvent.change(czas, { target: { value: "0:55" } });
    poZmianie("2026-11-19T16:10:00");
    expect(czas).toHaveValue("0:55");
  });

  it("podczas zapisu pola serii są zablokowane", async () => {
    let odpowiedz!: (v: { ok: true }) => void;
    const d = zakonczony();
    render(<GymView data={d} />);
    await userEvent.click(przycisk("Edytuj"));
    gym.saveGymLog.mockReturnValue(new Promise((r) => (odpowiedz = r)));
    fireEvent.change(screen.getByRole("textbox", { name: "Start" }), { target: { value: "14:30" } });
    await userEvent.click(przycisk("Gotowe"));
    expect(pole(1, "ciężar")).toBeDisabled();
    expect(przycisk(`Opcje ćwiczenia ${WYC}`)).toBeDisabled();
    await act(async () => odpowiedz({ ok: true }));
  });

  it("odrzucenie planu bez szablonu mówi, że usunięte serie nie wrócą", async () => {
    const d = workoutData({ templateName: null });
    d.session = { ...d.session, template_id: null };
    render(<GymView data={d} />);
    await userEvent.click(przycisk("Anuluj"));
    expect(screen.getByRole("alertdialog")).toHaveTextContent("usunięte ćwiczenia i serie nie wrócą");
  });

  it("edycja zakończonego treningu ma Gotowe, bez Anuluj", async () => {
    render(<GymView data={zakonczony()} />);
    await userEvent.click(przycisk("Edytuj"));
    expect(screen.queryByRole("button", { name: "Anuluj" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Zapisz trening" })).toBeNull();
    await userEvent.click(przycisk("Gotowe"));
    expect(await screen.findByRole("button", { name: "Edytuj" })).toBeInTheDocument();
    expect(gym.saveGymLog).not.toHaveBeenCalled();

    // Zmieniony termin zapisuje się z dotychczasową trudnością i notatką
    await userEvent.click(przycisk("Edytuj"));
    fireEvent.change(screen.getByRole("textbox", { name: "Start" }), { target: { value: "14:30" } });
    await userEvent.click(przycisk("Gotowe"));
    await waitFor(() =>
      expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, { date: "2026-11-19", start: "14:30", durationMin: 54, difficulty: 7, note: "dobra energia", updateTemplate: false }),
    );
  });
});

describe("szkic po odświeżeniu karty", () => {
  const wartosci = () => ["Data", "Start", "Czas trwania"].map((n) => (screen.getByRole("textbox", { name: n }) as HTMLInputElement).value);
  const wpisz = (name: string, value: string) => fireEvent.change(screen.getByRole("textbox", { name }), { target: { value } });

  it("data, start, czas, trudność i notatka wracają, a po zapisie znikają", async () => {
    const dane = szkic();
    const { unmount } = render(<GymView data={dane} />);
    wpisz("Data", "17.11.2026");
    wpisz("Start", "18:30");
    wpisz("Czas trwania", "1:20");
    const zapis = await otworzZapis();
    fireEvent.change(zapis.getByRole("textbox"), { target: { value: "ciężko, ale poszło" } });
    unmount();

    render(<GymView data={dane} />);
    await waitFor(() => expect(wartosci()).toEqual(["17.11.2026", "18:30", "1:20"]));
    const drugi = await otworzZapis();
    expect((drugi.getByRole("textbox") as HTMLTextAreaElement).value).toBe("ciężko, ale poszło");
    expect(sessionStorage).toHaveLength(1);
    gym.saveGymLog.mockResolvedValue({ ok: true });
    await userEvent.click(drugi.getByRole("button", { name: /Zapisz trening/ }));
    expect(gym.saveGymLog).toHaveBeenCalledWith(SESSION, expect.objectContaining({ date: "2026-11-17", start: "18:30", durationMin: 80, note: "ciężko, ale poszło" }));
    await waitFor(() => expect(sessionStorage).toHaveLength(0));
  });

  it("nie wraca do treningu zapisanego w międzyczasie gdzie indziej", async () => {
    const { unmount } = render(<GymView data={szkic()} />);
    wpisz("Start", "18:30");
    unmount();
    const dane = zakonczony();
    render(<GymView data={dane} />);
    await userEvent.click(przycisk("Edytuj"));
    await new Promise((ok) => setTimeout(ok, 20));
    expect(wartosci()[1]).toBe(dane.session.start_local.slice(11, 16));
  });
});
