import { formatDatePl } from "@/components/controls/calendar-math";
import { bookPct, deadlines, type Course, type LearnData } from "@/features/learn/model";
import { daysBetween, relDays } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { clean, hours, percent, sourceContext, time, type Budget, type SourceContext } from "./facts";

export function learnContext(d: LearnData, { deep, maxChars }: Budget): SourceContext {
  const { today } = d;
  const active = d.courses.filter((c) => c.status === "active");
  const books = d.books.filter((b) => b.status === "now");
  const sum = (key: "courses" | "reading") => d.week.reduce((a, x) => a + x[key], 0);
  const studied = sum("courses") + sum("reading");
  const goal = d.goalHours * 60;

  // Course due dates too, or the nearest one would not be the nearest. A term whose hour has passed is over.
  const terms = deadlines(d.courses, today)
    .filter((x) => x.days > 0 || (x.days === 0 && (x.startMin === null || x.startMin >= d.nowMin)))
    .map((x) => `${x.term ? `„${clean(x.term.name)}” (${clean(x.course.title)})` : `ukończenie kursu „${clean(x.course.title)}”`}, ${formatDatePl(x.date)}${x.startMin === null ? "" : ` ${time(x.startMin)}`}, ${relDays(x.days)}.`);

  const course = (c: Course) => {
    const n = c.lessons.length;
    // One typed length for every lesson, so hours are an estimate
    const progress = n > 0 ? `${c.done} z ${n} lekcji (${percent(c.done, n)}%), zostało ok. ${hours((n - c.done) * c.lessonMin)} z ok. ${hours(n * c.lessonMin)}` : "bez lekcji";
    return `Kurs „${clean(c.title)}”: ${progress}, ${c.due ? `termin ${formatDatePl(c.due)} (${relDays(daysBetween(today, c.due))})` : "bez terminu"}.`;
  };

  return sourceContext("learn", { today, deep, maxChars }, `${plPlural(active.length, "kurs", "kursy", "kursów")}, ${plPlural(books.length, "książka", "książki", "książek")}`, [
    `Kursy w trakcie: ${active.length}. Książki w czytaniu: ${books.length}.`,
    `Nauka w ostatnich 7 dniach: ${hours(studied)} (kursy ${hours(sum("courses"))}, czytanie ${hours(sum("reading"))}). Cel ${d.goalHours} h tygodniowo, ${studied >= goal ? "osiągnięty" : `brakuje ${hours(goal - studied)}`}.`,
    terms.length > 0 ? `Najbliższy termin lub egzamin: ${terms[0]}` : "Brak nadchodzących terminów i egzaminów.",
    ...active.map(course),
    ...books.map((b) => {
      const pct = bookPct(b);
      const progress = b.pages ? `strona ${b.page} z ${b.pages} (${pct}%)` : pct === null ? "bez liczby stron" : `${pct}%`;
      return `Książka „${clean(b.title)}”${b.author.trim() ? ` (${clean(b.author)})` : ""}: ${progress}.`;
    }),
    ...terms.slice(1).map((term) => `Późniejszy termin lub egzamin: ${term}`),
  ]);
}
