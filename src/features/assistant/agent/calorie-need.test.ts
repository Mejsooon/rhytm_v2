import { describe, expect, it } from "vitest";

import { addDays } from "@/features/calendar/view-range";
import { entry, foodData } from "@/features/food/test-data";
import type { FoodData, Training } from "@/features/food/model";
import type { HistoryMessage } from "../history";
import { estimateNeed, fullDays, goalChange, goalOrigin, isSaidWeightChange, needText, saysLogsAll } from "./calorie-need";

const TODAY = "2026-12-20";
// Every day `kcal` in three meals and 200 kcal of workouts
function person({ kcal = 2119, days = 28, goal = "keep" as "cut" | "keep", base = 2400, training = 200, change = (e: FoodData["entries"]) => e } = {}): FoodData {
  const dates = Array.from({ length: days }, (_, i) => addDays(TODAY, -1 - i));
  const snap = { name: "x", kcal: kcal / 3, p: 10, f: 10, c: 10 };
  const entries = dates.flatMap((date) => (["br", "lu", "di"] as const).map((meal) => ({ ...entry(date, meal, "ow", 1, "eaten"), snap })));
  const trainings = Object.fromEntries(Array.from({ length: 28 }, (_, i) => [addDays(TODAY, -1 - i), [{ kcal: training } as Training]]));
  return foodData({ today: TODAY, entries: change(entries), trainings, goals: [{ validFrom: "2026-11-01", baseKcal: base, goal, own: false, proteinG: null, fatG: null }] });
}
const need = (food: FoodData, weightChangeKg: number, o: { days?: number; logsEverything?: boolean } = {}) => estimateNeed({ food, weightChangeKg, days: 28, logsEverything: false, ...o });

describe("the real need", () => {
  it("is the intake minus the stored energy, and the workouts are taken out before it is compared", () => {
    // 2119 + 2 kg * 7700 / 28 days
    expect(need(person(), -2)).toMatchObject({ kind: "estimate", total: 2670, training: 200, base: 2470, proposal: null, reason: "fits" });
    expect(need(person(), 0)).toMatchObject({ total: 2120, base: 1920, proposal: null, reason: "asks" });
    expect(need(person(), 1)).toMatchObject({ total: 1840 });
  });

  it("raises the goal by 300 kcal at most", () => {
    expect(need(person({ kcal: 2600 }), -2)).toMatchObject({ base: 2950, proposal: 2700 });
    expect(need(person({ kcal: 2300 }), -2)).toMatchObject({ base: 2650, proposal: 2650 });
    expect(need(person({ kcal: 2290 }), -2)).toMatchObject({ base: 2640, proposal: null });
  });

  it("lowers it only for a person who logs everything, never with a fast loss and never to a goal below 1500 kcal", () => {
    expect(need(person(), 0, { logsEverything: true })).toMatchObject({ proposal: 2100 });
    expect(need(person({ base: 2000, kcal: 1700, goal: "cut" }), 0, { logsEverything: true })).toMatchObject({ proposal: null, reason: "floor" });
    // 72 kg, 1 kg a week
    const fast = need(person({ kcal: 1300, base: 2500 }), -4, { logsEverything: true });
    expect(fast).toMatchObject({ isFastLoss: true, proposal: null });
    expect(needText(fast)).toContain("lekarzem");
    const unweighed = { ...person({ kcal: 900 }), weightKg: null };
    expect(need(unweighed, -3.6, { logsEverything: true })).toMatchObject({ isFastLoss: true, proposal: null });
    expect(need({ ...person(), weightKg: null }, 0, { logsEverything: true })).toMatchObject({ proposal: null, reason: "weight" });
  });

  it("is not told from too few full days or from numbers that cannot be right", () => {
    expect(need(person({ days: 13 }), -2)).toEqual({ kind: "few", fullDays: 13 });
    expect(needText(need(person({ days: 13 }), -2))).not.toMatch(/Prawdziwe zapotrzebowanie/);
    expect(need(person({ days: 14 }), -2).kind).toBe("estimate");
    // A day with two meals, and one with a meal that waits to be confirmed
    const [first, second] = [addDays(TODAY, -1), addDays(TODAY, -2)];
    const food = person({ days: 15, change: (list) => [...list.filter((e) => e.date !== first || e.meal !== "lu"), entry(second, "sn", "ow", 1)] });
    expect(fullDays(food)).toHaveLength(13);
    expect(need(person({ kcal: 600 }), 0).kind).toBe("implausible");
  });

  it("the card says both numbers before and after", () => {
    expect(goalChange({ currentBase: 2400, goal: "cut" }, 2650)).toMatchObject({ op: { kind: "set_food_goal", before: 2400, after: 2650 }, card: { rows: [["Zapotrzebowanie bez treningów", "2400 kcal", "2650 kcal"], ["Cel dnia bez treningów (redukcja)", "2040 kcal", "2250 kcal"]] } });
  });

  it("the origin of the goal is told, and the weight is asked about only when it can be used", () => {
    expect(goalOrigin({ ...person(), goals: [] })).toContain("wartość domyślna aplikacji");
    expect(goalOrigin(person())).toContain("wystarcza");
    expect(goalOrigin(person({ days: 8 }))).toMatch(/w ostatnich 28: 8\..*nie pytaj jeszcze o wagę/);
  });
});

describe("what the person has said", () => {
  const said = (text: string, kg: number, days = 28) => isSaidWeightChange([{ role: "user", text }], kg, days);
  it("a change of the weight has to be in the words", () => {
    for (const [text, kg] of [["schudłem 2 kg w miesiąc", -2], ["Waga spadła o 1,5 kg", -1.5], ["było 82, jest 80,5", -1.5], ["pół kilo na tydzień w dół", -2], ["waga jakieś kilo w dół", -1], ["przytyłam 1 kg", 1], ["waga bez zmian", 0], ["waga stoi", 0]] as const) expect(said(text, kg), text).toBe(true);
    for (const [text, kg] of [["schudłem 2 kg", 2], ["przytyłam 1 kg", -1], ["schudłem trochę", -2], ["nie wiem", 0], ["ułóż jadłospis", 0], ["ułóż plan na 7 dni", -3]] as const) expect(said(text, kg), text).toBe(false);
    for (const [text, kg] of [["Chcę schudnąć 5 kg. Czy jem za mało?", -5], ["Nie wiem, biegam 3 razy w tygodniu", -3], ["W ostatnich 4 tygodniach nie wiem", 4], ["Trzymam dietę od miesiąca", 0], ["Jem tak samo jak zawsze", 0], ["Nie schudłem, przytyłem 2 kg", -2], ["schudłam 2 kg w 2 miesiące", -2], ["schudłem 2 kg w tydzień", -2]] as const) expect(said(text, kg), text).toBe(false);
    expect([said("schudłam 2 kg w 2 miesiące", -2, 60), said("2 kg mniej przez 4 tygodnie", -2)]).toEqual([true, true]);
    // A bare number only right after the question
    const asked: HistoryMessage = { role: "assistant", text: "O ile zmieniła się Twoja waga w ostatnich 3–4 tygodniach?" };
    const answer = (text: string, kg: number) => isSaidWeightChange([asked, { role: "user", text }], kg, 28);
    expect([answer("jakieś 1,5 w dół", -1.5), answer("82 i 80", -2), answer("bez zmian", 0), answer("nie mam alergii, biegam 3 razy", -3), answer("nie wiem", 0)]).toEqual([true, true, true, false, false]);
    expect(isSaidWeightChange([{ role: "assistant", text: "Waga spadła o 2 kg?" }], -2, 28)).toBe(false);
  });
  it("so does logging everything", () => {
    const asked: HistoryMessage = { role: "assistant", text: "Zapisujesz wszystko, co jesz?" };
    for (const talk of [[asked, { role: "user", text: "Tak, wszystko" }], [{ role: "user", text: "Zapisuję wszystko co jem" }]] as HistoryMessage[][]) expect(saysLogsAll(talk)).toBe(true);
    for (const talk of [[asked, { role: "user", text: "Nie zawsze" }], [asked], [{ role: "user", text: "Tak" }], [asked, { role: "user", text: "Nie wiem" }], [{ role: "user", text: "nie zapisuję wszystkiego" }], [{ role: "user", text: "Zapisuję prawie wszystko" }], [asked, { role: "user", text: "Tak, oprócz weekendów" }], [{ role: "assistant", text: "Zapisać ten jadłospis?" }, { role: "user", text: "Tak" }], [{ role: "user", text: "Czy zapisuję wszystko, co trzeba?" }]] as HistoryMessage[][]) expect(saysLogsAll(talk)).toBe(false);
  });
});
