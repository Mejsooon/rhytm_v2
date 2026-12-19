import { formatDatePl } from "@/components/controls/calendar-math";
import { bookPct, deadlines, type Course, type LearnData } from "@/features/learn/model";
import { daysBetween, relDays } from "@/features/projects/model";
import { plPlural } from "@/features/sport/model";
import { clean, hours, percent, sourceContext, time, type SourceContext } from "./facts";

export function learnContext(d: LearnData, { deep }: { deep: boolean }): SourceContext {
  const { today } = d;
  const active = d.courses.filter((c) => c.status === "active");
  const books = d.books.filter((b) => b.status === "now");
  const sum = (key: "courses" | "reading") => d.week.reduce((a, x) => a + x[key], 0);
  const studied = sum("courses") + sum("reading");
  const goal = d.goalHours * 60;

  const exams = deadlines(d.courses, today)
    .filter((x) => x.term !== null && x.days >= 0)
    .map((x) => `„${clean(x.term!.name)}” (${clean(x.course.title)}), ${formatDatePl(x.date)}${x.startMin === null ? "" : ` ${time(x.startMin)}`}, ${relDays(x.days)}.`);

  const course = (c: Course) => {
    const n = c.lessons.length;
    // One typed length for every lesson, so hours are an estimate
    const progress = n > 0 ? `${c.done} z ${n} lekcji (${percent(c.done, n)}%), zostało ok. ${hours((n - c.done) * c.lessonMin)} z ok. ${hours(n * c.lessonMin)}` : "bez lekcji";
    return `Kurs „${clean(c.title)}”: ${progress}, ${c.due ? `termin ${formatDatePl(c.due)} (${relDays(daysBetween(today, c.due))})` : "bez terminu"}.`;
  };

  return sourceContext("learn", { today, deep }, `${plPlural(active.length, "kurs", "kursy", "kursów")}, ${plPlural(books.length, "książka", "książki", "książek")}`, [
    `Kursy w trakcie: ${active.length}. Książki w czytaniu: ${books.length}.`,
    `Nauka w ostatnich 7 dniach: ${hours(studied)} (kursy ${hours(sum("courses"))}, czytanie ${hours(sum("reading"))}). Cel ${d.goalHours} h tygodniowo, ${studied >= goal ? "osiągnięty" : `brakuje ${hours(goal - studied)}`}.`,
    exams.length > 0 ? `Najbliższy egzamin: ${exams[0]}` : "Brak nadchodzących egzaminów.",
    ...active.map(course),
    ...books.map((b) => {
      const pct = bookPct(b);
      const progress = b.pages ? `strona ${b.page} z ${b.pages} (${pct}%)` : pct === null ? "bez liczby stron" : `${pct}%`;
      return `Książka „${clean(b.title)}”${b.author.trim() ? ` (${clean(b.author)})` : ""}: ${progress}.`;
    }),
    ...exams.slice(1).map((exam) => `Późniejszy egzamin: ${exam}`),
  ]);
}
