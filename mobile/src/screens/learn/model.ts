import type { IsoDate } from "@/components/controls/calendar-math";
import { MONTHS_GENITIVE } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { type BusySlot, firstPlanDay, lessonName, planHits } from "@/features/learn/course-model";
import { type BlockPlan, type Book, BOOK_STATUS, type BookStatus, bookPct, challenge, type Course, courseInitials, coverColor, deadlines, genreShare, type LearnData, NO_AUTHOR, type Platform, PLATFORM_ICON, type Term, thousands } from "@/features/learn/model";
import { plPlural } from "@/features/sport/model";
import { dm, hoursText, localClock } from "@/features/travel/model";
import { foldText } from "@/features/pages/table-model";

import { dayName } from "~/screens/money/model";
import { capital, type Clock, clockText, joined, spanText, weekdayShort, weekdayShortOf } from "~/screens/today/words";
import { colors } from "~/theme";

export const NO_GENRE = { name: "Bez gatunku", color: "#d4d4d8" };
// White text on the lighter ones of the web is hard to read at this size
const DARKER: Record<string, string> = { "#0e7490": "#0b6377", "#4d7c0f": "#446d0d", "#b45309": "#a34a08", "#a435f0": "#8627c9" };
const darker = (color: string) => DARKER[color] ?? color;
export const coverOf = (id: string) => darker(coverColor(id));
export const platformColor = (platform: Platform) => darker(PLATFORM_ICON[platform].color);
export const tileOf = (course: Pick<Course, "platform" | "title">) => ({ text: courseInitials(course), color: platformColor(course.platform) });

const sum = (numbers: number[]) => numbers.reduce((all, one) => all + one, 0);
export const lessonsText = (n: number) => plPlural(n, "lekcja", "lekcje", "lekcji");
export const booksText = (n: number) => plPlural(n, "książka", "książki", "książek");
export const pagesText = (n: number) => `${thousands(n)} ${plPlural(n, "strona", "strony", "stron").replace(/^\d+ /, "")}`;
export const dateText = (day: IsoDate, today: IsoDate) => `${dm(day)}${day.slice(0, 4) === today.slice(0, 4) ? "" : `.${day.slice(0, 4)}`}`;
export const daysFrom = (day: IsoDate, today: IsoDate) => Math.round((Date.parse(day) - Date.parse(today)) / 86_400_000);
const inDays = (n: number) => (n === 0 ? "dziś" : n === 1 ? "jutro" : `za ${n} dni`);

// The saved copy can be from another day: the week ends today, and a block that has passed gives way to the next one
export function atNow(loaded: LearnData, now: Date): LearnData {
  const { today, nowMin } = localClock(loaded.timezone, now);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return loaded.week.find((day) => day.date === date) ?? { date, courses: 0, reading: 0 };
  });
  const nextOf = (course: Course) => {
    const { nextBlock: next, plan } = course;
    if (!next || next.date > today || (next.date === today && next.startMin >= nowMin)) return next;
    return plan && { date: firstPlanDay(plan, today, nowMin), startMin: plan.startMin };
  };
  return { ...loaded, today, nowMin, week, courses: loaded.courses.map((course) => ({ ...course, nextBlock: nextOf(course) })) };
}

export const isEmpty = (data: LearnData) => data.books.length + data.courses.length === 0;
export function weekText({ week }: LearnData): string {
  const [from, to] = [week[0].date, week[6].date];
  const month = (day: IsoDate) => MONTHS_GENITIVE[Number(day.slice(5, 7)) - 1];
  return `${Number(from.slice(8))}${from.slice(0, 7) === to.slice(0, 7) ? "" : ` ${month(from)}`}–${Number(to.slice(8))} ${month(to)}`;
}

const LEAST = 60;
export function weekChart(data: LearnData, picked: number | null) {
  const { week, today, goalHours } = data;
  const goal = goalHours * 60;
  const most = Math.max(LEAST, ...week.map(({ courses, reading }) => courses + reading));
  const [courses, reading] = [sum(week.map((day) => day.courses)), sum(week.map((day) => day.reading))];
  const total = courses + reading;
  const hasHabit = data.readingHabits.length > 0;
  const day = picked === null ? null : week[picked];
  const norm = Math.round(goal / 7);
  return {
    head: day
      ? { label: capital(dayName(day.date, today)), value: hoursText(day.courses + day.reading), note: joined(day.courses > 0 && `kursy ${hoursText(day.courses)}`, day.reading > 0 && `czytanie ${hoursText(day.reading)}`) || "bez nauki" }
      : { label: "Nauka przez ostatnie 7 dni", value: hoursText(total), note: total >= goal ? `cel ${goalHours} h zrobiony` : `zostało ${hoursText(goal - total)} do celu ${goalHours} h` },
    bars: week.map(({ date, courses: own, reading: read }) => ({ date, courses: own / most, reading: read / most, label: date === today ? "dziś" : weekdayShort(date) })),
    // Of the height of the chart
    norm: Math.min(1, norm / most),
    legend: { courses: `kursy ${hoursText(courses)}`, reading: hasHabit || reading > 0 ? `czytanie ${hoursText(reading)}` : "czytanie: brak nawyku", norm: `norma ${hoursText(norm)}` },
    about: `Nauka w 7 dniach: ${week.map((one) => `${dayName(one.date, today)} ${hoursText(one.courses + one.reading)}`).join(", ")}`,
  };
}

export function courseText(course: Course, { today, clock }: Pick<LearnData, "today" | "clock">) {
  const { done, lessons, nextBlock, due, status, finishedOn } = course;
  const isFinished = done >= lessons.length;
  const next = isFinished ? "Wszystko ukończone" : lessonName(course, done);
  return {
    source: `${course.platform}, ${lessonsText(lessons.length)}`,
    next,
    step: `Lekcja ${Math.min(done + 1, lessons.length)}, ok. ${course.lessonMin} min`,
    when: nextBlock ? `${dayName(nextBlock.date, today)}, ${clockText(nextBlock.startMin, clock)}` : "bez bloku w Kalendarzu",
    part: done / lessons.length,
    progress: `${done} z ${lessons.length}`,
    row: status === "fin" ? `ukończony${finishedOn ? ` ${dateText(finishedOn, today)}` : ""}` : status === "plan" ? (due ? `zacznij przed ${dateText(due, today)}` : "bez terminu") : `lekcja ${done + 1}, ${next}`,
    status: status === "active" ? "w trakcie" : status === "plan" ? "planowany" : `ukończony${finishedOn ? ` ${dateText(finishedOn, today)}` : ""}`,
  };
}

const URGENT_DAYS = 7;
const urgency = (days: number) => ({ isLate: days < 0, isSoon: days <= URGENT_DAYS, color: days < 0 ? colors.danger : days <= URGENT_DAYS ? colors.now : colors.secondary });
export const deadlineRows = (data: LearnData) =>
  deadlines(data.courses, data.today).map(({ course, term, date, startMin, days }) => ({
    id: term?.id ?? course.id,
    course,
    date,
    title: term ? joined(term.name, startMin !== null && clockText(startMin, data.clock)) : course.title,
    detail: term ? course.title : course.status === "plan" ? "ukończ kurs, nie zaczęty" : `ukończ kurs, zostało ${lessonsText(course.lessons.length - course.done)}`,
    when: days < 0 ? "po terminie" : inDays(days),
    ...urgency(days),
  }));
export function termText({ date, startMin, done }: Term, { today, clock }: LearnData) {
  const { isSoon, color } = urgency(daysFrom(date, today));
  return { when: joined(capital(dayName(date, today)), startMin !== null && clockText(startMin, clock)), isUrgent: !done && isSoon, color: done ? colors.secondary : color };
}

const WINDOW = 7;
// Around the next one, unless all are asked for
export function lessonRows(course: Course, hasAll: boolean) {
  const { lessons, done, status } = course;
  const from = hasAll ? 0 : Math.max(0, Math.min(done - 1, lessons.length - WINDOW + 1));
  return lessons.slice(from, hasAll ? undefined : from + WINDOW).map((_, i) => {
    const index = from + i;
    return { index, name: lessonName(course, index), isDone: index < done, isNext: index === done && status !== "fin" };
  });
}

// What a change of the progress says. `grew`: minutes added today by the server.
export function progressText(course: Course, to: number, grew = 0): string {
  const step = to - course.done;
  const added = step > 1 && grew > 0 ? `, +${hoursText(grew)} dziś` : "";
  if (to >= course.lessons.length) return `Kurs ukończony: ${course.title}${added}`;
  if (step > 1) return `Ukończono ${plPlural(step, "lekcję", "lekcje", "lekcji")}${added}`;
  return step > 0 ? `Ukończono: ${lessonName(course, to - 1)}` : `Cofnięto do lekcji ${to + 1}`;
}

export function planDays({ days }: Pick<BlockPlan, "days">): string {
  const names = [...days].sort((a, b) => a - b).map(weekdayShortOf);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} i ${names.at(-1)}` : (names[0] ?? "");
}
export const planText = (plan: BlockPlan, clock: Clock) => `${planDays(plan)}, ${clockText(plan.startMin, clock)}`;
export const planSpan = (plan: BlockPlan, { today, nowMin, clock }: LearnData, isActive: boolean) =>
  `${capital(planDays(plan))}, ${spanText(plan.startMin, plan.durationMin, clock)}, ${hoursText(plan.days.length * plan.durationMin)} tygodniowo, ${isActive ? `od ${dateText(firstPlanDay(plan, today, nowMin), today)}` : "od startu kursu"}`;
export function clashText(plan: BlockPlan, busy: BusySlot[], { today, clock }: Pick<LearnData, "today" | "clock">): string | null {
  const hits = planHits(plan, busy, today).map(({ day, title }) => {
    const slot = busy.find((one) => one.title === title && weekdayOf(one.day) === day && one.startMin < plan.startMin + plan.durationMin && one.endMin > plan.startMin);
    return `${capital(weekdayShortOf(day))}${slot ? ` ${spanText(slot.startMin, slot.endMin - slot.startMin, clock)}` : ""} zajmuje „${title}”.`;
  });
  return hits.length > 0 ? `${hits.join(" ")} Możesz zapisać mimo to.` : null;
}

export const COURSE_FILTERS: [Course["status"], string][] = [["active", "W trakcie"], ["plan", "Planowane"], ["fin", "Ukończone"]];
// Searching looks at every status
export function coursesOf({ courses }: LearnData, status: Course["status"], text: string) {
  const query = foldText(text);
  return courses.filter((course) => (query ? foldText(`${course.title} ${course.platform}`).includes(query) : course.status === status));
}
export const noCoursesText = (status: Course["status"], text: string) =>
  text.trim() ? `Nie ma kursu „${text.trim()}”.` : status === "fin" ? "Jeszcze żaden kurs nie jest ukończony." : status === "plan" ? "Nie masz planowanych kursów." : "Nie masz kursów w trakcie.";
export const certificates = ({ courses }: LearnData) => courses.filter(({ status }) => status === "fin").sort((a, b) => (b.finishedOn ?? "").localeCompare(a.finishedOn ?? ""));

export const BOOK_STATES: Record<BookStatus, string> = { now: "Czytam", want: "Do przeczytania", read: "Przeczytana", drop: "Porzucona" };
export const RATINGS = ["przesuń po gwiazdkach", "słaba", "taka sobie", "dobra", "bardzo dobra", "wybitna"];
const PAGES_A_DAY = 25;
export function bookText(book: Book) {
  const { pages, page, status, rating } = book;
  // null: imported without a number of pages
  const percent = bookPct(book);
  const left = (pages ?? 0) - page;
  const author = book.author || NO_AUTHOR;
  return {
    author,
    percent: `${percent ?? 0}%`,
    part: Math.min(1, (percent ?? 0) / 100),
    page: pages === null ? `${percent ?? 0}%` : String(page),
    ofPages: pages === null ? "bez stron" : `z ${pages}`,
    pages: pages === null ? "bez liczby stron" : pagesText(pages),
    left: pages === null ? "podaj liczbę stron" : left > 0 ? `zostało ${pagesText(left)}, ok. ${plPlural(Math.ceil(left / PAGES_A_DAY), "dzień", "dni", "dni")}` : "ostatnia strona",
    row: status === "read" ? (rating ? `${rating} z 5` : "bez oceny") : status === "want" ? "czeka" : "porzucona",
    about: joined(book.title, author, status === "now" ? `przeczytane ${percent ?? 0}%` : status === "read" ? joined("przeczytana", rating > 0 && `ocena ${rating} z 5`) : BOOK_STATUS[status].label.toLowerCase()),
  };
}

export type Sort = "recent" | "title" | "rating" | "date";
export const SORTS: [Sort, string][] = [["recent", "Ostatnio dodane"], ["title", "Tytuł A–Z"], ["rating", "Ocena"], ["date", "Data przeczytania"]];
export const BOOK_FILTERS: [BookStatus | "all", string][] = [["all", "Wszystkie"], ...(Object.entries(BOOK_STATUS) as [BookStatus, { label: string }][]).map(([status, { label }]): [BookStatus, string] => [status, label])];
const ORDER: BookStatus[] = ["now", "want", "read", "drop"];
export function booksOf({ books }: LearnData, filter: BookStatus | "all", text: string, sort: Sort): Book[] {
  const query = foldText(text);
  const byDate = (a: Book, b: Book) => (b.finishedOn ?? "").localeCompare(a.finishedOn ?? "");
  const compare: Record<Sort, (a: Book, b: Book) => number> = {
    title: (a, b) => a.title.localeCompare(b.title, "pl"),
    rating: (a, b) => b.rating - a.rating || byDate(a, b),
    date: byDate,
    recent: (a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status) || byDate(a, b) || b.createdAt.localeCompare(a.createdAt),
  };
  return books.filter((book) => (filter === "all" || book.status === filter) && (!query || foldText(`${book.title} ${book.author}`).includes(query))).sort(compare[sort]);
}
export const libraryText = ({ books }: LearnData) => `${booksText(books.length)}, ${pagesText(sum(books.map(({ pages }) => pages ?? 0)))}`;

// Books without a genre, or with a deleted one
export const genreOf = ({ genres }: LearnData, { genreId }: Pick<Book, "genreId">) => genres.find(({ id }) => id === genreId) ?? null;
export const withoutGenre = (data: LearnData) => data.books.filter((book) => !genreOf(data, book));

const TALL = 700;
const heightOf = (book: Book) => 0.62 + Math.min(1, (book.pages ?? 0) / TALL) * 0.38;
export const EMPTY_HEIGHT = 0.62;
export function yearOf(data: LearnData, picked: number | null = null) {
  const year = data.today.slice(0, 4);
  const month = Number(data.today.slice(5, 7)) - 1;
  const { read, goal, expected, missing, perMonth, months } = challenge(data);
  const places = Math.max(goal, read.length);
  const book = picked === null ? null : read[picked];
  const left = goal - read.length;
  const reading = data.books.filter(({ status }) => status === "now");
  const rated = data.books.filter(({ rating }) => rating > 0);
  const waiting = data.books.filter(({ status }) => status === "want");
  const earlier = [...new Set(rated.flatMap(({ finishedOn }) => (finishedOn && finishedOn.slice(0, 4) < year ? [finishedOn.slice(0, 4)] : [])))];
  const earlierText = earlier.length === 0 ? "" : earlier.length === 1 ? `, także z ${earlier[0]}` : ", także z poprzednich lat";
  const most = Math.max(1, ...months.map((all) => all.length));
  const isOnTrack = left <= 0 || missing === 0;
  const number = (value: number) => value.toFixed(1).replace(".", ",").replace(",0", "");
  return {
    year,
    count: `${read.length} z ${goal}`,
    head: book
      ? { title: book.title, isBook: true, note: joined(`skończona ${dateText(book.finishedOn!, data.today)}`, book.pages !== null && pagesText(book.pages), book.rating > 0 && `ocena ${book.rating}`) }
      : { title: `${read.length} z ${goal}`, isBook: false, note: picked !== null ? `Miejsce ${picked + 1} jeszcze czeka.` : left <= 0 ? "Cel osiągnięty." : `Zostało ${booksText(left)}, ok. ${number(perMonth ?? 0)} miesięcznie.` },
    shelf: Array.from({ length: places }, (_, i) => (read[i] ? { color: coverOf(read[i].id), height: heightOf(read[i]) } : null)),
    // Where the shelf should end today
    expected: Math.min(1, expected / places),
    pace: { text: left <= 0 ? "Możesz podnieść cel." : isOnTrack ? "Idziesz zgodnie z planem" : `Brakuje ${missing} do tempa na dziś`, color: isOnTrack ? colors.link : colors.now },
    about: read.length > 0 ? `Półka ${year}: ${read.map(({ title }) => title).join(", ")}` : `Półka ${year} jest pusta`,
    numbers: [
      { label: `Strony w ${year}`, value: thousands(sum(read.map(({ pages }) => pages ?? 0)) + sum(reading.map(({ page }) => page))), note: "z czytanymi teraz" },
      { label: "Średnia ocena", value: rated.length > 0 ? (sum(rated.map(({ rating }) => rating)) / rated.length).toFixed(1).replace(".", ",") : "–", note: plPlural(rated.length, "ocena", "oceny", "ocen") + earlierText },
      { label: "Czytam teraz", value: String(reading.length), note: reading.map((one) => bookText(one).percent).join(" i ") || "nic w trakcie" },
      { label: "Do przeczytania", value: String(waiting.length), note: pagesText(sum(waiting.map(({ pages }) => pages ?? 0))) },
    ],
    months: months.map((all, i) => ({ letter: "SLMKMCLSWPLG"[i], part: all.length / most, isNow: i === month, isAhead: i > month })),
    monthsAbout: `Skończone w miesiącach: ${months.flatMap((all, i) => (all.length > 0 ? [`${MONTHS_GENITIVE[i]} ${all.length}`] : [])).join(", ") || "jeszcze żadna"}`,
    genres: read.length > 0 ? genreShare(data).map(({ genre, n, pct }) => ({ id: genre?.id ?? "", ...(genre ?? NO_GENRE), count: n, percent: `${pct}%` })) : [],
  };
}
// With a book finished on `day`
export function challengeText(data: LearnData, book: Book, day: IsoDate): string {
  const year = data.today.slice(0, 4);
  const others = challenge(data).read.filter(({ id }) => id !== book.id).length;
  return `Wyzwanie ${year}: ${others + (day.startsWith(year) ? 1 : 0)} z ${data.bookGoal}`;
}
