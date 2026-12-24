import { agoText, checkRange, emailProblem, kindGroups, monthText, sizeText, stepGoal, stepRun, withEdits } from "./model";
import { sampleSettings } from "./sample-settings";

const now = new Date("2026-11-17T15:20:00Z");

it("steps the goals of sports, and below one there is no goal", () => {
  expect(stepRun({ kmOn: true, km: 1 }, -1)).toEqual({ kmOn: false });
  expect(stepRun({ kmOn: false, km: 25 }, 1)).toEqual({ kmOn: true });
  expect(stepRun({ kmOn: true, km: 12.5 }, 1)).toEqual({ km: 13 });
  expect(stepRun({ kmOn: true, km: 12.5 }, -1)).toEqual({ km: 12 });
  expect([stepGoal(null, 1), stepGoal(1, -1), stepGoal(14, 1)]).toEqual([1, null, 14]);
});

it("hides kinds of removed modules and of health data", () => {
  const all = kindGroups(sampleSettings()).flatMap(({ kinds }) => kinds.map(({ key }) => key));
  const few = kindGroups({ modules: [], hasHealth: false }).flatMap(({ kinds }) => kinds.map(({ key }) => key));
  expect(all).toEqual(expect.arrayContaining(["sport", "meal", "flight", "bedtime"]));
  for (const key of ["sport", "meal", "flight", "bedtime", "renewals"]) expect(few).not.toContain(key);
  expect(few).toContain("habits");
});

it("a new weight counts at once", () => {
  expect(withEdits(sampleSettings(), { profile: { kg: "80,5" } }).weightKg).toBe(80.5);
  expect(withEdits(sampleSettings(), { profile: { kg: "" } }).weightKg).toBeNull();
});

it("checks what is typed", () => {
  const check = checkRange(30, 250, "kg");
  expect([check(""), check("80,5"), check("1e2"), check("29")]).toEqual([null, null, "Wpisz od 30 do 250 kg.", "Wpisz od 30 do 250 kg."]);
  expect(emailProblem("nowy@example.com", "stary@example.com")).toBeNull();
  expect(emailProblem("Stary@example.com ", "stary@example.com")).toBe("To Twój obecny adres");
  expect(emailProblem("nowy@", "stary@example.com")).toBe("To nie wygląda na adres");
});

it("says when and how much", () => {
  expect(monthText(new Date("2026-02-28T23:30:00Z"), "Europe/Warsaw")).toBe("marzec 2026");
  expect(agoText("2026-11-17T14:20:00Z", now)).toBe("1 h temu");
  expect([sizeText(2_400_000), sizeText(48_000)]).toEqual(["2,4 MB", "48 kB"]);
});
