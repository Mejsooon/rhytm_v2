import { describe, expect, it } from "vitest";

import { cleanLessons, courseChange, firstPlanDay, lessonName, planHits, planLabel, suggestPlan, type BusySlot } from "./course-model";
import type { BlockPlan } from "./model";
import { DZIS, kurs } from "./test-data";

const PLAN: BlockPlan = { days: [2, 4], startMin: 1140, durationMin: 45 };
const puste = (n: number) => Array.from({ length: n }, () => "");
const k = (o: Parameters<typeof kurs>[0]) => kurs({ lessons: puste(32), done: 14, plan: PLAN, ...o });
const fin = (o: Parameters<typeof kurs>[0] = {}) => k({ lessons: puste(10), done: 10, status: "fin", finishedOn: "2026-11-03", ...o });

describe("postęp", () => {
  it("w przód dopisuje lekcje, w tył kasuje te powyżej", () => {
    expect(courseChange(k({}), { kind: "progress", to: 15 }, DZIS)).toEqual({ course: { done: 15 }, log: { op: "add", from: 15, to: 15 }, blocks: null });
    expect(courseChange(k({}), { kind: "progress", to: 17 }, DZIS).log).toEqual({ op: "add", from: 15, to: 17 });
    expect(courseChange(k({}), { kind: "progress", to: 10 }, DZIS)).toEqual({ course: { done: 10 }, log: { op: "cut", above: 10 }, blocks: null });
  });

  it("ostatnia lekcja kończy kurs, usuwa przyszłe bloki i zapamiętuje termin", () => {
    expect(courseChange(k({}), { kind: "progress", to: 99 }, DZIS)).toEqual({
      course: { done: 32, status: "fin", finishedOn: DZIS, plan: PLAN },
      log: { op: "add", from: 15, to: 32 },
      blocks: "end",
    });
    // bloki usunięte wcześniej w Kalendarzu: zapisany dawny termin się czyści
    expect(courseChange(k({ plan: null }), { kind: "progress", to: 32 }, DZIS)).toMatchObject({ course: { plan: null }, blocks: "end" });
  });

  it("pierwsza lekcja kursu planowanego go zaczyna", () => {
    expect(courseChange(k({ done: 0, status: "plan" }), { kind: "progress", to: 1 }, DZIS)).toEqual({
      course: { done: 1, status: "active", finishedOn: null },
      log: { op: "add", from: 1, to: 1 },
      blocks: "start",
    });
    expect(courseChange(k({ done: 0, status: "plan", plan: null }), { kind: "progress", to: 1 }, DZIS).blocks).toBeNull();
  });

  it("odznaczenie w ukończonym kursie wraca do „W trakcie” z blokami", () => {
    expect(courseChange(fin(), { kind: "progress", to: 7 }, DZIS)).toEqual({
      course: { done: 7, status: "active", finishedOn: null },
      log: { op: "cut", above: 7 },
      blocks: "start",
    });
  });

  it("bez zmiany nic nie zapisuje; poniżej zera to zero", () => {
    expect(courseChange(k({}), { kind: "progress", to: 14 }, DZIS)).toEqual({ course: {}, log: null, blocks: null });
    expect(courseChange(k({}), { kind: "progress", to: -3 }, DZIS).course).toEqual({ done: 0 });
  });
});

describe("status", () => {
  it("„Ukończone” bez dopisywania czasu", () => {
    expect(courseChange(k({}), { kind: "status", to: "fin" }, DZIS)).toEqual({
      course: { done: 32, status: "fin", finishedOn: DZIS, plan: PLAN },
      log: null,
      blocks: "end",
    });
  });

  it("z „Ukończone” na „W trakcie” wraca z przedostatnią lekcją i kasuje wpis ostatniej", () => {
    expect(courseChange(fin(), { kind: "status", to: "active" }, DZIS)).toEqual({
      course: { done: 9, status: "active", finishedOn: null },
      log: { op: "cut", above: 9 },
      blocks: "start",
    });
    expect(courseChange(fin({ plan: null }), { kind: "status", to: "active" }, DZIS).blocks).toBeNull();
  });

  it("z „Ukończone” na „Planowane”: od zera, czas zostaje bez numerów lekcji", () => {
    const r = courseChange(fin({ lessons: puste(3), done: 3 }), { kind: "status", to: "plan" }, DZIS);
    expect(r).toEqual({ course: { done: 0, status: "plan", finishedOn: null }, log: { op: "map", map: { "1": null, "2": null, "3": null } }, blocks: null });
  });

  it("„W trakcie” ↔ „Planowane” nie zmienia postępu", () => {
    expect(courseChange(k({}), { kind: "status", to: "plan" }, DZIS)).toEqual({ course: { done: 14, status: "plan", finishedOn: null, plan: PLAN }, log: null, blocks: "end" });
    expect(courseChange(k({ status: "plan" }), { kind: "status", to: "active" }, DZIS)).toEqual({ course: { done: 14, status: "active", finishedOn: null }, log: null, blocks: "start" });
  });

  it("ten sam status nic nie zmienia", () => {
    expect(courseChange(fin(), { kind: "status", to: "fin" }, DZIS)).toEqual({ course: {}, log: null, blocks: null });
  });
});

describe("lista lekcji", () => {
  it("usunięcie ukończonej lekcji 3 przesuwa numery, czas zostaje", () => {
    const r = courseChange(k({ lessons: ["a", "b", "c", ...puste(9)], done: 10 }), { kind: "removeLesson", index: 2 }, DZIS);
    expect(r.course).toEqual({ lessons: ["a", "b", ...puste(9)], done: 9 });
    expect(r.log).toEqual({ op: "map", map: { "3": null, "4": 3, "5": 4, "6": 5, "7": 6, "8": 7, "9": 8, "10": 9 } });
    expect(r.blocks).toBeNull();
  });

  it("usunięcie lekcji przed nami nie rusza postępu; usunięcie jedynej brakującej kończy kurs", () => {
    expect(courseChange(k({}), { kind: "removeLesson", index: 20 }, DZIS)).toEqual({ course: { lessons: puste(31), done: 14 }, log: null, blocks: null });
    expect(courseChange(k({ lessons: puste(10), done: 9 }), { kind: "removeLesson", index: 9 }, DZIS)).toMatchObject({
      course: { done: 9, status: "fin", finishedOn: DZIS },
      log: null,
      blocks: "end",
    });
  });

  it("jedynej lekcji i lekcji spoza listy nie usuwa", () => {
    const nic = { course: {}, log: null, blocks: null };
    expect(courseChange(k({ lessons: ["a"], done: 0 }), { kind: "removeLesson", index: 0 }, DZIS)).toEqual(nic);
    expect(courseChange(k({}), { kind: "removeLesson", index: 32 }, DZIS)).toEqual(nic);
  });

  it("lista krótsza od postępu kończy kurs, a wpisy ponad listą tracą numer", () => {
    expect(courseChange(k({}), { kind: "lessons", lessons: puste(12) }, DZIS)).toEqual({
      course: { lessons: puste(12), done: 12, status: "fin", finishedOn: DZIS, plan: PLAN },
      log: { op: "map", map: { "13": null, "14": null } },
      blocks: "end",
    });
  });

  it("ukończony kurs: dłuższa lista otwiera go na nowo, krótsza zostawia datę ukończenia", () => {
    expect(courseChange(fin(), { kind: "lessons", lessons: puste(11) }, DZIS)).toEqual({
      course: { lessons: puste(11), done: 10, status: "active", finishedOn: null },
      log: null,
      blocks: "start",
    });
    expect(courseChange(fin(), { kind: "lessons", lessons: puste(9) }, DZIS)).toEqual({
      course: { lessons: puste(9), done: 9 },
      log: { op: "map", map: { "10": null } },
      blocks: null,
    });
  });

  it("zmiana samych nazw i dłuższa lista w trakcie nie ruszają statusu", () => {
    expect(courseChange(k({ status: "plan" }), { kind: "lessons", lessons: puste(40) }, DZIS)).toEqual({ course: { lessons: puste(40), done: 14 }, log: null, blocks: null });
  });
});

describe("szczegóły, termin bloków, usunięcie", () => {
  it("details zapisuje tylko swoje pola", () => {
    const pola = { title: "Nowy", platform: "Inna", lessonMin: 60, due: null } as const;
    expect(courseChange(k({}), { kind: "details", ...pola }, DZIS)).toEqual({ course: pola, log: null, blocks: null });
  });

  it("termin: w trakcie wymienia albo kończy bloki, przed startem tylko zapis", () => {
    const nowy = { ...PLAN, startMin: 600 };
    expect(courseChange(k({}), { kind: "plan", plan: nowy }, DZIS)).toEqual({ course: { plan: nowy }, log: null, blocks: "replace" });
    expect(courseChange(k({}), { kind: "plan", plan: null }, DZIS)).toEqual({ course: { plan: null }, log: null, blocks: "end" });
    expect(courseChange(k({ status: "plan" }), { kind: "plan", plan: nowy }, DZIS)).toEqual({ course: { plan: nowy }, log: null, blocks: null });
  });

  it("ten sam termin, także w innej kolejności dni, nie zakłada serii od nowa; brak terminu dalej kończy bloki", () => {
    const nic = { course: {}, log: null, blocks: null };
    const ten = { ...PLAN, days: [...PLAN.days].reverse() };
    expect(courseChange(k({}), { kind: "plan", plan: ten }, DZIS)).toEqual(nic);
    expect(courseChange(k({ status: "plan" }), { kind: "plan", plan: ten }, DZIS)).toEqual(nic);
    for (const z of [{ days: PLAN.days.slice(1) }, { startMin: PLAN.startMin + 5 }, { durationMin: PLAN.durationMin + 15 }]) {
      expect(courseChange(k({}), { kind: "plan", plan: { ...PLAN, ...z } }, DZIS).blocks).toBe("replace");
    }
    // Bez serii może zostać pojedynczy przyszły blok
    expect(courseChange(k({ plan: null }), { kind: "plan", plan: null }, DZIS).blocks).toBe("end");
  });

  it("usunięcie i ukończenie kończą bloki także poza „W trakcie” (seria mogła wrócić ręcznie w Kalendarzu)", () => {
    expect(courseChange(k({}), { kind: "delete" }, DZIS)).toEqual({ course: { deleted: true }, log: null, blocks: "end" });
    expect(courseChange(k({ status: "plan" }), { kind: "status", to: "fin" }, DZIS)).toMatchObject({ course: { plan: PLAN }, blocks: "end" });
  });
});

describe("czyszczenie wklejonej listy", () => {
  it("przykład z makiety: bez numerów i czasów", () => {
    const tekst =
      "1. Wprowadzenie i historia szyfrów 08:24\n2. Szyfry klasyczne 12:10\n3. Szyfry blokowe — AES 15:42\n4. Tryby pracy szyfrów 11:05\r\n5. Funkcje skrótu 09:37\n6. Podpis cyfrowy 13:18\n7. Wymiana kluczy — Diffie-Hellman 14:51\n8. Certyfikaty i TLS 16:20";
    expect(cleanLessons(tekst)).toEqual([
      "Wprowadzenie i historia szyfrów",
      "Szyfry klasyczne",
      "Szyfry blokowe — AES",
      "Tryby pracy szyfrów",
      "Funkcje skrótu",
      "Podpis cyfrowy",
      "Wymiana kluczy — Diffie-Hellman",
      "Certyfikaty i TLS",
    ]);
  });

  it("numer bez nazwy, same czasy, puste linie, punktory i liczby w nazwie", () => {
    expect(cleanLessons("Lekcja 3")).toEqual([""]);
    expect(cleanLessons("Lekcja 4: Tablice")).toEqual(["Tablice"]);
    expect(cleanLessons("12:30\n\n   \n1:02:03\n8 min")).toEqual([]);
    expect(cleanLessons("• Wstęp (4 min)")).toEqual(["Wstęp"]);
    expect(cleanLessons("2026 w przeglądzie")).toEqual(["2026 w przeglądzie"]);
    expect(cleanLessons("x".repeat(300))[0]).toHaveLength(200);
  });

  it("lessonName: pusta nazwa to „Lekcja N”", () => {
    const c = { lessons: ["Wstęp", ""] };
    expect([lessonName(c, 0), lessonName(c, 1)]).toEqual(["Wstęp", "Lekcja 2"]);
  });
});

describe("termin bloków", () => {
  const zajete = (day: string, startMin: number, endMin: number, title = "Coś"): BusySlot => ({ day, startMin, endMin, title });
  const WT = "2026-11-24";

  it("wolny kalendarz: wt i czw 19:00, 45 min", () => {
    expect(suggestPlan([], DZIS)).toEqual(PLAN);
  });

  it("zajęty wtorek 19:00–20:30: następna para dni o 19:00, potem kolejna godzina", () => {
    const wtorek = zajete(WT, 1140, 1230);
    expect(suggestPlan([wtorek], DZIS)).toEqual({ ...PLAN, days: [1, 3] });
    // każdy dzień o 19:00 zajęty do 20:00 → wt i czw 20:00
    const caly = Array.from({ length: 7 }, (_, i) => zajete(`2026-11-${18 + i}`, 1140, 1200));
    expect(suggestPlan(caly, DZIS)).toEqual({ ...PLAN, startMin: 1200 });
    // nic nie jest wolne → termin domyślny
    expect(suggestPlan(caly.map((b) => ({ ...b, startMin: 0, endMin: 1440 })), DZIS)).toEqual(PLAN);
  });

  it("planHits podaje dzień i tytuł; ten sam blok w dwóch tygodniach raz", () => {
    expect(planHits(PLAN, [zajete(WT, 1110, 1200, "Kolokwium"), zajete(DZIS, 1110, 1200, "Kolokwium"), zajete("2026-11-19", 1150, 1160, "Sprzątanie")], DZIS)).toEqual([
      { day: 2, title: "Kolokwium" },
      { day: 4, title: "Sprzątanie" },
    ]);
  });

  it("styk godzin, inny dzień i termin za 14 dni nie przeszkadzają; blok przez północ tak", () => {
    expect(planHits(PLAN, [zajete(WT, 1080, 1140), zajete(WT, 1185, 1200), zajete("2026-11-25", 1140, 1200), zajete("2026-12-01", 1140, 1200)], DZIS)).toEqual([]);
    expect(planHits({ ...PLAN, startMin: 30 }, [zajete("2026-11-23", 1380, 1500, "Noc")], DZIS)).toEqual([{ day: 2, title: "Noc" }]);
  });

  it("firstPlanDay: dziś tylko, gdy godzina jest przed nami", () => {
    expect(firstPlanDay(PLAN, DZIS, 1139)).toBe(DZIS);
    expect(firstPlanDay(PLAN, DZIS, 1140)).toBe("2026-11-19");
    expect(firstPlanDay({ ...PLAN, days: [2] }, DZIS, 1200)).toBe(WT);
  });
});

it("planLabel: dni po kolei i godzina z zegara", () => {
  expect(planLabel({ days: [5, 2, 4], startMin: 1140, durationMin: 45 }, "24")).toBe("wt, cz i pt, 19:00");
  expect(planLabel({ days: [3], startMin: 1200, durationMin: 45 }, "12")).toBe("śr, 8:00 PM");
});
