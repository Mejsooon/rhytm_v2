import { formatDatePl, type IsoDate } from "@/components/controls/calendar-math";
import type { Kpi } from "@/components/kpi-row";
import { WEEKDAYS, WEEKDAYS_SHORT } from "@/features/calendar/pl";
import { addDays, weekdayOf } from "@/features/calendar/view-range";
import { formatDuration } from "@/features/habits/text";
import { formatMinutes, plPlural } from "@/features/sport/model";
import { formatClockTime } from "@/lib/time/timezones";

export const PLATFORMS = ["Udemy", "TryHackMe", "Coursera", "Cisco NetAcad", "YouTube", "Inna"] as const;
export type Platform = (typeof PLATFORMS)[number];
export const PLATFORM_ICON: Record<Platform, { short: string; color: string }> = {
  Udemy: { short: "UD", color: "#a435f0" },
  TryHackMe: { short: "TH", color: "#b91c1c" },
  Coursera: { short: "CO", color: "#1d4ed8" },
  "Cisco NetAcad": { short: "CC", color: "#0e7490" },
  YouTube: { short: "YT", color: "#dc2626" },
  Inna: { short: "KU", color: "#52525b" },
};
// From the platform, and for "Inna" the first two letters of the name
export const courseInitials = (c: Pick<Course, "platform" | "title">): string =>
  (c.platform === "Inna" && c.title.replace(/[^\p{L}]/gu, "").slice(0, 2).toUpperCase()) || PLATFORM_ICON[c.platform].short;

export type BookStatus = "now" | "want" | "read" | "drop";
// An imported book may have no author; then this is only a caption on the screen, while a new one gets it in its data
export const NO_AUTHOR = "Autor nieznany";
export const BOOK_STATUS: Record<BookStatus, { label: string; dot: string; bg: string; fg: string }> = {
  now: { label: "Czytam", dot: "#2643a8", bg: "#eef2fd", fg: "#2643a8" },
  want: { label: "Do przeczytania", dot: "#a1a1aa", bg: "#f4f4f5", fg: "#52525b" },
  read: { label: "Przeczytane", dot: "#3f7350", bg: "#ecf5ee", fg: "#2f5239" },
  drop: { label: "Porzucone", dot: "#b45309", bg: "#fdf4d7", fg: "#7a5a06" },
};
export type Book = {
  id: string;
  title: string;
  author: string;
  status: BookStatus;
  pages: number | null;
  page: number;
  // Only books imported from the old table, until they have a number of pages
  pct: number | null;
  rating: number;
  finishedOn: IsoDate | null;
  genreId: string | null;
  note: string;
  createdAt: string;
};
export type Genre = { id: string; name: string; color: string };
export type Term = { id: string; courseId: string; name: string; date: IsoDate; startMin: number | null; done: boolean };
// days: 1 = Monday … 7 = Sunday
export type BlockPlan = { days: number[]; startMin: number; durationMin: number };
export type Course = {
  id: string;
  title: string;
  platform: Platform;
  // An empty name = "Lekcja N"
  lessons: string[];
  done: number;
  lessonMin: number;
  due: IsoDate | null;
  status: "plan" | "active" | "fin";
  finishedOn: IsoDate | null;
  // Active: from the blocks in the Calendar, otherwise the times waiting for the start
  plan: BlockPlan | null;
  nextBlock: { date: IsoDate; startMin: number } | null;
  terms: Term[];
  updatedAt: string;
};
export const COURSE_STATUS: Record<Course["status"], string> = { active: "W trakcie", plan: "Planowane", fin: "Ukończone" };
export type StudyDay = { date: IsoDate; courses: number; reading: number };
export type LearnData = {
  today: IsoDate;
  nowMin: number;
  timezone: string;
  clock: "24" | "12";
  weekStart: "mon" | "sun";
  goalHours: number;
  bookGoal: number;
  books: Book[];
  genres: Genre[];
  courses: Course[];
  week: StudyDay[];
  weekLessons: { date: IsoDate; n: number }[];
  // Names of active habits with "Licz jako czytanie"
  readingHabits: string[];
};
// d is the line under the result, sub the small caption below it; bar in percent; rows and note go to the tooltip
export type Readout = {
  k: string;
  v: string;
  u: string;
  // v is a name, not a number
  name?: true;
  bar: number | null;
  d: string;
  // The end of `d` that stays visible when a long name does not fit
  dEnd?: string;
  tone: "up" | "dn" | null;
  sub: string;
  rows: { k: string; v: string }[];
  note: string;
};

// 200 → "3:20" and "3 h 20 min"
export const hm = formatDuration;
export const hmLong = formatMinutes;

const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);
const daysUntil = (date: IsoDate, today: IsoDate) => Math.round((Date.parse(date) - Date.parse(today)) / 86_400_000);
export const thousands = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, " ");
const dayMonth = (date: IsoDate) => formatDatePl(date).slice(0, 5);
const decimal = (n: number) => n.toFixed(1).replace(".", ",");

const COVERS = ["#2f5239", "#1d3b8f", "#9a3412", "#5b3b8c", "#7a5a06", "#0e7490", "#be185d", "#3f3f46", "#4d7c0f", "#b45309", "#1e40af"];
export function coverColor(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return COVERS[h % COVERS.length];
}

// 7 days up to today, ascending. Course and day: the larger of two numbers (blocks or lessons); without a course
// everything adds up.
export function studyWeek(i: {
  today: IsoDate;
  log: { courseId: string | null; date: IsoDate; minutes: number }[];
  blocks: { courseId: string | null; date: IsoDate; minutes: number }[];
  reading: { date: IsoDate; minutes: number }[];
}): StudyDay[] {
  return Array.from({ length: 7 }, (_, n) => {
    const date = addDays(i.today, n - 6);
    const log = i.log.filter((x) => x.date === date);
    const blocks = i.blocks.filter((x) => x.date === date);
    const minutes = (entries: typeof log, id: string | null) => sum(entries.filter((x) => x.courseId === id).map((x) => x.minutes));
    const courses = [...new Set([...log, ...blocks].map((x) => x.courseId))];
    return {
      date,
      courses: sum(courses.map((id) => (id === null ? minutes(log, id) + minutes(blocks, id) : Math.max(minutes(log, id), minutes(blocks, id))))),
      // Habit minutes may have a fraction
      reading: Math.round(sum(i.reading.filter((x) => x.date === date).map((x) => x.minutes))),
    };
  });
}

export function bookPct(b: Book): number | null {
  return b.pages ? Math.round((b.page / b.pages) * 100) : b.pct;
}

// read from the earliest finished; months: January … December
export function challenge(d: LearnData): { read: Book[]; goal: number; expected: number; missing: number; perMonth: number | null; months: Book[][] } {
  const [year, month, day] = d.today.split("-").map(Number);
  const read = d.books
    .filter((b) => b.status === "read" && b.finishedOn?.slice(0, 4) === d.today.slice(0, 4))
    .sort((a, b) => a.finishedOn!.localeCompare(b.finishedOn!));
  const goal = d.bookGoal;
  const daysInYear = daysUntil(`${year + 1}-01-01`, `${year}-01-01`);
  const expected = (goal * (daysUntil(d.today, `${year}-01-01`) + 1)) / daysInYear;
  const missing = expected - read.length;
  // Months until the end of the year including today, to half a month, at least one
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const months = Math.max(1, Math.round((12 - month + (daysInMonth - day + 1) / daysInMonth) * 2) / 2);
  return {
    read,
    goal,
    expected,
    missing: read.length < goal && missing >= 0.5 ? Math.ceil(missing) : 0,
    perMonth: read.length < goal ? Math.ceil(((goal - read.length) / months) * 10) / 10 : null,
    months: Array.from({ length: 12 }, (_, m) => read.filter((b) => Number(b.finishedOn!.slice(5, 7)) === m + 1)),
  };
}

// "No genre" goes last; d.genres has no deleted genres
export function genreShare(d: LearnData): { genre: Genre | null; n: number; pct: number }[] {
  const { read } = challenge(d);
  const known = new Set(d.genres.map((g) => g.id));
  const count = (genre: Genre | null) => {
    const n = read.filter((b) => (genre ? b.genreId === genre.id : b.genreId === null || !known.has(b.genreId))).length;
    return { genre, n, pct: Math.round((n / read.length) * 100) };
  };
  return [...d.genres.map(count).sort((a, b) => b.n - a.n), count(null)].filter((g) => g.n > 0);
}

// On the same day those without a time go last
export function deadlines(courses: Course[], today: IsoDate): { course: Course; term: Term | null; date: IsoDate; startMin: number | null; days: number }[] {
  return courses
    .filter((c) => c.status !== "fin")
    .flatMap((course) => [
      ...(course.due ? [{ course, term: null, date: course.due, startMin: null }] : []),
      ...course.terms.filter((t) => !t.done).map((term) => ({ course, term, date: term.date, startMin: term.startMin })),
    ])
    .sort((a, b) => a.date.localeCompare(b.date) || (a.startMin ?? 1440) - (b.startMin ?? 1440))
    .map((x) => ({ ...x, days: daysUntil(x.date, today) }));
}

export function inProgress(d: Pick<LearnData, "books" | "courses">): number {
  return d.books.filter((b) => b.status === "now").length + d.courses.filter((c) => c.status === "active").length;
}

// "11–17.11", and across a month "28.11–04.12"
export function weekLabel(week: Pick<StudyDay, "date">[]): string {
  const [from, to] = [week[0].date, week[6].date];
  return `${from.slice(0, 7) === to.slice(0, 7) ? Number(from.slice(8)) : dayMonth(from)}–${dayMonth(to)}`;
}

const shortDay = (date: IsoDate, today: IsoDate) => (date === today ? "dziś" : WEEKDAYS_SHORT[weekdayOf(date)]);
const quoted = (names: string[]) => names.map((n) => `„${n}”`).join(", ");

// The time studied in the 7 days up to today, the same tile in Books and Courses
function studyKpi(d: LearnData, rows: (courses: number, reading: number) => [string, string][], note: string): Kpi {
  const courses = sum(d.week.map((x) => x.courses));
  const reading = sum(d.week.map((x) => x.reading));
  const total = courses + reading;
  const goalMin = d.goalHours * 60;
  return {
    name: "Nauka w ostatnich 7 dniach",
    value: `${hm(total)} h`,
    text: total >= goalMin ? `cel ${d.goalHours} h osiągnięty` : `cel ${d.goalHours} h tygodniowo`,
    tip: { rows: rows(courses, reading), note },
  };
}

export function booksKpis(d: LearnData): Kpi[] {
  const year = d.today.slice(0, 4);
  const { read, goal, expected, missing } = challenge(d);
  const now = d.books.filter((b) => b.status === "now");
  const readPages = sum(read.map((b) => b.pages ?? 0));
  const pagesInProgress = sum(now.map((b) => (b.pages ? b.page : 0)));
  const short = (b: Book) => b.title.split(":")[0];
  const percent = (b: Book) => {
    const p = bookPct(b);
    return p === null ? "—" : `${p}%`;
  };

  const courses = sum(d.week.map((x) => x.courses));
  const reading = sum(d.week.map((x) => x.reading));
  const goalMin = d.goalHours * 60;
  const courseDays = d.week.filter((x) => x.courses > 0).map((x) => `${shortDay(x.date, d.today)} ${hm(x.courses)}`);
  const readingDays = d.week.filter((x) => x.reading > 0);
  // Consecutive days of the same length: "pt–pn po 20 min", otherwise a list of days
  const even = readingDays.length > 1 && readingDays.every((x, i) => x.reading === readingDays[0].reading && x.date === addDays(readingDays[0].date, i));
  const readingText = [
    d.readingHabits.length > 0 && `${d.readingHabits.length > 1 ? "nawyki" : "nawyk"} ${quoted(d.readingHabits)}`,
    even
      ? `${shortDay(readingDays[0].date, d.today)}–${shortDay(readingDays[readingDays.length - 1].date, d.today)} po ${hmLong(readingDays[0].reading)}`
      : readingDays.map((x) => `${shortDay(x.date, d.today)} ${hm(x.reading)}`).join(", "),
  ].filter(Boolean);

  return [
    {
      name: `Przeczytane w ${year}`,
      value: `${read.length} z ${goal}`,
      text: read.length >= goal ? "cel osiągnięty" : missing > 0 ? `o ${missing} mniej, niż zakłada plan` : "zgodnie z planem",
      tip: {
        rows: [
          ["Plan na dziś", `${decimal(expected)} książki`],
          ["Ostatnia", read.at(-1)?.title ?? "—"],
        ],
      },
    },
    {
      name: "Czytam teraz",
      value: plPlural(now.length, "książka", "książki", "książek"),
      text: now.map((b) => short(b).split(",")[0]).join(", ") || "nic w trakcie",
      tip: {
        rows: now.map((b) => [short(b), b.pages ? `str. ${b.page} z ${b.pages}` : percent(b)]),
        note:
          now.length === 0
            ? "Zacznij książkę z listy „Do przeczytania”."
            : d.readingHabits.length === 0
              ? "Książki liczą strony. Czas czytania doda nawyk „Licz jako czytanie”."
              : `Książki liczą strony. Czas czytania ${d.readingHabits.length > 1 ? "dodają nawyki" : "dodaje nawyk"} ${quoted(d.readingHabits)}.`,
      },
    },
    {
      name: "Przeczytane strony",
      value: thousands(readPages + pagesInProgress),
      text: `w ${year} roku`,
      tip: {
        rows: [
          ["Przeczytane w całości", `${thousands(readPages)} str.`],
          ["Z książek w trakcie", `${thousands(pagesInProgress)} str.`],
        ],
      },
    },
    studyKpi(
      d,
      () => [
        ["Kursy", hmLong(courses)],
        ["Czytanie", hmLong(reading)],
        [courses + reading < goalMin ? "Do celu brakuje" : "Ponad cel", hmLong(Math.abs(goalMin - courses - reading))],
      ],
      `Kursy: ${courseDays.join(", ") || "jeszcze nic"} (lekcje i bloki „Kursy” w Kalendarzu). Czytanie: ${
        readingText.join(", ") || "minuty z nawyku „Licz jako czytanie”, którego jeszcze nie masz"
      }. Ta sama liczba jest w Kursach.`,
    ),
  ];
}

// "środa 20:00", short "śr. 20:00". From the seventh day on, a weekday alone would mean the nearest one, so there is a
// date
export function blockLabel(b: { date: IsoDate; startMin: number }, d: Pick<LearnData, "today" | "clock">, short = false): string {
  const time = formatClockTime(Math.floor(b.startMin / 60), b.startMin % 60, d.clock);
  if (daysUntil(b.date, d.today) >= 7) return `${dayMonth(b.date)}, ${time}`;
  return `${short ? `${WEEKDAYS_SHORT[weekdayOf(b.date)]}.` : WEEKDAYS[weekdayOf(b.date)].toLowerCase()} ${time}`;
}

// The last chosen course, and when it is no longer active, the first active one
export function featuredCourse(courses: Course[], id?: string | null): Course | undefined {
  const active = courses.filter((c) => c.status === "active");
  return active.find((c) => c.id === id) ?? active[0];
}

export function coursesKpis(d: LearnData, featuredId?: string | null): Kpi[] {
  const active = d.courses.filter((c) => c.status === "active");
  const plan = d.courses.filter((c) => c.status === "plan").length;
  const finished = d.courses.filter((c) => c.status === "fin").length;
  const now = d.books.filter((b) => b.status === "now").length;
  const time = (min: number) => formatClockTime(Math.floor(min / 60), min % 60, d.clock);

  // The part before " — " is the number of the tile, the rest is in the tooltip
  const course = featuredCourse(d.courses, featuredId);
  const name = course?.lessons[course.done];
  const lesson = course ? name || `Lekcja ${course.done + 1}` : "";
  const block = course?.nextBlock;

  const lessons = sum(d.weekLessons.map((x) => x.n));
  const terms = deadlines(d.courses, d.today);
  const term = terms.find((x) => x.days >= 0);
  const termTime = term && term.startMin !== null ? `, ${time(term.startMin)}` : "";

  const reading = sum(d.week.map((x) => x.reading));
  const noHabit = d.readingHabits.length === 0 && reading === 0;
  const readingDays = d.week.filter((x) => x.reading > 0).map((x) => x.reading);
  const evenText = readingDays.length > 0 && readingDays.every((m) => m === readingDays[0]) ? `, ${readingDays.length} × ${hmLong(readingDays[0])}` : "";
  const readingSource = noHabit
    ? "minuty z nawyku „Licz jako czytanie”, którego jeszcze nie masz"
    : `minuty z ${d.readingHabits.length > 1 ? "nawyków" : "nawyku"} ${quoted(d.readingHabits) || "„Licz jako czytanie”"}${evenText}`;

  return [
    {
      name: "Kursy w trakcie",
      value: String(active.length),
      text: plan > 0 ? plPlural(plan, "planowany", "planowane", "planowanych") : "żaden nie czeka",
      tip: {
        rows: [
          ["Ukończone", String(finished)],
          ["Czytane książki", String(now)],
          ["Licznik „Nauka”", String(inProgress(d))],
        ],
        note: "Kursy w trakcie razem z czytanymi książkami dają licznik „Nauka” w pasku bocznym.",
      },
    },
    {
      name: "Następna lekcja",
      value: course ? lesson.split(" — ")[0] : "—",
      text: course ? `${block ? blockLabel(block, d) : "bez bloku"}, ${course.lessonMin} min` : "brak kursu w trakcie",
      tip: {
        rows: course
          ? [
              ["Kurs", course.title],
              ["Lekcja", `${course.done + 1} z ${course.lessons.length}`],
              ...(lesson.includes(" — ") ? [["Temat", lesson] as [string, string]] : []),
            ]
          : [],
        note: !course ? "Zacznij kurs, żeby zaplanować lekcję." : block ? "Blok „Kursy” w Kalendarzu." : "Termin ustawisz w panelu kursu: Wszystkie lekcje → Bloki nauki.",
      },
    },
    {
      name: "Najbliższy termin",
      value: term ? (term.days === 0 ? "dziś" : plPlural(term.days, "dzień", "dni", "dni")) : "—",
      text: term ? `${term.term?.name ?? `ukończ „${term.course.title}”`}, ${dayMonth(term.date)}` : terms.length > 0 ? `${terms.length} po terminie` : "brak terminów",
      tip: {
        rows: term
          ? [
              ["Kurs", term.course.title],
              ["Termin", formatDatePl(term.date) + termTime],
              ["Wszystkich terminów", String(terms.length)],
            ]
          : [],
        note: term ? "" : terms.length > 0 ? "Wszystkie terminy już minęły." : "Żaden kurs nie ma terminu.",
      },
    },
    studyKpi(
      d,
      (courses) => [
        ["Kursy", hmLong(courses)],
        ["Czytanie", noHabit ? "brak nawyku" : hmLong(reading)],
        ["Ukończone lekcje", String(lessons)],
      ],
      `Kursy to lekcje i bloki „Kursy” w Kalendarzu, czytanie to ${readingSource}. Ta sama liczba jest w Książkach.`,
    ),
  ];
}
