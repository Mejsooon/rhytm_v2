// The conversations about one habit that the assistant starts by itself: the monthly review, and the question about a habit
// that was put off for a month. The choice in them is an ordinary choice card, so every option can be undone.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays, shiftDate } from "@/features/calendar/view-range";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { archivedSince, scheduleOn, type Habit } from "@/features/habits/model";
import { plPlural, type SportClock } from "@/features/sport/model";
import { formatNumber, shortDay } from "@/features/sport/week-model";
import { loadTripProfile } from "@/features/travel/load-travel";
import type { Access } from "../access";
import { planAction } from "../app-actions";
import type { ChoiceCard } from "../changes/cards";
import { insertRow, loadRow, type ChangeRow, type StoredOp } from "../changes/change-store";
import { Refusal } from "../changes/planned-change";
import { clean } from "../context/facts";
import { checksOf } from "../context/habits";
import { refOf } from "../ref";
import { touch } from "../store-question";
import { isReviewedThisMonth, pickHabits, type HabitResult } from "./habit-review";
import { insertOwnMessage, isSwitchedOn, toDailyCard, type CardContent, type DailyCard, type Db } from "./shown-card";

type Option = { label: string; text: string; action: [name: string, input: object] | null; title?: string; isPause?: true };
export type HabitTalk = { kind: "review" | "resume"; habit: Habit; title: string; count: string; options: Option[] } & Pick<CardContent, "lead" | "body" | "question">;

const inMonth = (today: IsoDate) => shiftDate("miesiac", today, 1);
const nameOf = (habit: Habit) => clean(habit.name);

function resultText({ habit, done, expected }: HabitResult, today: IsoDate): string {
  const name = `„${nameOf(habit)}”`;
  return scheduleOn(habit, today)?.type === "times_per_week" ? `${name}: ${plPlural(done, "raz", "razy", "razy")} przy planie ok. ${formatNumber(Math.round(expected))}` : `${name}: ${done} z ${plPlural(expected, "dnia", "dni", "dni")}`;
}

function resumeTalk(habit: Habit, since: IsoDate, count: string): HabitTalk {
  const id = refOf(habit.id);
  return {
    kind: "resume", habit, count,
    title: "Powrót do nawyku",
    lead: `Nawyk „${nameOf(habit)}” jest w archiwum od ${shortDay(since)}.`,
    body: "Cała historia czeka razem z nim.",
    question: "Wracamy do niego?",
    options: [
      { label: "Wznów", text: "Wznowione. Historia zostaje.", action: ["archive_habit", { id, archived: false }] },
      { label: "Jeszcze miesiąc", text: "W porządku. Wrócę do tego za miesiąc.", action: null, isPause: true },
      { label: "Zostaw w archiwum", text: "W porządku. Historia czeka w archiwum, gdyby się przydała.", action: null },
    ],
  };
}

function reviewTalk({ best, weakest, perWeek }: NonNullable<ReturnType<typeof pickHabits>>, today: IsoDate, count: string): HabitTalk {
  const id = refOf(weakest.habit.id);
  const weak = `Najsłabiej idzie ${resultText(weakest, today)}.`;
  return {
    kind: "review", habit: weakest.habit, count,
    title: "Przegląd nawyków",
    lead: best ? `Najlepiej idzie ${resultText(best, today)}.` : weak,
    body: `${best ? `${weak} ` : ""}To wynik z ostatnich 30 dni.`,
    question: "To nadal dla Ciebie ważne? A może nie jest teraz Twoim priorytetem?",
    options: [
      ...(perWeek ? [{ label: `Zmień na ${plPlural(perWeek, "raz", "razy", "razy")} w tygodniu`, text: "Zmienione. Historia zostaje.", action: ["save_habit", { id, timesPerWeek: perWeek }] satisfies Option["action"] }] : []),
      // Without a date: the choice can be made some days after the card
      { label: "Odłóż na miesiąc", text: "Odłożone. Wrócę do tego za miesiąc.", action: ["archive_habit", { id }], title: "Nawyk wstrzymany", isPause: true },
      { label: "Odpuść", text: "W porządku. Historia czeka w archiwum, gdyby się przydała.", action: ["archive_habit", { id }] },
    ],
  };
}

// A habit put off for a month goes before the review. null = there is nothing to talk about. Throws on a database error.
export async function pickHabitTalk(supabase: Db, userId: string, access: Access, today: IsoDate): Promise<HabitTalk | null> {
  if (!access.sources.includes("habits")) return null;
  const { data, error } = await supabase.from("assistant_habit_reviews").select("habit_id, reviewed_on, skip, resume_on").eq("user_id", userId).order("resume_on");
  if (error) throw new Error(`Assistant habit reviews: ${error.code}`);
  const reviews = data.map((r) => ({ habitId: r.habit_id, reviewedOn: r.reviewed_on, skip: r.skip, resumeOn: r.resume_on }));
  const due = isSwitchedOn("resume", access) ? reviews.filter((r) => r.resumeOn !== null && r.resumeOn <= today) : [];
  const isReviewTime = isSwitchedOn("review", access) && !isReviewedThisMonth(reviews, today);
  if (due.length === 0 && !isReviewTime) return null;

  const page = await loadHabitsPage(supabase, userId);
  const active = page.habits.filter((h) => archivedSince(h, today) === null);
  const count = plPlural(active.length, "nawyk", "nawyki", "nawyków");
  for (const { habitId } of due) {
    const habit = page.habits.find((h) => h.id === habitId);
    const since = habit && archivedSince(habit, today);
    if (habit && since) return resumeTalk(habit, since, count);
    await setResume(supabase, userId, habitId, null);
  }
  const picked = isReviewTime ? pickHabits(page.habits, checksOf(page), reviews, today) : null;
  return picked && reviewTalk(picked, today, count);
}

async function setResume(supabase: Db, userId: string, habitId: string, date: IsoDate | null): Promise<void> {
  const { error } = await supabase.from("assistant_habit_reviews").update({ resume_on: date }).eq("user_id", userId).eq("habit_id", habitId);
  if (error) throw new Error(`Assistant resume day: ${error.code}`);
}

// Without the options that the habit does not allow. null = none is left
async function choiceOf(supabase: Db, userId: string, { habit, options }: HabitTalk, access: Access, clock: SportClock) {
  const planned = (await Promise.all(options.map(async (option) => {
    try {
      return [{ option, plan: option.action && (await planAction(option.action[0], option.action[1], access.changeModules, { supabase, userId, clock })) }];
    } catch (error) {
      if (error instanceof Refusal) return [];
      throw error;
    }
  }))).flat();
  if (planned.length === 0) return null;
  const card: ChoiceCard = {
    type: "choice", modules: ["habits"], title: "Co robimy z tym nawykiem?",
    options: planned.map(({ option: { label, text, title }, plan }) => ({ label, note: null, text, card: plan && { ...plan.card, ...(title && { title }) } })),
  };
  return { card: { ...card, text: "", review: { habitId: habit.id, pauseOption: planned.findIndex(({ option }) => option.isPause) } }, ops: planned.map(({ plan }): StoredOp[] => (plan ? [plan.op] : [])) };
}

async function markReviewed(supabase: Db, userId: string, habitId: string, today: IsoDate): Promise<void> {
  const { error } = await supabase.from("assistant_habit_reviews").upsert({ user_id: userId, habit_id: habitId, reviewed_on: today, resume_on: null }, { onConflict: "user_id,habit_id" });
  if (error) throw new Error(`Assistant habit review: ${error.code}`);
}

// Other messages could quote the name of a habit
const logError = (what: string, error: unknown) => console.error(`Assistant ${what}`, error instanceof Error && error.message.startsWith("Assistant") ? error.message : (error as Error)?.name);

// null = no card. A failure in the middle takes the whole conversation back.
export async function startHabitTalk(supabase: Db, userId: string, talk: HabitTalk, access: Access, clock: SportClock): Promise<DailyCard | null> {
  const { kind, habit, title, lead, question, count } = talk;
  const mayChange = access.changeModules.includes("habits");
  const body = kind === "resume" && !mayChange ? "Wznowisz go w Nawykach." : talk.body;
  const { today } = clock;
  const [conversationId, messageId] = [crypto.randomUUID(), crypto.randomUUID()];
  const check = ({ error }: { error: { code: string } | null }) => {
    if (error) throw new Error(`Assistant habit talk: ${error.code}`);
  };
  try {
    // Without the right to change habits it is only a conversation
    const choice = mayChange ? await choiceOf(supabase, userId, talk, access, clock) : null;
    const now = new Date().toISOString();
    check(await supabase.from("assistant_conversations").insert({ id: conversationId, user_id: userId, title, sources: ["habits"], last_message_at: now, opened_at: now }));
    check(await insertOwnMessage(supabase, userId, { id: messageId, conversationId, text: `${lead} ${body}\n\n${question}`, sources: ["habits"], counts: [["habits", count]] }));
    if (choice) await insertRow(supabase, userId, { kind: "choice", ...choice, conversation_id: conversationId, message_id: messageId });
    const card: CardContent = { lead, body, question, since: today, sources: ["habits"] };
    const { data, error } = await supabase.from("assistant_returns").insert({ user_id: userId, conversation_id: conversationId, kind, text: nameOf(habit), due_on: today, habit_id: habit.id, state: "ready", answer_message_id: messageId, card, days_shown: 1, last_shown_on: today }).select("*").single();
    check({ error });
    // Asked now, so not again until the person puts it off once more
    if (kind === "resume") await setResume(supabase, userId, habit.id, null);
    else await markReviewed(supabase, userId, habit.id, today);
    await touch(supabase, userId, conversationId);
    return toDailyCard(data!, access);
  } catch (error) {
    logError("habit talk not started", error);
    // The message and the return go with it. A choice left without a conversation is seen nowhere and purged at night.
    const { error: undoError } = await supabase.from("assistant_conversations").delete().eq("id", conversationId).eq("user_id", userId);
    if (undoError) console.error("Assistant habit talk not removed", undoError.code);
    // Otherwise the same failure could take every day: a review waits for the next month, a paused habit for a week
    await (kind === "resume" ? setResume(supabase, userId, habit.id, addDays(today, 7)) : markReviewed(supabase, userId, habit.id, today)).catch((markError: unknown) => logError("habit talk not put off", markError));
    return null;
  }
}

// Before an option of such a card is carried out: the change is planned again, because saving a habit writes all its fields
// and it can have changed since. null = the option does not fit the habit any more.
export async function prepareHabitChoice(supabase: Db, userId: string, row: ChangeRow, index: number, access: Access, clock: SportClock): Promise<ChangeRow | null> {
  const { review, ...card } = row.card;
  const option = card.type === "choice" ? card.options[index] : undefined;
  if (!review || card.type !== "choice" || !option) return row;
  const ops = [...(row.ops as StoredOp[][])];
  const [op] = ops[index] ?? [];
  if (op?.kind === "app" && option.card) {
    const { values, archived } = op.input as { values?: { schedule: { timesPerWeek: number } }; archived?: boolean };
    try {
      const planned = await planAction(op.action, { id: refOf(review.habitId), ...(values ? { timesPerWeek: values.schedule.timesPerWeek } : { archived }) }, access.changeModules, { supabase, userId, clock });
      ops[index] = [planned.op];
      return { ...row, ops, card: { ...card, review, options: card.options.map((o, i) => (i === index ? { ...o, card: { ...option.card!, rows: planned.card.rows } } : o)) } };
    } catch (error) {
      if (error instanceof Refusal) return null;
      throw error;
    }
  }
  return row;
}

// After an option was carried out: only putting the habit off asks about it again. Never throws, because the change is
// there already.
export async function followHabitChoice(supabase: Db, userId: string, { card: { review } }: ChangeRow, index: number, today: IsoDate): Promise<void> {
  if (review) await setResume(supabase, userId, review.habitId, index === review.pauseOption ? inMonth(today) : null).catch((error: unknown) => logError("resume day not saved", error));
}

// The change made by putting a habit off was undone, or done again
export async function followHabitChange(supabase: Db, userId: string, { card: { parent } }: ChangeRow, isDone: boolean): Promise<void> {
  if (!parent) return;
  try {
    const choice = await loadRow(supabase, userId, parent);
    const { review, chosen } = choice?.card ?? {};
    if (review && chosen === review.pauseOption) await setResume(supabase, userId, review.habitId, isDone ? inMonth((await loadTripProfile(supabase, userId)).today) : null);
  } catch (error) {
    logError("resume day not saved", error);
  }
}
