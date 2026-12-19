import { describe, expect, it } from "vitest";

import { findCommand, plain, prepare, readValues, sameWord } from "./request";

// Tuesday
const TODAY = "2026-11-17";
const read = (text: string, o: { today?: string; habit?: boolean } = {}) => readValues(prepare(text, []), o.today ?? TODAY, o.habit ?? false);
const values = (text: string, o?: Parameters<typeof read>[1]) => read(text, o).values.map((v) => `${v.role} ${v.values.join("|")}${v.sign ? ` ${v.sign}` : ""}`);

describe("sameWord", () => {
  it.each([["siłownia", "siłownię"], ["siłownia", "siłowni"], ["praca", "pracy"], ["nauka", "nauce"], ["dentysta", "dentyście"], ["Tomek", "Tomkiem"], ["fryzjer", "fryzjerze"], ["angielski", "angielskiego"], ["makieta", "makiecie"], ["kod", "kodem"], ["kolokwium", "kolokwia"]])("%s = %s", (a, b) => {
    expect(sameWord(plain(a), plain(b))).toBe(true);
  });
  it.each([["joga", "jogurt"], ["kod", "kodeks"], ["Marta", "Marek"], ["kolacja", "kolega"], ["nauka", "nauczyciel"], ["meta", "metka"], ["bieg", "biegunka"], ["spotkanie", "spacer"], ["rok", "rower"]])("%s is not %s", (a, b) => {
    expect(sameWord(plain(a), plain(b))).toBe(false);
  });
});

describe("findCommand", () => {
  it.each(["Przesuń bieg", "przesun bieg", "Możesz przesunąć bieg", "czy mogłabyś mi jutro bieg przesunąć", "chcę przesunąć bieg", "Chciałabym bieg przesunąć", "proszę przesunąć bieg", "przesuniesz bieg", "chcę, żebyś przesunęła bieg"])("%s", (text) => {
    expect(findCommand(prepare(text, []))?.kinds).toContain("move_workout");
  });
  it.each(["przesunąć bieg", "przesunąłem bieg", "przesunę bieg", "nie przesuwaj biegu", "trener chce przesunąć bieg", "mogę przesunąć bieg"])("not: %s", (text) => {
    expect(findCommand(prepare(text, []))).toBeNull();
  });
});

describe("readValues", () => {
  it.each<[string, string[]]>([
    ["czwartkowy bieg na jutro na 7:30", ["to 2026-11-18", "from 2026-11-19", "to 450"]],
    ["z piątku na niedzielę", ["from 2026-11-20", "to 2026-11-22"]],
    ["jutrzejsze rozciąganie", ["from 2026-11-18"]],
    ["wtorkowy bieg", ["from 2026-11-17|2026-11-24"]],
    ["termin na 20.12", ["to 2026-12-20"]],
    ["termin na 5 stycznia", ["to 2027-01-05"]],
    ["za 3 dni", ["to 2026-11-20"]],
    ["za tydzień", ["to 2026-11-24"]],
    ["o dzień wcześniej", ["by 1 -1"]],
    ["w piątek o godz. 16", ["any 2026-11-20", "any 960"]],
    ["na 7.30", ["to 450"]],
    ["o siódmej", ["any 420"]],
    ["na 8 wieczorem", ["to 1200"]],
    ["na 4 po południu", ["to 960"]],
    ["z 17 na 18:30", ["to 1110", "from 1020"]],
    ["od 16 do 18", ["any 960", "end 1080"]],
    ["16–18", ["any 960", "end 1080"]],
    ["o pół godziny później", ["by 30 1"]],
    ["o 30 minut", ["by 30"]],
    ["do 45 min", ["to 45"]],
    ["na 1 h 20 min", ["to 80"]],
    ["8,5 km o 9", ["to 8.5", "any 540"]],
    ["z 5 na 3 razy w tygodniu", ["from 5", "to 3"]],
  ])("%s", (text, expected) => {
    expect(values(text)).toEqual(expected);
  });

  it.each(["na 4", "na 4:15", "po 18", "na 24", "o północy", "na wieczór", "w przyszły piątek", "we wtorek", "w środy", "na 31.02", "w sobotę rano", "na 16 rano"])("leaves what it cannot read: %s", (text) => {
    expect(read(text).rest.replace(/#|\b(?:na|w|we|o)\b/g, "").trim()).not.toBe("");
  });

  it("counts days across a DST change", () => {
    expect(values("na jutro", { today: "2027-03-27" })).toEqual(["to 2027-03-28"]);
    expect(values("na poniedziałek", { today: "2026-10-24" })).toEqual(["to 2026-10-26"]);
  });

  it.each([["w poniedziałki, środy i pt", "to 1,3,5"], ["codziennie", "to 1,2,3,4,5,6,7"], ["od poniedziałku do piątku", "to 1,2,3,4,5"], ["w dni robocze", "to 1,2,3,4,5"], ["4x w tygodniu", "to 4"]])("reads a habit: %s", (text, expected) => {
    expect(values(text, { habit: true })).toEqual([expected]);
  });
});
