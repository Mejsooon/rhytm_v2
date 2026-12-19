import { describe, expect, it } from "vitest";

import { isRequest, mentions, requestedKinds } from "./request";

// Tuesday
const TODAY = "2026-11-17";

describe("isRequest: commands", () => {
  it.each([
    "Przesuń czwartkowy bieg na jutro na 7:30",
    "przesun silownie na 16",
    "Przenieś siłownię na piątek",
    "przełóż bieg na sobotę, bo nie mam czasu",
    "Odłóż spotkanie na jutro.",
    "Dodaj blok nauka jutro o 18",
    "wstaw mi spacer o 17:00",
    "Wpisz dentystę na piątek na 9:00",
    "Zaplanuj bieg 8 km na sobotę o 9",
    "skróć siłownię do 45 minut",
    "Wydłuż naukę o 30 min",
    "przedłuż blok do 18",
    "Zmień dystans biegu na 8 km",
    "ustaw termin zadania na 20.12",
    "Usuń jutrzejsze rozciąganie",
    "skasuj ten blok",
    "wykreśl fryzjera",
    "Odhacz medytację",
    "oznacz zadanie jako zrobione",
    "wstrzymaj nawyk",
    "Cofnij odhaczenie medytacji",
    "Możesz przesunąć siłownię na 16?",
    "Czy możesz mi jutro przesunąć bieg na 8?",
    "mogłabyś przenieść siłownię na piątek",
    "Czy mógłbyś dodać blok jutro o 18?",
    "Przesuniesz mi siłownię na 16?",
    "czy przesuniesz bieg na jutro?",
    "Chcę przesunąć siłownię na 16",
    "chciałabym jutrzejszy bieg regeneracyjny przesunąć na 18",
    "Proszę przesunąć bieg na jutro",
    "Przesuń siłownię na 16, ok?",
    "Nie, przesuń na 17",
    "O której mam siłownię? Przesuń ją na 16.",
    "Przesuń siłownię z czw. na pt.",
    "Zmień nawyk na co drugi dzień",
    "Dzięki! Przesuń jeszcze siłownię na 16",
  ])("%s", (question) => {
    expect(isRequest(question, false)).toBe(true);
  });
});

describe("isRequest: no command", () => {
  it.each([
    "",
    "Co mogę przesunąć?",
    "Co możesz przesunąć?",
    "Czy powinienem przesunąć siłownię?",
    "czy powinnam przesunąć siłownię na 16?",
    "Czy warto przesunąć bieg na jutro?",
    "Czy lepiej przesunąć bieg na jutro?",
    "Czy mam przesunąć bieg?",
    "Czy mogę przesunąć siłownię na 16?",
    "Kiedy najlepiej przenieść siłownię?",
    "Kiedy przesuniesz siłownię?",
    "Co przesuniesz, jeśli jutro pada?",
    "Jak przesunąć blok na jutro?",
    "Możesz mi doradzić, czy przesunąć siłownię?",
    "Możesz sprawdzić, kiedy przesunąć bieg?",
    "Zaproponuj, co przesunąć na jutro",
    "Powiedz mi, co byś przesunął",
    "Czy przesunąłem wczoraj siłownię?",
    "Przesunęłam siłownię na 16",
    "czy przesunęłaś siłownię na 16?",
    "Nie przesuwaj siłowni na 16",
    "nie chcę przesuwać biegu",
    "Nie chcę przesunąć siłowni na 16",
    "Nie dodawaj niczego",
    "Nie ruszaj siłowni, przesuń bieg",
    "Proszę, nie usuwaj tego",
    "Jeśli jutro pada, przesuń bieg na sobotę",
    "Może przesuń siłownię na 16",
    "Przesuń siłownię na 16 albo 17",
    "Przesuń siłownię na 16?",
    "Nie wiem, czy chcę przesunąć siłownię",
    "Zastanawiam się, czy przesunąć bieg",
    "Co to jest blok „Przesuń meble na 16”?",
    "Jutro mam „Usuń stare pliki”",
    "Ile trwa \"Dodaj blok o 18\"",
    "W planie jest „Przenieś wszystko na jutro",
    "Trener napisał: przesuń bieg na jutro",
    "Mówiłeś, że przesuniesz siłownię na 16",
    "Jak mi idzie realizacja planu?",
    "Siłownia w piątek na 16",
    "I siłownię w piątek na 16",
    "muszę jutro iść na siłownię o 16",
    "Pokaż, jak przesunąć blok",
    "Przesuń siłownię na 16. Albo nie, zostaw.",
    "Przesuń siłownię na 16, jednak nie",
    "Wczoraj pisałem przesuń siłownię na 16 i nic",
    "Chyba przesunę siłownię na 16",
    "Da się przesunąć siłownię na 16?",
    "A gdyby tak przesunąć siłownię na 16?",
    "Anuluj: przesuń siłownię na 16",
  ])("%s", (question) => {
    expect(isRequest(question, false)).toBe(false);
  });

  it("does not read the name of a thing as a command", () => {
    const names = ["Przenieś meble", "Usuń stare pliki"];
    expect(isRequest("Jutro mam przenieś meble o 10", false, names)).toBe(false);
    expect(isRequest("Usuń przenieś meble", false, names)).toBe(true);
    expect(isRequest("Nie chcę przesunąć siłowni", false, ["Nie", "Siłownia"])).toBe(false);
    expect([...requestedKinds("Przesuń usuń stare pliki na jutro", false, names)]).not.toContain("delete_block");
  });
});

describe("isRequest: after a card", () => {
  it.each(["I siłownię w piątek na 16", "a siłownię na 16", "na 17", "siłownię też na jutro", "siłownię w piątek na 16", "a bieg na sobotę, ok?"])("%s", (question) => {
    expect(isRequest(question, true)).toBe(true);
    expect(isRequest(question, false)).toBe(false);
  });

  it.each([
    "dzięki",
    "super",
    "a co w piątek o 16?",
    "i siłownia w piątek na 16?",
    "a jutro mam egzamin o 8",
    "jutro o 8 idę do pracy",
    "nie, w piątek nie",
    "a czy w piątek mam wolne",
    "a kiedy na 16",
    "w piątek byłem na siłowni",
    "i w ogóle to chyba na 16 lepiej",
    "a w piątek to zwykle wracam późno z pracy, jem obiad i dopiero potem ruszam na miasto na 18",
  ])("%s", (question) => {
    expect(isRequest(question, true)).toBe(false);
  });
});

describe("requestedKinds", () => {
  it.each([
    ["Przesuń siłownię na 16", ["move_block", "move_workout"], ["delete_block", "check_habit", "add_block", "resize_block"]],
    ["Dodaj zadanie kupić bilety", ["add_task", "add_block", "plan_run"], ["delete_block", "complete_task", "move_block"]],
    ["Odhacz medytację", ["check_habit", "complete_task"], ["uncheck_habit", "move_block"]],
    ["Skróć naukę o 30 minut", ["resize_block", "change_distance"], ["move_block", "pause_habit"]],
    ["Zmień bieg na 8 km", ["change_distance", "move_workout"], ["delete_block", "add_task"]],
  ] as const)("%s", (question, yes, no) => {
    const kinds = requestedKinds(question, false);
    for (const kind of yes) expect(kinds).toContain(kind);
    for (const kind of no) expect(kinds).not.toContain(kind);
  });
});

describe("mentions", () => {
  const list = (s: Set<unknown>) => [...s].sort();
  const dates = (q: string, today = TODAY) => {
    const d = mentions(q, today).dates;
    return { from: list(d.from), any: list(d.any), to: list(d.to), vague: d.vague };
  };
  const times = (q: string) => {
    const t = mentions(q, TODAY).times;
    return { from: list(t.from), any: list(t.any), to: list(t.to), vague: t.vague };
  };

  it("separates the current day from the new one", () => {
    expect(dates("Przesuń czwartkowy bieg na jutro")).toEqual({ from: ["2026-11-19"], any: [], to: ["2026-11-18"], vague: false });
    expect(dates("przenieś siłownię z piątku na niedzielę")).toEqual({ from: ["2026-11-20"], any: [], to: ["2026-11-22"], vague: false });
    expect(dates("jutrzejsze rozciąganie")).toMatchObject({ from: ["2026-11-18"] });
    expect(dates("siłownię w piątek na 16")).toMatchObject({ any: ["2026-11-20"], to: [] });
  });

  it("reads dates, also in the next year", () => {
    expect(dates("termin na 20.12")).toMatchObject({ to: ["2026-12-20"] });
    expect(dates("termin na 5 stycznia")).toMatchObject({ to: ["2027-01-05"] });
    expect(dates("termin do 20.12.2026")).toMatchObject({ to: ["2026-12-20"] });
    expect(dates("przesuń o 10 na pojutrze")).toMatchObject({ to: ["2026-11-19"] });
    expect(dates("za tydzień")).toMatchObject({ to: ["2026-11-24"] });
    expect(dates("za 3 dni")).toMatchObject({ to: ["2026-11-20"] });
    expect(dates("na 31.02")).toMatchObject({ to: [], vague: true });
  });

  it("does not guess which week", () => {
    expect(dates("we wtorek")).toMatchObject({ any: ["2026-11-17", "2026-11-24"], vague: true });
    expect(dates("wtorkowy bieg")).toMatchObject({ from: ["2026-11-17", "2026-11-24"], vague: false });
    expect(dates("w przyszły piątek").vague).toBe(true);
    expect(dates("za tydzień w piątek").vague).toBe(true);
  });

  it("counts days across a DST change", () => {
    expect(dates("na jutro", "2027-03-27")).toMatchObject({ to: ["2027-03-28"] });
    expect(dates("na poniedziałek", "2026-10-24")).toMatchObject({ to: ["2026-10-26"] });
  });

  it("reads times", () => {
    expect(times("na 7:30")).toMatchObject({ to: [450], any: [] });
    expect(times("na 7.30")).toMatchObject({ to: [450] });
    expect(times("o 16")).toMatchObject({ any: [960] });
    expect(times("o godz. 16")).toMatchObject({ any: [960] });
    expect(times("na godzinę 16:00")).toMatchObject({ to: [960] });
    expect(times("z 17 na 16")).toMatchObject({ from: [1020], to: [960] });
    expect(times("o siódmej")).toMatchObject({ any: [420] });
    expect(times("na osiemnastą")).toMatchObject({ to: [1080] });
    expect(times("w południe")).toMatchObject({ any: [720] });
    expect(times("na 8 wieczorem")).toMatchObject({ to: [1200] });
    expect(times("jutro o 0:30")).toMatchObject({ any: [30] });
  });

  it("does not guess a time", () => {
    for (const q of ["o 4", "na 4:15", "po 18", "przed 12", "o północy", "na 24", "na siódmą trzydzieści", "na 25"]) expect(times(q), q).toMatchObject({ any: [], to: [], vague: true });
    for (const q of ["na wieczór", "wpół do ósmej", "8 km", "o 30 minut", "4 razy w tygodniu", "o 2 godziny"]) expect(times(q), q).toMatchObject({ any: [], to: [] });
    expect(times("na 4 rano")).toMatchObject({ to: [240] });
    expect(times("na 4 po południu")).toMatchObject({ to: [960] });
  });

  it("reads an end, lengths and distances", () => {
    expect(mentions("jutro od 16 do 18", TODAY)).toMatchObject({ ends: new Set([1080]) });
    expect(times("jutro od 16 do 18")).toMatchObject({ any: [960] });
    expect(mentions("jutro 16–18", TODAY)).toMatchObject({ ends: new Set([1080]) });
    expect(mentions("skróć o 30 minut", TODAY).minutes).toEqual({ by: new Set([30]), to: new Set() });
    expect(mentions("skróć do 45 min", TODAY).minutes).toEqual({ by: new Set(), to: new Set([45]) });
    expect(mentions("na pół godziny", TODAY).minutes.to).toEqual(new Set([30]));
    expect(mentions("o godzinę", TODAY).minutes.by).toEqual(new Set([60]));
    expect(mentions("na 1,5 h", TODAY).minutes.to).toEqual(new Set([90]));
    expect(mentions("na 1 h 20 min", TODAY).minutes.to).toEqual(new Set([80]));
    expect(mentions("bieg 8,5 km o 9", TODAY).km).toEqual({ by: new Set(), to: new Set([8.5]) });
    expect(mentions("wydłuż o 2 km", TODAY).km.by).toEqual(new Set([2]));
  });

  it("reads days of the week and counts for habits", () => {
    expect(mentions("w poniedziałki, środy i pt", TODAY).weekdays).toEqual(new Set([1, 3, 5]));
    expect(mentions("codziennie", TODAY).weekdays.size).toBe(7);
    expect(mentions("w dni robocze", TODAY).weekdays.size).toBe(5);
    expect(mentions("cztery razy w tygodniu", TODAY).numbers).toContain(4);
    expect(mentions("4x w tygodniu", TODAY).numbers).toContain(4);
  });

  it("knows more than one day from one", () => {
    for (const q of ["w piątki o 18", "codziennie o 18", "co tydzień", "całą serię", "w każdy wtorek", "w środy"]) expect(mentions(q, TODAY).repeats, q).toBe(true);
    for (const q of ["w piątek o 18", "ze środy na czwartek", "w niedzielę", "do soboty"]) expect(mentions(q, TODAY).repeats, q).toBe(false);
    expect(dates("zapisz, że jutro mam dentystę")).toMatchObject({ from: [], any: ["2026-11-18"] });
  });

  it("ignores quotes and the names of things", () => {
    expect(times("Przesuń „Spotkanie o 16” na 17")).toMatchObject({ any: [], to: [1020] });
    expect(mentions("Przesuń spotkanie o 16 na 17", TODAY, ["Spotkanie o 16"]).times.any.size).toBe(0);
  });
});
