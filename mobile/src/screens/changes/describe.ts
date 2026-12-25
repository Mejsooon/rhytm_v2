import { MISS_REASONS } from "@/features/today/miss-reasons";

import type { Entry, Loss } from "~/data/changes";

const STATUS = { done: "Zrobiony", partial: "Częściowo", missed: "Niezrobiony" };

export function describeState({ thing, unit }: Pick<Entry, "thing" | "unit">, state: Entry["target"]): string {
  if ("status" in state) {
    if (!state.status) return "Bez oceny";
    return state.reason ? `${STATUS[state.status]} · ${MISS_REASONS[state.reason]}` : STATUS[state.status];
  }
  const name = state.done ? (thing.kind === "task" ? "Zrobione" : "Zrobiony") : thing.kind === "task" ? "Niezrobione" : "Niezrobiony";
  return "amount" in state && state.amount ? `${name} · ${String(state.amount).replace(".", ",")} ${unit ?? ""}`.trim() : name;
}

const pad = (n: number) => String(n).padStart(2, "0");

export function describeMoment(at: string, now = new Date()): string {
  const date = new Date(at);
  const midnight = (of: Date) => new Date(of.getFullYear(), of.getMonth(), of.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(date)) / 86_400_000);
  const day = days === 0 ? "dziś" : days === 1 ? "wczoraj" : `${pad(date.getDate())}.${pad(date.getMonth() + 1)}`;
  return `${day}, ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function describeLosses(losses: Loss[]): string {
  const [{ title, reason }] = losses;
  if (losses.length > 1) return `Nie udało się zapisać: ${losses.map((loss) => loss.title).join(", ")}.`;
  return `${title}: ${reason ?? "nie ma już tej pozycji, więc zmiana przepadła."}`;
}

const isFew = (count: number) => count % 10 >= 2 && count % 10 <= 4 && (count % 100 < 10 || count % 100 > 20);

export function describeUnsent(changes: number, workouts = 0): string {
  const text = (count: number, one: string, few: string, many: string) => {
    if (count === 1) return `1 ${one} czeka na internet i przepadnie po wylogowaniu.`;
    return isFew(count) ? `${count} ${few} czekają na internet i przepadną po wylogowaniu.` : `${count} ${many} czeka na internet i przepadnie po wylogowaniu.`;
  };
  // An open workout does not wait for the internet, so the sentence says less
  const gym = workouts === 1 ? "Trening z tego telefonu nie jest jeszcze zapisany i przepadnie po wylogowaniu." : `Treningi z tego telefonu (${workouts}) nie są jeszcze zapisane i przepadną po wylogowaniu.`;
  return [workouts > 0 && gym, changes > 0 && text(changes, "odhaczenie", "odhaczenia", "odhaczeń")].filter(Boolean).join(" ");
}
