import { HEALTH_KINDS, KIND_GROUPS, type KindKey } from "@/features/notifications/kinds";
import { ACCOUNT_MODULES } from "@/features/modules/model";
import type { PhoneSettings } from "@/features/phone/contract";
import { plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";

import { monthName } from "~/screens/calendar/look";

// Saved in groups, each with its own call
export type EditGroups = {
  profile: PhoneSettings["profile"];
  goals: PhoneSettings["goals"];
  food: PhoneSettings["food"];
  run: PhoneSettings["run"];
  calendar: PhoneSettings["calendar"];
  notifications: PhoneSettings["notifications"]["settings"];
  look: Pick<PhoneSettings, "clock" | "currency">;
  sports: Pick<PhoneSettings, "sports">;
};
export type EditGroup = keyof EditGroups;
export type Edits = { [Group in EditGroup]?: Partial<EditGroups[Group]> };

export function withEdits(data: PhoneSettings, edits: Edits): PhoneSettings {
  const profile = { ...data.profile, ...edits.profile };
  return {
    ...data,
    ...edits.look,
    ...edits.sports,
    profile,
    weightKg: edits.profile?.kg === undefined ? data.weightKg : numberOf(profile.kg),
    goals: { ...data.goals, ...edits.goals },
    food: { ...data.food, ...edits.food },
    run: { ...data.run, ...edits.run },
    calendar: { ...data.calendar, ...edits.calendar },
    notifications: { ...data.notifications, settings: { ...data.notifications.settings, ...edits.notifications } },
  };
}

// null: nothing typed, or not a number
export function numberOf(text: string): number | null {
  const plain = text.trim().replace(",", ".");
  return /^\d+(\.\d+)?$/.test(plain) ? Number(plain) : null;
}
// Empty takes the number away
export const checkRange = (min: number, max: number, unit: string) => (text: string) => {
  const value = numberOf(text);
  return text.trim() === "" || (value !== null && value >= min && value <= max) ? null : `Wpisz od ${min} do ${max} ${unit}.`;
};
export const checkName = (text: string) => (text.trim() ? null : "Nazwa nie może być pusta.");

export const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
export const hoursText = (min: number) => `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ""}`;
export const sessionsText = (n: number) => plPlural(n, "sesja", "sesje", "sesji");
export const minutesOf = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
export const timeOf = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, "24");
export const clockOf = (time: string, clock: "12" | "24") => formatClockTime(Number(time.slice(0, 2)), Number(time.slice(3, 5)), clock);

export function agoText(iso: string, now: Date): string {
  const min = Math.floor((now.getTime() - Date.parse(iso)) / 60_000);
  if (Number.isNaN(min)) return "";
  if (min < 1) return "przed chwilą";
  if (min < 60) return `${min} min temu`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h temu`;
  return plPlural(Math.floor(min / (24 * 60)), "dzień temu", "dni temu", "dni temu");
}

export const sizeText = (bytes: number) => (bytes < 100_000 ? `${Math.max(1, Math.round(bytes / 1000))} kB` : `${(bytes / 1_000_000).toFixed(1).replace(".", ",")} MB`);

const KIND_TEXTS: Record<KindKey, [string, string]> = {
  today: ["Plan dnia rano", "o 7:30, z blokami, nawykami i posiłkami"],
  summary: ["Podsumowanie dnia", "wieczorem, godzinę ustawisz w Kalendarzu"],
  block: ["Początek bloku", "5 minut wcześniej"],
  ask: ["Jak poszło?", "po końcu bloku, żeby go potwierdzić"],
  sport: ["Trening z planu", "o 8:00 w dniu treningu"],
  week: ["Podsumowanie tygodnia", "w niedzielę o 19:00: czas, dystans i kcal"],
  records: ["Nowe rekordy", "po zapisaniu treningu, w którym padł rekord"],
  habits: ["Przypomnienia nawyków", "o godzinie ustawionej przy nawyku"],
  streaks: ["Serie nawyków", "przy 7, 10, 14, 21 i 30 dniach, potem co 30"],
  bedtime: ["Pora snu", "o porze snu z Celów, także w cichą noc"],
  renewals: ["Odnowienia subskrypcji", "dzień przed płatnością, o 9:00"],
  renewed: ["Odnowione subskrypcje", "w dniu odnowienia, o 9:00"],
  limit: ["Przekroczony limit", "gdy wydasz więcej niż limit kategorii"],
  risk: ["Zagrożony projekt", "termin blisko, a postęp za mały, najwyżej raz w tygodniu"],
  meal: ["Posiłek do odhaczenia", "godzinę po porze posiłku z planu"],
  flight: ["Wylot", "3 godziny wcześniej, także w cichą noc"],
  checkin: ["Odprawa", "24 godziny przed wylotem"],
  payment: ["Płatność za rezerwację", "dzień przed terminem, o 9:00"],
};

// Without the kinds of modules that are not on the account, and of health data without the consent
export function kindGroups({ modules, hasHealth }: Pick<PhoneSettings, "modules" | "hasHealth">) {
  return KIND_GROUPS.filter(({ module }) => {
    const own = ACCOUNT_MODULES.find(({ label }) => label === module);
    return !own || modules.includes(own.key);
  })
    .map(({ module, kinds }) => ({
      title: module === "Nawyki i sen" && !hasHealth ? "Nawyki" : module,
      kinds: kinds
        .filter(({ key }) => hasHealth || !HEALTH_KINDS.includes(key))
        .map(({ key }) => ({ key, title: KIND_TEXTS[key][0], detail: key === "today" && !hasHealth ? "o 7:30, z blokami i nawykami" : KIND_TEXTS[key][1] })),
    }))
    .filter(({ kinds }) => kinds.length > 0);
}

// The next goal for the week. Running counts kilometers and turns off with a switch, the others lose their number.
export function stepRun({ kmOn, km }: PhoneSettings["run"], by: 1 | -1): Partial<PhoneSettings["run"]> {
  if (!kmOn) return by > 0 ? { kmOn: true } : {};
  if (by > 0) return { km: Math.min(300, Math.floor(km) + 1) };
  return km <= 1 ? { kmOn: false } : { km: Math.max(1, Math.ceil(km) - 1) };
}
export const stepGoal = (goal: number | null, by: 1 | -1) => (by > 0 ? Math.min(14, (goal ?? 0) + 1) : goal === null || goal <= 1 ? null : goal - 1);

const dayIn = (date: Date, timeZone: string) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
export const dayText = (date: Date, timeZone: string) => dayIn(date, timeZone).split("-").reverse().join(".");
export function monthText(date: Date, timeZone: string): string {
  const day = dayIn(date, timeZone);
  return `${monthName(day).toLowerCase()} ${day.slice(0, 4)}`;
}

// The server has the last word on the address
export function emailProblem(text: string, current: string): string | null {
  const email = text.trim().toLowerCase();
  if (!email) return "Wpisz nowy adres";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return "To nie wygląda na adres";
  return email === current.trim().toLowerCase() ? "To Twój obecny adres" : null;
}
