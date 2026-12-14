import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { toast, akcje } = vi.hoisted(() => ({
  toast: Object.assign(vi.fn(), { error: vi.fn(), dismiss: vi.fn() }),
  akcje: {
    updateSet: vi.fn(),
    addSet: vi.fn(),
    deleteSets: vi.fn(),
    addExercise: vi.fn(),
    moveExercise: vi.fn(),
    updateExercise: vi.fn(),
  },
}));
vi.mock("sonner", () => ({ toast }));
vi.mock("./actions", () => akcje);
const { updateSet, addSet, deleteSets, addExercise } = akcje;

import { daneTreningu, SESJA, seriaTreningu } from "./gym-test-data";
import type { WorkoutData } from "./load-sport";
import { POMPKI, WYCISKANIE } from "./sport-test-data";
import { useGymStore } from "./use-gym-store";

beforeEach(() => {
  vi.resetAllMocks();
  for (const a of Object.values(akcje)) a.mockResolvedValue({ ok: true });
});

const cofnij = () => act(async () => toast.mock.calls.at(-1)![1].action.onClick());
// Odpowiedź serwera, która czeka na wywołanie
function odroczona<T>() {
  let odpowiedz!: (v: T) => void;
  return { obietnica: new Promise<T>((r) => (odpowiedz = r)), odpowiedz: (v: T) => act(async () => odpowiedz(v)) };
}

const serieWyciskania = (r: { current: ReturnType<typeof useGymStore> }) =>
  r.current.exercises.find((e) => e.id === WYCISKANIE)?.sets ?? [];

describe("useGymStore", () => {
  it("ćwiczenia w kolejności pozycji z nazwami, liczniki i objętość", () => {
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    expect(result.current.exercises.map((e) => e.name)).toEqual([
      "Wyciskanie na ławce",
      "Pompki na poręczach",
    ]);
    expect(result.current.volume).toBe(1202.5);
    expect(result.current.doneCount).toBe(3);
    expect(result.current.totalCount).toBe(6);
  });

  it("ćwiczenie z masą ciała: objętość = (waga z profilu + dociążenie) × powt.", () => {
    const baza = daneTreningu();
    const d = daneTreningu({
      exercises: baza.exercises.map((e) =>
        e.id === POMPKI ? { ...e, bodyweight: true } : e,
      ),
      sets: baza.sets.map((s) =>
        s.id === "p1"
          ? { ...s, reps: 12 }
          : s.id === "p2"
            ? { ...s, reps: 10, weight_kg: 5 }
            : s,
      ),
    });
    const { result } = renderHook(() => useGymStore(d));
    expect(
      result.current.exercises.find((e) => e.id === POMPKI)?.bodyweight,
    ).toBe(true);
    expect(
      result.current.exercises.find((e) => e.id === WYCISKANIE)?.bodyweight,
    ).toBe(false);
    // 1202,5 (wyciskanie) + 72 × 12 + 77 × 10
    expect(result.current.volume).toBe(1202.5 + 864 + 770);
    // Bez wagi w profilu serie z masą ciała nie liczą się do objętości
    const bezWagi = { ...d, profile: { ...d.profile, weightKg: null } };
    const { result: r2 } = renderHook(() => useGymStore(bezWagi));
    expect(r2.current.volume).toBe(1202.5);
  });

  it("nowe ćwiczenie z biblioteki dodane na ekranie ma flagę masy ciała", () => {
    addExercise.mockReturnValue(new Promise(() => {}));
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => {
      void result.current.addExercise("Dipy");
    });
    expect(result.current.exercises.at(-1)).toMatchObject({
      name: "Dipy",
      bodyweight: true,
    });
  });

  it("szkic kg liczy się od razu, a zatwierdzenie wysyła liczbę", async () => {
    updateSet.mockResolvedValue({ ok: true });
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w1", "kg", "80"));
    expect(result.current.volume).toBe(1262.5);
    expect(result.current.drafts.get("w1")?.kg).toBe("80");
    await act(async () => result.current.commitSet("w1"));
    expect(updateSet).toHaveBeenCalledWith("w1", { weight_kg: 80 });
    expect(result.current.drafts.has("w1")).toBe(false);
    expect(serieWyciskania(result)[0].weight_kg).toBe(80);
  });

  it("niezmieniona wartość nie wysyła zapisu", async () => {
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w1", "reps", "6"));
    await act(async () => result.current.commitSet("w1"));
    expect(updateSet).not.toHaveBeenCalled();
  });

  it("nowe dane z serwera stają się bazą, a zmiany w toku zostają nałożone", async () => {
    let zakoncz!: (v: { ok: true }) => void;
    updateSet.mockReturnValue(new Promise((r) => (zakoncz = r)));
    let dane: WorkoutData = daneTreningu();
    const { result, rerender } = renderHook(() => useGymStore(dane));
    act(() => {
      result.current.copyPrevious("w4", daneTreningu().sets[0], "wr");
    });
    expect(result.current.doneCount).toBe(4);

    // Serwer dorzucił serię (np. z innej karty)
    dane = daneTreningu({
      sets: [
        ...daneTreningu().sets,
        seriaTreningu("w5", SESJA, WYCISKANIE, 1, 5, 72.5, 3, true),
      ],
    });
    rerender();
    expect(result.current.totalCount).toBe(7);
    expect(result.current.doneCount).toBe(5);

    await act(async () => zakoncz({ ok: true }));
    // Zmiana potwierdzona po nowych danych zostaje nałożona (bez mignięcia starą wartością)…
    expect(result.current.doneCount).toBe(5);

    // …aż do następnych danych z serwera (odświeżenie po tej akcji już ją zawiera)
    const bezW4 = daneTreningu().sets.concat(
      seriaTreningu("w5", SESJA, WYCISKANIE, 1, 5, 72.5, 3, true),
    );
    dane = daneTreningu({ sets: bezW4 });
    rerender();
    expect(result.current.doneCount).toBe(4);
  });

  it("potwierdzona „+ Seria” po nowych danych nie dubluje serii z serwera", async () => {
    let zakoncz!: (v: { ok: true; id: string }) => void;
    addSet.mockReturnValue(new Promise((r) => (zakoncz = r)));
    let dane: WorkoutData = daneTreningu();
    const { result, rerender } = renderHook(() => useGymStore(dane));
    act(() => {
      void result.current.addSet(WYCISKANIE);
    });
    // Odświeżenie po akcji przychodzi przed jej wynikiem i ma już serię w5
    dane = daneTreningu({
      sets: [
        ...daneTreningu().sets,
        seriaTreningu("w5", SESJA, WYCISKANIE, 1, 5, 72.5, 4, false),
      ],
    });
    rerender();
    await act(async () => zakoncz({ ok: true, id: "w5" }));
    expect(serieWyciskania(result).map((s) => s.id)).toEqual([
      "w1",
      "w2",
      "w3",
      "w4",
      "w5",
    ]);
  });

  it("„+ Seria”: tymczasowa seria dostaje id z serwera", async () => {
    addSet.mockResolvedValue({ ok: true, id: "w5" });
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    let obietnica!: Promise<void>;
    act(() => {
      obietnica = result.current.addSet(WYCISKANIE);
    });
    const tymczasowa = serieWyciskania(result)[4];
    expect(tymczasowa.id.startsWith("tmp-")).toBe(true);
    expect(tymczasowa).toMatchObject({ weight_kg: null, reps: null, done: false });
    await act(async () => obietnica);
    expect(serieWyciskania(result)[4].id).toBe("w5");
  });

  it("seria tymczasowa nie wysyła zmian, dopóki nie ma id z serwera", () => {
    addSet.mockReturnValue(new Promise(() => {}));
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => {
      void result.current.addSet(WYCISKANIE);
    });
    const id = serieWyciskania(result)[4].id;
    act(() => {
      void result.current.commitSet(id, { reps: "5" });
      void result.current.deleteSet(id);
    });
    expect(updateSet).not.toHaveBeenCalled();
    expect(deleteSets).not.toHaveBeenCalled();
  });

  it("nowe ćwiczenie: 3 puste serie na końcu, po sukcesie z id ćwiczenia", async () => {
    addExercise.mockResolvedValue({ ok: true, id: "e-nowe" });
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    let obietnica!: Promise<void>;
    act(() => {
      obietnica = result.current.addExercise("Martwy ciąg");
    });
    const ostatnie = result.current.exercises.at(-1)!;
    expect(ostatnie.name).toBe("Martwy ciąg");
    expect(ostatnie.sets).toHaveLength(3);
    expect(
      ostatnie.sets.every((s) => s.weight_kg === null && s.reps === null),
    ).toBe(true);
    await act(async () => obietnica);
    expect(result.current.exercises.at(-1)).toMatchObject({
      id: "e-nowe",
      name: "Martwy ciąg",
    });
  });

  it("ćwiczenie dodane, gdy nowe dane już je zawierają, nie dubluje się", () => {
    addExercise.mockReturnValue(new Promise(() => {}));
    let dane: WorkoutData = daneTreningu();
    const { result, rerender } = renderHook(() => useGymStore(dane));
    act(() => {
      void result.current.addExercise("martwy ciąg");
    });
    dane = daneTreningu({
      exercises: [
        ...daneTreningu().exercises,
        {
          id: "e-nowe",
          user_id: "u1",
          name: "Martwy ciąg",
          muscle_group: "plecy",
          created_at: null,
          bodyweight: false,
          kind: null,
          equipment: null,
          note: null,
          rest_s: null,
          hidden: false,
        },
      ],
      sets: [
        ...daneTreningu().sets,
        seriaTreningu("m1", SESJA, "e-nowe", 3, 1, null, null, false),
      ],
    });
    rerender();
    expect(
      result.current.exercises.filter(
        (e) => e.name.toLowerCase() === "martwy ciąg",
      ),
    ).toHaveLength(1);
  });

  it("wyjątek akcji cofa usunięcie pustej serii i pokazuje toast", async () => {
    deleteSets.mockRejectedValue(new Error("sieć"));
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w4"));
    expect(serieWyciskania(result)).toHaveLength(4);
    expect(toast.error).toHaveBeenCalledWith("Nie udało się zapisać. Spróbuj ponownie.");
  });
});

describe("zapisy serii", () => {
  it("szybkie poprawki tej samej serii idą po kolei i zostaje ostatnia wartość", async () => {
    const pierwszy = odroczona<{ ok: true }>();
    updateSet.mockReturnValueOnce(pierwszy.obietnica);
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    for (const kg of ["80", "90", "80"]) {
      act(() => result.current.setDraft("w1", "kg", kg));
      await act(async () => void result.current.commitSet("w1"));
    }
    expect(updateSet).toHaveBeenCalledTimes(1);
    await pierwszy.odpowiedz({ ok: true });
    expect(updateSet.mock.calls).toEqual([
      ["w1", { weight_kg: 80 }],
      ["w1", { weight_kg: 90 }],
      ["w1", { weight_kg: 80 }],
    ]);
    expect(serieWyciskania(result)[0].weight_kg).toBe(80);
    expect(result.current.drafts.has("w1")).toBe(false);
  });

  it("flush wysyła niezatwierdzone pole i czeka na zapis w toku", async () => {
    const zapis = odroczona<{ ok: true }>();
    updateSet.mockReturnValue(zapis.obietnica);
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    const wynik = vi.fn();
    await act(async () => void result.current.flush().then(wynik));
    expect(updateSet).toHaveBeenCalledWith("w4", { reps: 5 });
    expect(wynik).not.toHaveBeenCalled();
    await zapis.odpowiedz({ ok: true });
    expect(wynik).toHaveBeenCalledWith(true);
  });

  it("zapis, który pada w trakcie czekania, daje false; tekst zostaje, a kolejny flush go dosyła", async () => {
    const zapis = odroczona<{ ok: false; message: string }>();
    updateSet.mockReturnValueOnce(zapis.obietnica);
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    await act(async () => void result.current.commitSet("w4"));
    const wynik = vi.fn();
    await act(async () => void result.current.flush().then(wynik));
    // Ta sama wartość jest już w drodze, więc flush nie wysyła jej drugi raz
    expect(updateSet).toHaveBeenCalledTimes(1);
    await zapis.odpowiedz({ ok: false, message: "x" });
    expect(wynik).toHaveBeenCalledWith(false);
    expect(result.current.drafts.get("w4")).toEqual({ reps: "5" });
    expect(result.current.failed.has("w4")).toBe(true);

    let drugi: boolean | undefined;
    await act(async () => void (drugi = await result.current.flush()));
    expect(drugi).toBe(true);
    expect(updateSet).toHaveBeenCalledTimes(2);
    expect(result.current.failed.has("w4")).toBe(false);
  });

  it("nieczytelna wartość zostaje w polu i wstrzymuje flush", async () => {
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "pięć"));
    await act(async () => void result.current.commitSet("w4"));
    expect(updateSet).not.toHaveBeenCalled();
    expect(result.current.isInvalid("w4", "reps")).toBe(true);
    let wynik: boolean | undefined;
    await act(async () => void (wynik = await result.current.flush()));
    expect(wynik).toBe(false);
  });

  it("czas ćwiczenia na dystans wysyła się razem z zapisanym dystansem", async () => {
    const baza = daneTreningu();
    const d = daneTreningu({ sets: baza.sets.map((s) => (s.id === "w4" ? { ...s, distance_km: 2.5, duration_s: 600 } : s)) });
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "time", ""));
    await act(async () => void result.current.commitSet("w4"));
    expect(updateSet).toHaveBeenCalledWith("w4", { duration_s: null, distance_km: 2.5 });
  });

  it("wyjście z ekranu i ukrycie karty wysyłają niezatwierdzone pole", async () => {
    const d = daneTreningu();
    const { result, unmount } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    const widok = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    widok.mockRestore();
    expect(updateSet).toHaveBeenLastCalledWith("w4", { reps: 5 });
    act(() => result.current.setDraft("w4", "reps", "6"));
    unmount();
    await act(async () => {});
    expect(updateSet).toHaveBeenLastCalledWith("w4", { reps: 6 });
  });

  it("powrót do starej wartości po błędzie też się wysyła, bo utracony zapis mógł dojść do bazy", async () => {
    updateSet.mockRejectedValueOnce(new Error("sieć"));
    akcje.updateExercise.mockRejectedValueOnce(new Error("sieć"));
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => {
      result.current.setDraft("w1", "kg", "80");
      result.current.setNote(WYCISKANIE, "łopatki");
    });
    await act(async () => void (await result.current.flush()));
    expect([...result.current.failed].sort()).toEqual([WYCISKANIE, "w1"].sort());
    act(() => {
      result.current.setDraft("w1", "kg", "70");
      result.current.setNote(WYCISKANIE, "");
    });
    await act(async () => {
      void result.current.commitSet("w1");
      void result.current.commitNote(WYCISKANIE);
    });
    expect(updateSet).toHaveBeenLastCalledWith("w1", { weight_kg: 70 });
    expect(akcje.updateExercise).toHaveBeenLastCalledWith(WYCISKANIE, { note: "" });
    expect(result.current.failed.size).toBe(0);
  });

  it("notatka po błędzie zostaje i flush ją dosyła", async () => {
    akcje.updateExercise.mockResolvedValueOnce({ ok: false, message: "x" });
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    act(() => result.current.setNote(WYCISKANIE, "łopatki"));
    await act(async () => void result.current.commitNote(WYCISKANIE));
    expect(result.current.failed.has(WYCISKANIE)).toBe(true);
    await act(async () => void (await result.current.flush()));
    expect(akcje.updateExercise).toHaveBeenCalledTimes(2);
    expect(result.current.noteOf(WYCISKANIE)).toBe("łopatki");
    expect(result.current.failed.size).toBe(0);
  });
});

describe("usuwanie i kolejność", () => {
  it("wpisana seria znika z Cofnij, a flush kończy usunięcie", async () => {
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w3"));
    expect(serieWyciskania(result).map((s) => s.id)).toEqual(["w1", "w2", "w4"]);
    expect(deleteSets).not.toHaveBeenCalled();
    await cofnij();
    expect(serieWyciskania(result)[2]).toMatchObject({ id: "w3", reps: 5 });

    await act(async () => result.current.deleteSet("w3"));
    await act(async () => void (await result.current.flush()));
    expect(deleteSets).toHaveBeenCalledWith(["w3"]);
  });

  // „Cofnij” w toaście o tej treści
  const cofnijToast = (tekst: RegExp) =>
    act(async () => toast.mock.calls.find(([t]) => tekst.test(t))![1].action.onClick());
  const dwieSerie = () => daneTreningu({ sets: daneTreningu().sets.filter((s) => ["w1", "w2", "p1", "p2"].includes(s.id)) });

  it("Cofnij jednej serii po usunięciu ostatniej: przywrócona zostaje, znika tylko druga", async () => {
    const d = dwieSerie();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w1"));
    await act(async () => result.current.deleteSet("w2"));
    expect(serieWyciskania(result)).toHaveLength(0);
    await cofnijToast(/^Usunięto serię 1/);
    act(() => result.current.setDraft("w1", "reps", "9"));
    let udany: boolean | undefined;
    await act(async () => void (udany = await result.current.flush()));
    expect(udany).toBe(true);
    expect(deleteSets.mock.calls).toEqual([[["w2"]]]);
    expect(updateSet).toHaveBeenCalledWith("w1", { reps: 9 });
    expect(serieWyciskania(result)).toMatchObject([{ id: "w1", weight_kg: 70, reps: 9 }]);
  });

  it("Cofnij serii po „Usuń z treningu” przywraca tylko ją", async () => {
    const d = dwieSerie();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.deleteSet("w1"));
    await act(async () => result.current.removeExercise(result.current.exercises[0]));
    await cofnijToast(/^Usunięto serię 1/);
    await act(async () => void (await result.current.flush()));
    expect(deleteSets.mock.calls).toEqual([[["w2"]]]);
    expect(serieWyciskania(result).map((s) => s.id)).toEqual(["w1"]);
  });

  it("ćwiczenie usunięte i dodane od razu: usunięcie idzie pierwsze, a ćwiczenie jest widoczne", async () => {
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    await act(async () => result.current.removeExercise(result.current.exercises[0]));
    await act(async () => result.current.addExercise("Wyciskanie na ławce"));
    expect(deleteSets.mock.invocationCallOrder[0]).toBeLessThan(addExercise.mock.invocationCallOrder[0]);
    expect(result.current.exercises.at(-1)).toMatchObject({ name: "Wyciskanie na ławce" });
    expect(result.current.exercises.at(-1)!.sets).toHaveLength(3);
  });

  it("Przesuń wyżej zmienia kolejność od razu, a błąd ją cofa", async () => {
    const d = daneTreningu();
    const { result } = renderHook(() => useGymStore(d));
    const nazwy = () => result.current.exercises.map((e) => e.id);
    await act(async () => result.current.moveUp(POMPKI));
    expect(akcje.moveExercise).toHaveBeenCalledWith(SESJA, POMPKI, WYCISKANIE);
    expect(nazwy()).toEqual([POMPKI, WYCISKANIE]);
    akcje.moveExercise.mockResolvedValue({ ok: false, message: "x" });
    await act(async () => result.current.moveUp(WYCISKANIE));
    expect(nazwy()).toEqual([POMPKI, WYCISKANIE]);
    expect(toast.error).toHaveBeenCalledWith("x");
  });

  it("zmiana całego treningu czeka na zapis w toku, a porzucony tekst nie wraca do bazy", async () => {
    const zapis = odroczona<{ ok: true }>();
    updateSet.mockReturnValueOnce(zapis.obietnica);
    const d = daneTreningu();
    const { result, unmount } = renderHook(() => useGymStore(d));
    act(() => result.current.setDraft("w4", "reps", "5"));
    await act(async () => void result.current.commitSet("w4"));
    act(() => result.current.setDraft("w3", "reps", "9"));
    const akcja = vi.fn().mockResolvedValue({ ok: true });
    let koniec!: Promise<unknown>;
    await act(async () => void (koniec = result.current.replaceAll(akcja).then(unmount)));
    expect(akcja).not.toHaveBeenCalled();
    await zapis.odpowiedz({ ok: true });
    await act(async () => void (await koniec));
    expect(akcja).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(updateSet).toHaveBeenCalledTimes(1);
  });
});
