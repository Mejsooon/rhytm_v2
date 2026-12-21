// The conversations about one habit that the assistant starts by itself: the monthly review, and the question about a habit
// that was put off for a month. The choice in them is an ordinary choice card, so every option can be undone.
import type { IsoDate } from "@/components/controls/calendar-math";
import { shiftDate } from "@/features/calendar/view-range";
import { loadHabitsPage } from "@/features/habits/load-habits";
import { archivedSince, scheduleOn, type Habit } from "@/features/habits/model";
import { plPlural, type SportClock } from "@/features/sport/model";
import { formatNumber, shortDay } from "@/features/sport/week-model";
import type { Access } from "../access";
import { planAction } from "../app-actions";
import type { ChoiceCard } from "../changes/cards";
import { insertRow, type ChangeRow, type StoredOp } from "../changes/change-store";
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

async function choiceOf(supabase: Db, userId: string, { habit, options }: HabitTalk, access: Access, clock: SportClock) {
  const planned = await Promise.all(options.map(({ action }) => action && planAction(action[0], action[1], access.changeModules, { supabase, userId, clock })));
  const card: ChoiceCard = {
    type: "choice", modules: ["habits"], title: "Co robimy z tym nawykiem?",
    options: options.map(({ label, text, title }, i) => ({ label, note: null, text, card: planned[i] && { ...planned[i].card, ...(title && { title }) } })),
  };
  return { card: { ...card, text: "", review: { habitId: habit.id, pauseOption: options.findIndex((o) => o.isPause) } }, ops: planned.map((p): StoredOp[] => (p ? [p.op] : [])) };
}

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
    else check(await supabase.from("assistant_habit_reviews").upsert({ user_id: userId, habit_id: habit.id, reviewed_on: today, resume_on: null }, { onConflict: "user_id,habit_id" }));
    await touch(supabase, userId, conversationId);
    return toDailyCard(data!, access);
  } catch (error) {
    console.error("Assistant habit talk not started", error instanceof Refusal ? "refused" : (error as Error).message);
    // The message and the return go with it. A choice left without a conversation is seen nowhere and purged at night.
    const { error: undoError } = await supabase.from("assistant_conversations").delete().eq("id", conversationId).eq("user_id", userId);
    if (undoError) console.error("Assistant habit talk not removed", undoError.code);
    return null;
  }
}

// Before an option of such a card is carried out: the change is planned again, because saving a habit writes all its fields
// and it can have changed since; and the day of the next question is set. null = the option does not fit the habit any more.
export async function prepareHabitChoice(supabase: Db, userId: string, row: ChangeRow, index: number, access: Access, clock: SportClock): Promise<ChangeRow | null> {
  const { review, ...card } = row.card;
  const option = card.type === "choice" ? card.options[index] : undefined;
  if (!review || card.type !== "choice" || !option) return row;
  const ops = [...(row.ops as StoredOp[][])];
  const [op] = ops[index] ?? [];
  let next = row;
  if (op?.kind === "app" && option.card) {
    const { values, archived } = op.input as { values?: { schedule: { timesPerWeek: number } }; archived?: boolean };
    try {
      const planned = await planAction(op.action, { id: refOf(review.habitId), ...(values ? { timesPerWeek: values.schedule.timesPerWeek } : { archived }) }, access.changeModules, { supabase, userId, clock });
      ops[index] = [planned.op];
      next = { ...row, ops, card: { ...card, review, options: card.options.map((o, i) => (i === index ? { ...o, card: { ...option.card!, rows: planned.card.rows } } : o)) } };
    } catch (error) {
      if (error instanceof Refusal) return null;
      throw error;
    }
  }
  // Before the change: a day left behind by a change that failed asks nothing, because the habit is not in the archive
  await setResume(supabase, userId, review.habitId, index === review.pauseOption ? inMonth(clock.today) : null);
  return next;
}
