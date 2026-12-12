"use client";

// Serie treningu siłowego po stronie klienta. Widok = serie z serwera, na nich zmiany czekające na odpowiedź akcji,
// a na wierzchu teksty pól. Tekst pola znika dopiero, gdy serwer zapisał jego wartość, więc błąd nigdy go nie gubi.
// Zapisy idą po kolei (jedna kolejka), a `flush` wysyła resztę i mówi, czy wszystko jest w bazie.
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { useDeferredDelete } from "@/features/calendar/use-deferred-delete";
import type { ActionResult } from "@/lib/action-result";
import {
  addExercise as addExerciseAction,
  addSet as addSetAction,
  deleteSet as deleteSetAction,
  moveExercise as moveExerciseAction,
  removeExercise as removeExerciseAction,
  updateExercise,
  updateSet,
  type SetPatch,
} from "./actions";
import { EXERCISE_LIBRARY } from "./library";
import type { WorkoutData } from "./load-sport";
import {
  formatDuration,
  formatKg,
  isBodyweightKind,
  kindOf,
  parseDuration,
  parseKgInput,
  parseKm,
  parseRepsInput,
  sessionVolume,
  setLabels,
  type ExerciseKind,
  type GymSetRow,
  type SetType,
} from "./model";

// bodyweight: ćwiczenie z masą ciała — kg serii to dociążenie (waga z profilu + kg)
export type GymExercise = {
  id: string;
  name: string;
  kind: ExerciseKind;
  bodyweight: boolean;
  sets: GymSetRow[];
};
export type DraftField = "kg" | "reps" | "time" | "km";
type Szkic = Partial<Record<DraftField, string>>;

// Czas serii: "1:30" albo same sekundy "45"
const czytajCzas = (tekst: string) => {
  const t = tekst.trim();
  if (t === "") return null;
  const s = /^\d{1,4}$/.test(t) ? Number(t) : parseDuration(t);
  return s === null || s < 1 || s > 86400 ? undefined : s;
};
const czytajKm = (tekst: string) => {
  if (tekst.trim() === "") return null;
  const km = parseKm(tekst);
  return km === null || km <= 0 || km > 300 ? undefined : km;
};

// Pole formularza → kolumna serii i czytnik (undefined = zły zapis)
const POLA = {
  kg: { kolumna: "weight_kg", czytaj: parseKgInput },
  reps: { kolumna: "reps", czytaj: parseRepsInput },
  time: { kolumna: "duration_s", czytaj: czytajCzas },
  km: { kolumna: "distance_km", czytaj: czytajKm },
} as const;

// Serie i ćwiczenia utworzone na ekranie, zanim serwer nada im id
const TYMCZASOWE = "tmp-";
export const isTempId = (id: string) => id.startsWith(TYMCZASOWE);

type Operacja =
  | { typ: "zmiana"; setId: string; patch: SetPatch }
  | { typ: "seria"; setId: string; exerciseId: string }
  | { typ: "usunSerie"; setId: string }
  | { typ: "usunCwiczenie"; exerciseId: string }
  | { typ: "przesun"; exerciseId: string; beforeId: string }
  | {
      typ: "cwiczenie";
      exerciseId: string;
      name: string;
      setIds: string[];
      sessionId: string;
    };

// zrodlo = dane serwera, przy których zmiana powstała (żeby nie wchłonąć jej drugi raz do nowej bazy);
// potwierdzona = serwer zapisał zmianę, ale w międzyczasie przyszły nowe dane — zmiana zostaje nałożona
// aż do kolejnych danych (odświeżenia po tej akcji), żeby ekran nie mignął starą wartością
type Zmiana = {
  id: number;
  op: Operacja;
  zrodlo: WorkoutData;
  potwierdzona: boolean;
};

type Baza = { sets: GymSetRow[]; names: Map<string, string> };

type Stan = {
  zrodlo: WorkoutData; // aktualne dane z serwera
  baza: Baza; // zrodlo + zmiany potwierdzone, zanim przyszły nowe dane
  oczekujace: Zmiana[];
  szkice: Map<string, Szkic>; // id serii → wpisany tekst pól, aż serwer go zapisze
  notatki: Map<string, string>; // id ćwiczenia → tekst notatki zmieniony na tym ekranie
  bledy: Set<string>; // id serii i ćwiczeń, których ostatni zapis się nie udał
};

// Usunięcie z „Cofnij”: całe ćwiczenie albo jedna seria (exerciseId = null). Ukrywamy serie po id, więc ćwiczenie
// dodane drugi raz (nowe serie) jest widoczne.
type Usuwane = { id: string; exerciseId: string | null; setIds: string[] };

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";

function bazaZ(data: WorkoutData): Baza {
  return {
    sets: data.sets,
    names: new Map(data.exercises.map((e) => [e.id, e.name])),
  };
}

// Nowa baza z jedną operacją (bez mutowania poprzedniej — React porównuje referencje)
function nalozOperacje(b: Baza, op: Operacja): Baza {
  switch (op.typ) {
    case "zmiana":
      return {
        ...b,
        sets: b.sets.map((s) =>
          s.id === op.setId ? { ...s, ...op.patch } : s,
        ),
      };
    case "seria": {
      // Pusta seria za ostatnią serią ćwiczenia
      let ostatnia: GymSetRow | null = null;
      for (const s of b.sets) {
        if (s.exercise_id !== op.exerciseId) continue;
        if (ostatnia === null || s.set_no > ostatnia.set_no) ostatnia = s;
      }
      // Nowe dane mogą już mieć tę serię (potwierdzona zmiana nałożona do kolejnych danych)
      if (ostatnia === null || b.sets.some((s) => s.id === op.setId)) return b;
      const nowa = {
        ...ostatnia,
        id: op.setId,
        set_no: ostatnia.set_no + 1,
        weight_kg: null,
        reps: null,
        duration_s: null,
        distance_km: null,
        set_type: "N",
        done: false,
      };
      return { ...b, sets: [...b.sets, nowa] };
    }
    case "usunSerie":
      return { ...b, sets: b.sets.filter((s) => s.id !== op.setId) };
    case "usunCwiczenie":
      return {
        ...b,
        sets: b.sets.filter((s) => s.exercise_id !== op.exerciseId),
      };
    case "przesun": {
      const kolejnosc = [...new Set([...b.sets].sort((x, y) => x.exercise_position - y.exercise_position).map((s) => s.exercise_id))].filter(
        (id) => id !== op.exerciseId,
      );
      const miejsce = kolejnosc.indexOf(op.beforeId);
      if (miejsce < 0) return b;
      kolejnosc.splice(miejsce, 0, op.exerciseId);
      return { ...b, sets: b.sets.map((s) => ({ ...s, exercise_position: kolejnosc.indexOf(s.exercise_id) + 1 })) };
    }
    case "cwiczenie": {
      // Nowe dane z serwera mogą już zawierać to ćwiczenie — wtedy go nie dublujemy
      const nazwa = op.name.toLowerCase();
      if (
        b.sets.some(
          (s) => (b.names.get(s.exercise_id) ?? "").toLowerCase() === nazwa,
        )
      )
        return b;
      const pozycja =
        Math.max(0, ...b.sets.map((s) => s.exercise_position)) + 1;
      const names = new Map(b.names);
      names.set(op.exerciseId, op.name);
      return {
        names,
        sets: [
          ...b.sets,
          ...op.setIds.map((id, i) => ({
            id,
            user_id: "",
            session_id: op.sessionId,
            exercise_id: op.exerciseId,
            exercise_position: pozycja,
            set_no: i + 1,
            weight_kg: null,
            reps: null,
            done: false,
            set_type: "N",
            duration_s: null,
            distance_km: null,
          })),
        ],
      };
    }
  }
}

export function useGymStore(data: WorkoutData) {
  const [stan, setStan] = useState<Stan>(() => ({
    zrodlo: data,
    baza: bazaZ(data),
    oczekujace: [],
    szkice: new Map(),
    notatki: new Map(),
    bledy: new Set(),
  }));
  const licznik = useRef(0);
  // Koniec kolejki zapisów i zapisy, na które czeka flush (true = udany)
  const kolejka = useRef<Promise<unknown>>(Promise.resolve());
  const wToku = useRef(new Set<Promise<boolean>>());
  // Ostatnia wysłana i niepotwierdzona wartość serii albo notatki (po id), żeby nie wysyłać jej drugi raz
  const wyslane = useRef(new Map<string, string>());
  // Ostatnio zapisana notatka ćwiczenia: dane z serwera mogą przyjść później
  const zapisaneNotatki = useRef(new Map<string, string>());
  const sessionId = data.session.id;

  // Nowe dane z serwera (inna tożsamość obiektu) stają się bazą — Next 16 (Activity) trzyma ukrytą
  // trasę w pamięci i nie montuje jej od nowa. Zmiany w toku i szkice pól zostają nałożone na nową bazę;
  // zmiany już potwierdzone przepadają (razem ze starą bazą albo z listy), bo nowe dane przyszły po ich zapisie.
  let biezacy = stan;
  if (stan.zrodlo !== data) {
    biezacy = {
      ...stan,
      zrodlo: data,
      baza: bazaZ(data),
      oczekujace: stan.oczekujace.filter((z) => !z.potwierdzona),
    };
    setStan(biezacy);
  }

  const odroczone = useDeferredDelete<Usuwane>({
    delayMs: 6000,
    commit: ({ id, exerciseId }) =>
      exerciseId === null
        ? wykonaj({ typ: "usunSerie", setId: id }, () => deleteSetAction(id))
        : wykonaj({ typ: "usunCwiczenie", exerciseId }, () => removeExerciseAction(sessionId, exerciseId)),
  });
  const ukryte = new Set(odroczone.hidden.flatMap((j) => j.setIds));

  // Serie po zmianach w toku (bez szkiców) — to porównujemy przy zatwierdzaniu pól
  const poZmianach = biezacy.oczekujace.reduce(
    (b, z) => nalozOperacje(b, z.op),
    biezacy.baza,
  );
  // Serie widoczne: szkice, które dają się odczytać, liczą się od razu. O „zrobionej” decyduje wynik, jak na serwerze.
  const sets = poZmianach.sets.flatMap((s) => {
    if (ukryte.has(s.id)) return [];
    const wynik = { ...s };
    for (const [pole, tekst] of Object.entries(biezacy.szkice.get(s.id) ?? {}) as [DraftField, string][]) {
      const wartosc = POLA[pole].czytaj(tekst);
      if (wartosc !== undefined) wynik[POLA[pole].kolumna] = wartosc;
    }
    return [{ ...wynik, done: [wynik.reps, wynik.duration_s, wynik.distance_km].some((w) => w !== null && w > 0) }];
  });
  const wpisana = (s: GymSetRow) =>
    [s.weight_kg, s.reps, s.duration_s, s.distance_km].some((w) => w !== null) ||
    Object.values(biezacy.szkice.get(s.id) ?? {}).some((t) => t.trim() !== "");

  // Ćwiczenia w kolejności pozycji, serie po numerze
  const posortowane = [...sets].sort((a, b) =>
    a.exercise_position !== b.exercise_position
      ? a.exercise_position - b.exercise_position
      : a.set_no - b.set_no,
  );
  // Ćwiczenia z masą ciała: flaga z danych serwera (po id, a dla ćwiczenia dodanego na ekranie
  // po nazwie); nowe ćwiczenie, którego serwer jeszcze nie zwrócił, bierze flagę z biblioteki
  const bodyweightIds = new Set<string>();
  const exercises: GymExercise[] = [];
  for (const s of posortowane) {
    let cwiczenie = exercises.find((e) => e.id === s.exercise_id);
    if (!cwiczenie) {
      const name = poZmianach.names.get(s.exercise_id) ?? "";
      const zBazy =
        data.exercises.find((e) => e.id === s.exercise_id) ??
        data.exercises.find((e) => e.name.toLowerCase() === name.toLowerCase());
      const zBiblioteki = EXERCISE_LIBRARY.find(
        (l) => l.name.toLowerCase() === name.toLowerCase(),
      );
      const kind: ExerciseKind = zBazy
        ? kindOf(zBazy)
        : (zBiblioteki?.kind ?? "wr");
      const bodyweight = isBodyweightKind(kind);
      if (bodyweight) bodyweightIds.add(s.exercise_id);
      cwiczenie = { id: s.exercise_id, name, kind, bodyweight, sets: [] };
      exercises.push(cwiczenie);
    }
    cwiczenie.sets.push(s);
  }

  // Zapisy jeden po drugim: przy szybkich poprawkach tej samej serii w bazie zostaje ostatnia wartość
  function wKolejce<T extends { ok: boolean }>(akcja: () => Promise<T>) {
    const praca = kolejka.current.then(akcja).catch(() => ({ ok: false as const, message: BLAD_ZAPISU }));
    kolejka.current = praca;
    const udany = praca.then((w) => w.ok);
    wToku.current.add(udany);
    void udany.finally(() => wToku.current.delete(udany));
    return praca;
  }

  // Zmiana widoczna od razu; sukces wchodzi do bazy (o ile baza pochodzi z tych samych danych serwera), błąd ją cofa.
  // `potwierdzona` podmienia tymczasowe id na id z serwera.
  async function wykonaj(
    op: Operacja,
    wyslij: () => Promise<ActionResult>,
    potwierdzona: (wynik: ActionResult) => Operacja = () => op,
  ): Promise<ActionResult> {
    const id = ++licznik.current;
    const zrodlo = data;
    setStan((s) => ({ ...s, oczekujace: [...s.oczekujace, { id, op, zrodlo, potwierdzona: false }] }));
    const wynik = await wKolejce(wyslij);
    setStan((s) => {
      const reszta = s.oczekujace.filter((o) => o.id !== id);
      if (!wynik.ok) return { ...s, oczekujace: reszta };
      // Sukces przy tych samych danych serwera: zmiana wchodzi do bazy
      if (s.zrodlo === zrodlo) return { ...s, baza: nalozOperacje(s.baza, potwierdzona(wynik)), oczekujace: reszta };
      // Sukces po nowych danych: zostaje nałożona (z id z serwera) do następnych danych
      return { ...s, oczekujace: s.oczekujace.map((o) => (o.id === id ? { ...o, op: potwierdzona(wynik), potwierdzona: true } : o)) };
    });
    return wynik;
  }
  // Jak wyżej, z toastem po błędzie (zmiany bez własnego miejsca na komunikat)
  async function wykonajZToastem(...args: Parameters<typeof wykonaj>) {
    const wynik = await wykonaj(...args);
    if (!wynik.ok) toast.error(wynik.message);
  }

  // Wpisywanie w pole (bez zapisu)
  function setDraft(setId: string, field: DraftField, text: string) {
    setStan((s) => ({ ...s, szkice: new Map(s.szkice).set(setId, { ...s.szkice.get(setId), [field]: text }) }));
  }

  // Wyjście z pola, Enter, „Ponów” i flush: wszystkie czytelne pola serii naraz. Nieczytelny tekst zostaje w polu.
  async function commitSet(setId: string, szkic: Szkic = biezacy.szkice.get(setId) ?? {}) {
    const seria = poZmianach.sets.find((s) => s.id === setId);
    const patch: SetPatch = {};
    for (const [pole, tekst] of Object.entries(szkic) as [DraftField, string][]) {
      const wartosc = POLA[pole].czytaj(tekst);
      if (wartosc !== undefined) patch[POLA[pole].kolumna] = wartosc;
    }
    if (!seria || isTempId(setId) || Object.keys(patch).length === 0) return;

    // Teksty już zapisane w bazie są zbędne; zmieniony w międzyczasie zostaje
    const zapisane = (s: Stan): Stan => {
      const szkice = new Map(s.szkice);
      const reszta = Object.fromEntries(
        Object.entries(s.szkice.get(setId) ?? {}).filter(([pole, tekst]) => {
          const { kolumna, czytaj } = POLA[pole as DraftField];
          return !(kolumna in patch) || czytaj(tekst) !== patch[kolumna];
        }),
      );
      if (Object.keys(reszta).length > 0) szkice.set(setId, reszta);
      else szkice.delete(setId);
      const bledy = new Set(s.bledy);
      bledy.delete(setId);
      return { ...s, szkice, bledy };
    };
    const wysylana = wyslane.current.get(setId);
    if (wysylana === undefined && Object.entries(patch).every(([k, w]) => w === seria[k as "reps"])) {
      setStan(zapisane);
      return;
    }
    // Serwer ocenia serię po czasie i dystansie naraz
    if (patch.distance_km === undefined && patch.duration_s !== undefined && seria.distance_km !== null) patch.distance_km = seria.distance_km;
    if (patch.duration_s === undefined && patch.distance_km !== undefined && seria.duration_s !== null) patch.duration_s = seria.duration_s;
    const klucz = JSON.stringify(patch);
    if (wysylana === klucz) return;
    wyslane.current.set(setId, klucz);

    const wynik = await wykonaj({ typ: "zmiana", setId, patch }, () => updateSet(setId, patch));
    if (wyslane.current.get(setId) === klucz) wyslane.current.delete(setId);
    setStan((s) => (wynik.ok ? zapisane(s) : { ...s, bledy: new Set(s.bledy).add(setId) }));
  }

  // „Poprzednio”: wartości trafiają w pola i zapisują się jak wpisane ręcznie
  function copyPrevious(setId: string, p: GymSetRow, kind: ExerciseKind) {
    const liczba = (n: number | null) => (n === null ? "" : formatKg(n));
    const czas = p.duration_s === null ? "" : formatDuration(p.duration_s);
    const szkic: Szkic = {
      ...biezacy.szkice.get(setId),
      ...(kind === "dur"
        ? { time: czas }
        : kind === "dist"
          ? { km: liczba(p.distance_km), time: czas }
          : { ...(kind !== "bw" && { kg: liczba(p.weight_kg) }), reps: liczba(p.reps) }),
    };
    setStan((s) => ({ ...s, szkice: new Map(s.szkice).set(setId, szkic) }));
    void commitSet(setId, szkic);
  }

  const setType = (setId: string, set_type: SetType) =>
    wykonajZToastem({ typ: "zmiana", setId, patch: { set_type } }, () => updateSet(setId, { set_type }));

  const noteOf = (exerciseId: string) => biezacy.notatki.get(exerciseId) ?? data.exercises.find((e) => e.id === exerciseId)?.note ?? "";
  const setNote = (exerciseId: string, text: string) =>
    setStan((s) => ({ ...s, notatki: new Map(s.notatki).set(exerciseId, text) }));
  async function commitNote(exerciseId: string) {
    const note = biezacy.notatki.get(exerciseId);
    const zapisana = zapisaneNotatki.current.get(exerciseId) ?? data.exercises.find((e) => e.id === exerciseId)?.note ?? "";
    const wysylana = wyslane.current.get(exerciseId);
    if (note === undefined || wysylana === note) return;
    if (wysylana === undefined && note === zapisana) {
      // Wrócił zapisany tekst: nie ma czego ponawiać
      if (biezacy.bledy.has(exerciseId)) setStan((s) => ({ ...s, bledy: new Set([...s.bledy].filter((id) => id !== exerciseId)) }));
      return;
    }
    wyslane.current.set(exerciseId, note);
    const wynik = await wKolejce(() => updateExercise(exerciseId, { note }));
    if (wyslane.current.get(exerciseId) === note) wyslane.current.delete(exerciseId);
    if (wynik.ok) zapisaneNotatki.current.set(exerciseId, note);
    setStan((s) => {
      const bledy = new Set(s.bledy);
      if (wynik.ok) bledy.delete(exerciseId);
      else bledy.add(exerciseId);
      return { ...s, bledy };
    });
  }

  async function addSet(exerciseId: string) {
    const op: Operacja = { typ: "seria", setId: `${TYMCZASOWE}${++licznik.current}`, exerciseId };
    await wykonajZToastem(
      op,
      () => addSetAction(sessionId, exerciseId),
      (wynik) => (wynik.ok && wynik.id ? { ...op, setId: wynik.id } : op),
    );
  }

  function removeExercise({ id, name, sets: serie }: GymExercise) {
    odroczone.schedule({ id: `${id}:${++licznik.current}`, exerciseId: id, setIds: serie.map((s) => s.id) }, `Usunięto „${name}” z treningu`);
  }

  // Pusta seria znika od razu, wpisana z „Cofnij”. Ćwiczenie bez serii nie istnieje, więc ostatnia seria usuwa je całe.
  function deleteSet(setId: string) {
    const cwiczenie = exercises.find((e) => e.sets.some((s) => s.id === setId));
    const nr = cwiczenie?.sets.findIndex((s) => s.id === setId) ?? -1;
    if (!cwiczenie || isTempId(setId)) return;
    if (cwiczenie.sets.length === 1) removeExercise(cwiczenie);
    else if (wpisana(cwiczenie.sets[nr]))
      odroczone.schedule({ id: setId, exerciseId: null, setIds: [setId] }, `Usunięto serię ${setLabels(cwiczenie.sets)[nr]} · ${cwiczenie.name}`);
    else void wykonajZToastem({ typ: "usunSerie", setId }, () => deleteSetAction(setId));
  }

  async function moveUp(exerciseId: string) {
    const beforeId = exercises[exercises.findIndex((e) => e.id === exerciseId) - 1]?.id;
    if (beforeId) await wykonajZToastem({ typ: "przesun", exerciseId, beforeId }, () => moveExerciseAction(sessionId, exerciseId, beforeId));
  }

  // Nowe ćwiczenie z 3 pustymi seriami; id serii przyjdą z odświeżeniem danych serwera
  async function addExercise(name: string) {
    // Usunięte przed chwilą i dodane znowu: najpierw kończymy usunięcie, bo inaczej zabrałoby też nowe serie
    const usuwane = odroczone.hidden.some((j) => j.exerciseId && biezacy.baza.names.get(j.exerciseId)?.toLowerCase() === name.toLowerCase());
    if (usuwane && !(await odroczone.flush())) return;
    const n = ++licznik.current;
    const op: Operacja = {
      typ: "cwiczenie",
      exerciseId: `${TYMCZASOWE}${n}`,
      name,
      setIds: [1, 2, 3].map((nr) => `${TYMCZASOWE}${n}-${nr}`),
      sessionId,
    };
    await wykonajZToastem(
      op,
      () => addExerciseAction(sessionId, name),
      (wynik) => (wynik.ok && wynik.id ? { ...op, exerciseId: wynik.id } : op),
    );
  }

  // Wszystko, co wpisane, a niewysłane (widoczne serie i notatki)
  function sendDrafts() {
    for (const s of sets) if (biezacy.szkice.has(s.id)) void commitSet(s.id);
    for (const e of exercises) void commitNote(e.id);
  }
  const wyslijSzkice = useRef(sendDrafts);
  useEffect(() => {
    wyslijSzkice.current = sendDrafts;
  });
  // Ukrycie karty, zamknięcie i przejście na inny ekran bez wyjścia z pola: wysyłamy, co się da
  useEffect(() => {
    const wyslij = () => wyslijSzkice.current();
    const poUkryciu = () => document.visibilityState === "hidden" && wyslij();
    window.addEventListener("pagehide", wyslij);
    document.addEventListener("visibilitychange", poUkryciu);
    return () => {
      window.removeEventListener("pagehide", wyslij);
      document.removeEventListener("visibilitychange", poUkryciu);
      wyslij();
    };
  }, []);

  // Wysyła niewysłane pola i odroczone usunięcia i czeka na wszystkie zapisy w toku. false = coś się nie zapisało
  // albo w polu jest nieczytelna wartość; teksty zostają w polach.
  async function flush(): Promise<boolean> {
    sendDrafts();
    const usuniecia = odroczone.flush();
    // Lista przed pierwszym await: zapis, który padnie w trakcie czekania, znika z wToku
    const wyniki = await Promise.all([usuniecia, ...wToku.current]);
    return wyniki.every(Boolean) && !sets.some((s) => isInvalid(s.id));
  }

  // Zmiana całego treningu (inny szablon, anulowanie): po zapisach w toku. Niewysłane pola przepadają dopiero po sukcesie.
  async function replaceAll(akcja: () => Promise<ActionResult>): Promise<ActionResult> {
    await odroczone.flush();
    const wynik = await wKolejce(akcja);
    if (wynik.ok) {
      setStan((s) => ({ ...s, szkice: new Map(), bledy: new Set() }));
      // Ekran może zniknąć, zanim się przerysuje: porzucone teksty nie mogą wtedy wrócić do bazy
      wyslijSzkice.current = () => {};
    }
    return wynik;
  }

  const isInvalid = (setId: string, field?: DraftField) =>
    Object.entries(biezacy.szkice.get(setId) ?? {}).some(
      ([pole, tekst]) => (!field || pole === field) && POLA[pole as DraftField].czytaj(tekst) === undefined,
    );

  return {
    exercises,
    drafts: biezacy.szkice,
    failed: biezacy.bledy,
    volume: sessionVolume(sets, bodyweightIds, data.profile.weightKg),
    doneCount: sets.filter((s) => s.done).length,
    totalCount: sets.length,
    // Serie z czymkolwiek w polach (także sam ciężar), które przepadną przy odrzuceniu
    filledCount: sets.filter(wpisana).length,
    isInvalid,
    setDraft,
    commitSet,
    copyPrevious,
    setType,
    noteOf,
    setNote,
    commitNote,
    addSet,
    deleteSet,
    moveUp,
    removeExercise,
    addExercise,
    flush,
    replaceAll,
  };
}

export type GymStore = ReturnType<typeof useGymStore>;
