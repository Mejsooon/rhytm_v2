// Learning for the agent: courses with lessons and blocks in the calendar, terms, books, genres and the yearly goal
import { z } from "zod";

import type { IsoDate } from "@/components/controls/calendar-math";
import { isoDateSchema } from "@/features/calendar/schemas";
import { addDays } from "@/features/calendar/view-range";
import { plain } from "@/features/food/library";
import { addBook, deleteBook, deleteGenre, saveGenre, setBookGoal, updateBook, type BookInput } from "@/features/learn/book-actions";
import { addCourse, changeCourse, deleteTerm, dropLessonTime, saveTerm, setTermDone, undoCourse, type CourseInput } from "@/features/learn/course-actions";
import { courseChange, lessonName, planLabel, type CourseChange } from "@/features/learn/course-model";
import { courseFromRow, loadCoursePlans } from "@/features/learn/load-learn";
import { COURSE_STATUS, PLATFORMS, type Book, type Course } from "@/features/learn/model";
import { BLOCK_MINUTES, GENRE_COLORS } from "@/features/learn/schemas";
import { plPlural } from "@/features/sport/model";
import type { Json } from "@/types/database";
import { dayText, Refusal } from "../changes/planned-change";
import { clean, time } from "../context/facts";
import { action, byRef, refOf, refSchema, type AppModule, type Env, type Part } from "./core";
import { pick } from "./pick";

const date = isoDateSchema;
const none = z.literal("none");
const start = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Godzina ma postać GG:MM.");
const minutesOf = (hour: string) => Number(hour.slice(0, 2)) * 60 + Number(hour.slice(3, 5));
const lessonText = z.string().trim().max(200);
const termName = z.string().trim().min(1).max(80);
const booksLink = { href: "/nauka", label: "Pokaż w Nauce" };
const coursesLink = { href: "/nauka/kursy", label: "Pokaż kursy" };
const joined = (parts: (string | false | null | undefined)[], separator = " · ") => parts.filter(Boolean).join(separator);
const read = <T>({ data, error }: { data: T; error: { code?: string } | null }, what: string): NonNullable<T> => {
  if (error || data == null) throw new Error(`Assistant action: ${what} ${error?.code}`);
  return data;
};

// Courses -------------------------------------------------------------------------------------------------------------

async function loadCourse(env: Env, ref: string): Promise<Course> {
  const { supabase, userId, clock } = env;
  const row = await byRef(env, "learn_courses", ref, "kurs");
  const plans = row.status === "active" ? await loadCoursePlans(supabase, userId, clock.today, clock.nowMin, [row.id]) : null;
  return courseFromRow({ ...row, learn_terms: [] }, plans?.get(row.id));
}

// What the changes, one after another, make of the course and of its blocks in the calendar
function simulate(course: Course, changes: CourseChange[], today: IsoDate) {
  let after = course;
  let touchesBlocks = false;
  // Future blocks end, or entries of the lesson log are lost
  let endsBlocks = false;
  let cutsLog = false;
  // Of a series that starts
  let blockMinutes: number | null = null;
  let isSame = true;
  for (const change of changes) {
    const { course: patch, log, blocks } = courseChange(after, change, today);
    after = { ...after, ...patch };
    if (Object.keys(patch).length > 0 || log || blocks) isSame = false;
    if (blocks) touchesBlocks = true;
    if (blocks === "end") endsBlocks = true;
    if (log?.op === "cut" || log?.op === "map") cutsLog = true;
    if ((blocks === "start" || blocks === "replace") && after.plan) blockMinutes = after.plan.durationMin;
  }
  return { after, touchesBlocks, endsBlocks, cutsLog, blockMinutes, isSame };
}

// The rows behind a change of a course. logs: entries that get other numbers, from the last one; null = all of the course.
type CourseRows = { id: string | null; logs: string[] | null; blocks: string[]; touchesBlocks: boolean; titles: string[]; blockMinutes: number | null };

async function courseRows({ supabase, userId, clock }: Env, course: Course, { after, touchesBlocks, blockMinutes }: ReturnType<typeof simulate>): Promise<CourseRows> {
  const isRenamed = after.title !== course.title;
  const links = touchesBlocks || isRenamed ? read(await supabase.from("learn_course_blocks").select("block_id").eq("user_id", userId).eq("course_id", course.id), "course blocks") : [];
  const blocks = links.map((x) => x.block_id);
  if (touchesBlocks && blocks.length > 0) {
    // The database puts these days back by itself, and then an undo would turn them into days cancelled by hand
    const skipped = read(await supabase.from("block_exceptions").select("block_id").eq("user_id", userId).in("block_id", blocks).gte("occurrence_date", clock.today).not("trip_id", "is", null).limit(1), "exceptions");
    if (skipped.length > 0) throw new Refusal("Część bloków tego kursu jest odwołana na czas wyjazdu. Zmień ten kurs w Nauce.");
  }
  return { id: course.id, logs: null, blocks, touchesBlocks, titles: [...new Set([course.title, after.title])], blockMinutes };
}

// The category "Kursy", which the first block makes, stays after an undo, as it does after "Cofnij" in the app
const courseParts = ({ id, logs, blocks, touchesBlocks, titles, blockMinutes }: CourseRows, made: string | undefined): Part[] => {
  const course = id ?? made;
  const ofBlocks = touchesBlocks ? blocks : [];
  return [
    { table: "learn_courses", column: "id", values: [course] },
    ...(id === null ? [{ table: "learn_terms", column: "course_id", values: [course] } satisfies Part] : []),
    // A number is taken only once in a course, so each entry goes back on its own, into a place that is already free
    ...(logs?.map((log): Part => ({ table: "learn_lesson_log", column: "id", values: [log] })) ?? [{ table: "learn_lesson_log", column: "course_id", values: [course] } satisfies Part]),
    { table: "blocks", column: "id", values: blocks },
    // A new series is known only by the title of the course and its length
    ...(blockMinutes !== null ? [{ table: "blocks", column: "title", values: titles, also: { duration_min: blockMinutes } } satisfies Part] : []),
    { table: "learn_course_blocks", column: "course_id", values: [course], key: ["block_id"] },
    { table: "project_blocks", column: "block_id", values: ofBlocks, key: ["block_id"] },
    { table: "block_exceptions", column: "block_id", values: ofBlocks, key: ["block_id", "occurrence_date"] },
    { table: "block_statuses", column: "block_id", values: ofBlocks, key: ["block_id", "occurrence_date"] },
    { table: "habit_blocks", column: "block_id", values: ofBlocks, key: ["habit_id", "valid_from"] },
    { table: "tasks", column: "block_id", values: ofBlocks },
  ];
};

const courseText = (c: Course, today: IsoDate) =>
  joined([COURSE_STATUS[c.status].toLowerCase(), `${c.done} z ${c.lessons.length} lekcji`, c.due && `termin ${dayText(c.due, today)}`, c.plan && `bloki ${planLabel(c.plan, "24")}, ${c.plan.durationMin} min`]);

type NewTerm = { name: string; date: IsoDate; startMin: number | null };
type CoursePlan = { rows: CourseRows; course: CourseInput | null; changes: CourseChange[]; terms: NewTerm[]; countsTime: boolean };

const saveCourse = action({
  signature:
    'save_course { id?: "#…", title?: tekst, platform?: Udemy|TryHackMe|Coursera|Cisco NetAcad|YouTube|Inna, lessons?: [nazwy po kolei] albo liczba lekcji bez nazw (zastępuje całą listę), add_lessons?: [nazwy na koniec listy], rename_lessons?: [{ number: numer lekcji od 1, name }], lesson_minutes?: 5–480 (długość jednej lekcji), due?: "RRRR-MM-DD"|"none", status?: plan|active|fin, done_lessons?: ile pierwszych lekcji jest zrobionych łącznie, count_time?: true|false (czy zrobione lekcje liczyć do dzisiejszego czasu nauki), blocks?: { days: [1–7] (1 = poniedziałek), start: "GG:MM", minutes: 30|45|60|90 }|"none" (stałe bloki w kalendarzu, gdy kurs trwa), terms?: [{ name, date: "RRRR-MM-DD", start?: "GG:MM" }] (tylko przy nowym kursie) } tworzy kurs z lekcjami i terminami albo zmienia istniejący. Nowy wymaga title i lessons. Wszystkie lekcje zrobione = kurs ukończony',
  schema: z.object({
    id: refSchema.nullish(),
    title: z.string().trim().min(1).max(120).nullish(),
    platform: z.enum(PLATFORMS).nullish(),
    lessons: z.union([z.array(lessonText).min(1).max(500), z.number().int().min(1).max(500)]).nullish(),
    add_lessons: z.array(lessonText).min(1).max(500).nullish(),
    rename_lessons: z.array(z.object({ number: z.number().int().min(1).max(500), name: lessonText })).min(1).max(500).nullish(),
    lesson_minutes: z.number().int().min(5).max(480).nullish(),
    due: z.union([date, none]).nullish(),
    status: z.enum(["plan", "active", "fin"]).nullish(),
    done_lessons: z.number().int().min(0).max(500).nullish(),
    count_time: z.boolean().nullish(),
    blocks: z
      .union([
        none,
        z.object({
          days: z.array(z.number().int().min(1).max(7)).min(1).max(7),
          start,
          minutes: z.number().refine((n) => BLOCK_MINUTES.includes(n), "Blok może trwać 30, 45, 60 albo 90 minut."),
        }),
      ])
      .nullish(),
    terms: z.array(z.object({ name: termName, date, start: start.nullish() })).max(20).nullish(),
  }),
  async plan(input, env) {
    const { today } = env.clock;
    const found = input.id ? await loadCourse(env, input.id) : null;
    if (found && input.terms?.length) throw new Refusal("Terminy istniejącego kursu dodaje save_term.");
    const terms = (input.terms ?? []).map((t): NewTerm => ({ name: t.name, date: t.date as IsoDate, startMin: t.start ? minutesOf(t.start) : null }));
    if (terms.some((t) => t.date < today)) throw new Refusal("Nowy termin nie może być w przeszłości.");

    if (input.lessons && input.rename_lessons) throw new Refusal("Podaj lessons albo rename_lessons, nie oba.");
    const given = typeof input.lessons === "number" ? Array.from({ length: input.lessons }, () => "") : input.lessons;
    const lessons = [...(given ?? found?.lessons ?? [])];
    for (const { number, name } of input.rename_lessons ?? []) {
      if (number > lessons.length) throw new Refusal(`Ten kurs ma ${plPlural(lessons.length, "lekcję", "lekcje", "lekcji")}.`);
      lessons[number - 1] = name;
    }
    lessons.push(...(input.add_lessons ?? []));
    if (lessons.length === 0) throw new Refusal("Nowy kurs potrzebuje lessons: nazw albo liczby lekcji.");
    if (lessons.length > 500) throw new Refusal("Kurs może mieć najwyżej 500 lekcji.");
    const done = input.done_lessons ?? null;
    if (done !== null && done > lessons.length) throw new Refusal(`Ten kurs ma ${plPlural(lessons.length, "lekcję", "lekcje", "lekcji")}.`);

    const title = input.title ?? found?.title;
    if (!title) throw new Refusal("Nowy kurs potrzebuje title.");
    const details = {
      title,
      platform: input.platform ?? found?.platform ?? "Inna",
      lessonMin: input.lesson_minutes ?? found?.lessonMin ?? 30,
      due: input.due === "none" ? null : ((input.due ?? found?.due ?? null) as IsoDate | null),
    };
    if (details.due !== null && details.due < today && details.due !== found?.due) throw new Refusal("Termin kursu nie może być w przeszłości.");
    const blocks = input.blocks && input.blocks !== "none" ? { days: [...new Set(input.blocks.days)].sort(), startMin: minutesOf(input.blocks.start), durationMin: input.blocks.minutes } : null;
    if (blocks && blocks.startMin + blocks.durationMin > 1440) throw new Refusal("Blok musi skończyć się przed północą.");

    const changes: CourseChange[] = [];
    let course: CourseInput | null = null;
    if (found) {
      if (input.title || input.platform || input.lesson_minutes || input.due) changes.push({ kind: "details", ...details });
      if (input.lessons || input.add_lessons || input.rename_lessons) changes.push({ kind: "lessons", lessons });
      // Before the status, so that a course that starts uses these blocks
      if (input.blocks) changes.push({ kind: "plan", plan: blocks });
    } else {
      course = { ...details, lessons, plan: blocks, status: input.status === "plan" || (!input.status && !blocks && !done) ? "plan" : "active" };
    }
    if (done !== null) changes.push({ kind: "progress", to: done });
    if (input.status && input.status !== course?.status) changes.push({ kind: "status", to: input.status });

    const from: Course = found ?? { ...course!, id: "", done: 0, finishedOn: null, nextBlock: null, terms: [], updatedAt: "" };
    const result = simulate(from, changes, today);
    if (found && result.isSame) throw new Refusal("Tak już jest.");
    const rows: CourseRows = found
      ? await courseRows(env, found, result)
      : { id: null, logs: null, blocks: [], touchesBlocks: false, titles: [title], blockMinutes: course!.status === "active" ? (blocks?.durationMin ?? null) : result.blockMinutes };
    const made: CoursePlan = { rows, course, changes, terms, countsTime: input.count_time ?? found !== null };
    return {
      input: made,
      name: clean(title),
      before: found ? joined([found.title !== title && clean(found.title), courseText(found, today)]) : "",
      after: joined([
        courseText(result.after, today),
        input.rename_lessons && `nowe nazwy lekcji: ${input.rename_lessons.map((x) => `${x.number}. ${clean(x.name)}`).join(", ")}`,
        terms.length > 0 && terms.map((t) => `${clean(t.name)} ${dayText(t.date, today)}`).join(", "),
      ]),
      needsClick:
        found != null &&
        ((result.endsBlocks && rows.blocks.length > 0) || result.cutsLog || lessons.length < found.lessons.length || Boolean(input.lessons && found.lessons.some((name, i) => name && name !== lessons[i]))),
      title: found ? "Kurs zmieniony" : "Kurs dodany",
      openTitle: found ? "Zmienić kurs?" : "Dodać kurs?",
      link: coursesLink,
    };
  },
  scope: ({ rows }, made) => courseParts(rows, made),
  async run({ rows, course, changes, terms, countsTime }) {
    let id = rows.id;
    const undos: Json[] = [];
    const failed = async (message?: string) => {
      // Of an old one the rows go back by themselves
      if (course) for (const undo of undos.reverse()) await undoCourse(undo);
      return { ok: false, message };
    };
    if (course) {
      const made = await addCourse(course);
      if (!made.ok) return made;
      id = made.id!;
      if (made.undo) undos.push(made.undo);
    }
    for (const change of changes) {
      const saved = await changeCourse(id!, change);
      if (!saved.ok) return failed(saved.message);
      if (saved.undo) undos.push(saved.undo);
      if (!countsTime && saved.logIds) {
        const dropped = await dropLessonTime(saved.logIds);
        if (!dropped.ok) return failed(dropped.message);
      }
    }
    for (const term of terms) {
      const saved = await saveTerm({ id: null, courseId: id!, ...term });
      if (!saved.ok) return failed(saved.message);
    }
    return { ok: true, id: id! };
  },
});

// Each of these entries is read and put back on its own
const MAX_SHIFTED = 60;

const deleteLesson = action({
  signature: 'delete_lesson { course: "#…", number: numer lekcji od 1 } usuwa lekcję z listy kursu, następne dostają numery o jeden niższe',
  schema: z.object({ course: refSchema, number: z.number().int().min(1).max(500) }),
  isRemoval: true,
  async plan({ course: ref, number }, env) {
    const course = await loadCourse(env, ref);
    if (number > course.lessons.length) throw new Refusal(`Ten kurs ma ${plPlural(course.lessons.length, "lekcję", "lekcje", "lekcji")}.`);
    if (course.lessons.length === 1) throw new Refusal("To ostatnia lekcja. Usuń cały kurs przez delete_course.");
    const changes: CourseChange[] = [{ kind: "removeLesson", index: number - 1 }];
    const rows = await courseRows(env, course, simulate(course, changes, env.clock.today));
    const shifted = read(
      await env.supabase.from("learn_lesson_log").select("id").eq("user_id", env.userId).eq("course_id", course.id).gte("lesson_no", number).order("lesson_no", { ascending: false }).limit(MAX_SHIFTED + 1),
      "lesson log",
    );
    if (shifted.length > MAX_SHIFTED) throw new Refusal("Po tej lekcji jest za dużo ukończonych. Usuwa się ją w Nauce.");
    const made: CoursePlan = { rows: { ...rows, logs: shifted.map((x) => x.id) }, course: null, changes, terms: [], countsTime: true };
    return { input: made, name: clean(lessonName(course, number - 1)), before: `lekcja ${number} kursu „${clean(course.title)}”`, title: "Lekcja usunięta", openTitle: "Usunąć lekcję?", link: coursesLink };
  },
  scope: ({ rows }) => courseParts(rows, undefined),
  run: ({ rows, changes }) => changeCourse(rows.id!, changes[0]),
});

const deleteCourse = action({
  signature: 'delete_course { id: "#…" } usuwa kurs (trafia do Kosza) razem z jego przyszłymi blokami w kalendarzu',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const course = await loadCourse(env, id);
    const rows = await courseRows(env, course, simulate(course, [{ kind: "delete" }], env.clock.today));
    return { input: { rows }, name: clean(course.title), before: courseText(course, env.clock.today), title: "Kurs usunięty", openTitle: "Usunąć kurs?", link: coursesLink };
  },
  scope: ({ rows }) => courseParts(rows, undefined),
  run: ({ rows }) => changeCourse(rows.id!, { kind: "delete" }),
});

// Terms ---------------------------------------------------------------------------------------------------------------

const termText = (day: IsoDate, startMin: number | null, today: IsoDate) => joined([dayText(day, today), startMin !== null && time(startMin)], " ");

const saveTermAction = action({
  signature:
    'save_term { id?: "#…", course?: nazwa albo "#…" kursu (tylko dla nowego), name?: tekst, np. "Egzamin", date?: "RRRR-MM-DD", start?: "GG:MM"|"none", done?: true|false } dodaje termin kursu (egzamin, zaliczenie, oddanie pracy) albo zmienia istniejący',
  schema: z.object({ id: refSchema.nullish(), course: z.string().trim().min(1).max(120).nullish(), name: termName.nullish(), date: date.nullish(), start: z.union([start, none]).nullish(), done: z.boolean().nullish() }),
  async plan(input, env) {
    const { today } = env.clock;
    const found = input.id ? await byRef(env, "learn_terms", input.id, "termin") : null;
    if (found && input.course) throw new Refusal("Terminu nie da się przenieść do innego kursu. Usuń go i dodaj nowy.");
    const courses = read(await env.supabase.from("learn_courses").select("id, title").eq("user_id", env.userId).is("deleted_at", null), "courses").map((c) => ({ id: c.id, name: c.title }));
    if (!found && !input.course) throw new Refusal(`Podaj course. Kursy: ${courses.map((c) => `„${clean(c.name)}”`).join(", ") || "nie ma żadnych"}.`);
    const course = found ? courses.find((c) => c.id === found.course_id) : pick(courses, input.course!, "Kursy");
    if (!course) throw new Refusal("Kurs tego terminu jest w Koszu.");
    const [name, on] = [input.name ?? found?.name, (input.date ?? found?.date) as IsoDate | undefined];
    if (!name || !on) throw new Refusal("Nowy termin potrzebuje name i date.");
    if (on < today && on !== found?.date) throw new Refusal("Termin nie może być w przeszłości.");
    const startMin = input.start === "none" ? null : input.start ? minutesOf(input.start) : (found?.start_min ?? null);
    const wasDone = Boolean(found?.done_at);
    const isEdited = !found || name !== found.name || on !== found.date || startMin !== found.start_min;
    const done = input.done == null || input.done === wasDone ? null : input.done;
    if (!isEdited && done === null) throw new Refusal("Tak już jest.");
    return {
      input: { term: { id: found?.id ?? null, courseId: course.id, name, date: on, startMin }, isEdited, done },
      name: clean(name),
      before: found ? joined([found.name !== name && clean(found.name), termText(found.date, found.start_min, today), wasDone && "zrobiony"]) : "",
      after: joined([!found && clean(course.name), termText(on, startMin, today), (done ?? wasDone) && "zrobiony"]),
      title: found ? "Termin zmieniony" : "Termin dodany",
      openTitle: found ? "Zmienić termin?" : "Dodać termin?",
      link: coursesLink,
    };
  },
  scope: ({ term }, made) => [{ table: "learn_terms", column: "id", values: [term.id ?? made] }],
  async run({ term, isEdited, done }) {
    let id = term.id;
    if (isEdited) {
      const saved = await saveTerm(term);
      if (!saved.ok) return saved;
      id = saved.id!;
    }
    if (done !== null) {
      const set = await setTermDone(id!, done);
      if (!set.ok) {
        // Of an old one the row goes back by itself
        if (term.id === null) await deleteTerm(id!);
        return set;
      }
    }
    return { ok: true, id: id! };
  },
});

const deleteTermAction = action({
  signature: 'delete_term { id: "#…" } usuwa termin kursu',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const found = await byRef(env, "learn_terms", id, "termin");
    return { input: { id: found.id }, name: clean(found.name), before: termText(found.date, found.start_min, env.clock.today), title: "Termin usunięty", openTitle: "Usunąć termin?", link: coursesLink };
  },
  scope: ({ id }) => [{ table: "learn_terms", column: "id", values: [id] }],
  run: ({ id }) => deleteTerm(id),
});

// Books ---------------------------------------------------------------------------------------------------------------

const BOOK_STATUS: Record<string, string> = { now: "czytana", want: "do przeczytania", read: "przeczytana", drop: "porzucona" };
const loadGenres = async ({ supabase, userId }: Env) =>
  read(await supabase.from("learn_genres").select("id, name, color").eq("user_id", userId).is("deleted_at", null).order("position", { ascending: true }), "genres");
type BookFacts = Pick<BookInput, "status" | "page" | "pages" | "rating" | "finishedOn">;
const bookText = (b: BookFacts, genre: string | null | undefined) =>
  joined([BOOK_STATUS[b.status], b.pages === null ? "bez liczby stron" : b.status === "now" || b.status === "drop" ? `strona ${b.page} z ${b.pages}` : `${b.pages} str.`, b.finishedOn && b.status === "read" && `skończona ${b.finishedOn}`, b.rating > 0 && `ocena ${b.rating}/5`, genre && clean(genre)], ", ");

const saveBook = action({
  signature:
    'save_book { id?: "#…", title?: tekst, author?: tekst, pages?: liczba stron, page?: strona, na której jest czytanie, status?: now|want|read|drop (czytana, do przeczytania, przeczytana, porzucona), rating?: 0–5, finished?: "RRRR-MM-DD" (tylko przeczytana, domyślnie dziś), genre?: nazwa gatunku|"none", note?: tekst } dodaje książkę, zapisuje postęp, kończy ją albo zmienia. Nowa wymaga title i pages',
  schema: z.object({
    id: refSchema.nullish(),
    title: z.string().trim().min(1).max(300).nullish(),
    author: z.string().trim().max(200).nullish(),
    pages: z.number().int().min(1).max(4999).nullish(),
    page: z.number().int().min(0).max(100_000).nullish(),
    status: z.enum(["now", "want", "read", "drop"]).nullish(),
    rating: z.number().int().min(0).max(5).nullish(),
    finished: date.nullish(),
    genre: z.string().trim().min(1).max(40).nullish(),
    note: z.string().max(5000).nullish(),
  }),
  async plan(input, env) {
    const { supabase, userId, clock } = env;
    const [found, genres] = await Promise.all([input.id ? byRef(env, "learn_books", input.id, "książka") : null, loadGenres(env)]);
    const title = input.title ?? found?.title;
    if (!title) throw new Refusal("Nowa książka potrzebuje title.");
    if (!found) {
      if (!input.pages) throw new Refusal("Nowa książka potrzebuje pages, liczby stron. Znajdź ją albo zapytaj.");
      const known = read(await supabase.from("learn_books").select("id, title").eq("user_id", userId).is("deleted_at", null), "books").find((b) => plain(b.title) === plain(title));
      if (known) throw new Refusal(`Książka „${clean(title)}” już jest: ${refOf(known.id)}. Zmień ją, podając id.`);
    }
    const pages = input.pages ?? found?.pages ?? null;
    const old = found?.status as Book["status"] | undefined;
    // A page means that the book is being read
    const status = input.status ?? (input.page && old !== "now" && old !== "read" ? "now" : (old ?? "want"));
    const page = status === "want" ? 0 : (input.page ?? found?.page ?? 0);
    if (pages === null && input.page) throw new Refusal("Ta książka nie ma liczby stron. Podaj też pages.");
    if (pages !== null && page > pages) throw new Refusal(`Ta książka ma ${pages} stron, a postęp to strona ${page}.`);
    if (input.finished && status !== "read") throw new Refusal("finished ma tylko książka ze status read.");
    if (input.finished && input.finished > clock.today) throw new Refusal("Data skończenia nie może być w przyszłości.");
    const finishedBefore = (found?.finished_on ?? null) as IsoDate | null;
    const finishedOn = status !== "read" ? finishedBefore : ((input.finished as IsoDate | null | undefined) ?? (old === "read" ? finishedBefore : clock.today));
    const genreId = input.genre === "none" ? null : input.genre ? pick(genres, input.genre, "Gatunki").id : (found?.genre_id ?? null);
    const book: BookInput = { title, author: input.author ?? found?.author ?? "", status, pages, page, genreId, rating: input.rating ?? found?.rating ?? 0, finishedOn, note: input.note ?? found?.note ?? "" };
    const genreOf = (id: string | null) => genres.find((g) => g.id === id)?.name;
    const before = found && joined([found.title !== title && clean(found.title), input.author != null && clean(found.author), bookText({ status: old!, page: found.page, pages: found.pages, rating: found.rating, finishedOn: finishedBefore }, genreOf(found.genre_id))]);
    return {
      input: { id: found?.id ?? null, book },
      name: clean(title),
      before: before ?? "",
      after: joined([input.author && clean(input.author), bookText({ ...book, page: status === "read" && pages !== null ? pages : page }, genreOf(genreId)), input.note && "z notatką"]),
      title: !found ? "Książka dodana" : status === "read" && old !== "read" ? "Książka skończona" : "Książka zmieniona",
      openTitle: !found ? "Dodać książkę?" : "Zmienić książkę?",
      link: booksLink,
    };
  },
  scope: ({ id }, made) => [{ table: "learn_books", column: "id", values: [id ?? made] }],
  run: ({ id, book }) => (id === null ? addBook(book) : updateBook(id, book)),
});

const deleteBookAction = action({
  signature: 'delete_book { id: "#…" } usuwa książkę (trafia do Kosza)',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const found = await byRef(env, "learn_books", id, "książka");
    return { input: { id: found.id }, name: clean(found.title), before: joined([found.author && clean(found.author), BOOK_STATUS[found.status]]), title: "Książka usunięta", openTitle: "Usunąć książkę?", link: booksLink };
  },
  scope: ({ id }) => [{ table: "learn_books", column: "id", values: [id] }],
  run: ({ id }) => deleteBook(id),
});

// In the order of GENRE_COLORS, named as on the screen
const COLOR_NAMES = ["szałwia", "las", "oliwka", "żółty", "pomarańcz", "cegła", "róż", "lawenda", "niebieski", "morski", "piasek", "grafit"] as const;

const saveGenreAction = action({
  signature: `save_genre { id?: "#…", name?: tekst, color?: ${COLOR_NAMES.join("|")} } dodaje gatunek książek albo zmienia istniejący`,
  schema: z.object({ id: refSchema.nullish(), name: z.string().trim().min(1).max(40).nullish(), color: z.enum(COLOR_NAMES).nullish() }),
  async plan(input, env) {
    const [found, genres] = await Promise.all([input.id ? byRef(env, "learn_genres", input.id, "gatunek") : null, loadGenres(env)]);
    const name = input.name ?? found?.name;
    if (!name) throw new Refusal("Nowy gatunek potrzebuje name.");
    if (plain(name) === "bez gatunku" || genres.some((g) => g.id !== found?.id && plain(g.name) === plain(name))) throw new Refusal(`Gatunek „${clean(name)}” już jest.`);
    const color = input.color ? GENRE_COLORS[COLOR_NAMES.indexOf(input.color)] : (found?.color ?? GENRE_COLORS.find((c) => !genres.some((g) => g.color === c)) ?? GENRE_COLORS[0]);
    if (found && found.name === name && found.color === color) throw new Refusal("Tak już jest.");
    return { input: { id: found?.id ?? null, name, color }, name: clean(name), before: found ? clean(found.name) : "", after: joined([clean(name), input.color && `kolor ${input.color}`]), title: found ? "Gatunek zmieniony" : "Gatunek dodany", openTitle: found ? "Zmienić gatunek?" : "Dodać gatunek?", link: booksLink };
  },
  scope: ({ id }, made) => [{ table: "learn_genres", column: "id", values: [id ?? made] }],
  run: (genre) => saveGenre(genre),
});

const deleteGenreAction = action({
  signature: 'delete_genre { id: "#…" } usuwa gatunek, jego książki zostają bez gatunku',
  schema: z.object({ id: refSchema }),
  isRemoval: true,
  async plan({ id }, env) {
    const found = await byRef(env, "learn_genres", id, "gatunek");
    return { input: { id: found.id }, name: clean(found.name), title: "Gatunek usunięty", openTitle: "Usunąć gatunek?", link: booksLink };
  },
  // The books keep it in the database, so it comes back with them
  scope: ({ id }) => [{ table: "learn_genres", column: "id", values: [id] }],
  run: ({ id }) => deleteGenre(id),
});

const setBookGoalAction = action({
  signature: "set_book_goal { books: 1–60 } ustawia, ile książek ta osoba chce przeczytać w tym roku",
  schema: z.object({ books: z.number().int().min(1).max(60) }),
  async plan({ books }, { supabase, userId }) {
    const { book_goal: now } = read(await supabase.from("learn_settings").select("book_goal").eq("user_id", userId).single(), "settings");
    if (now === books) throw new Refusal("Taki cel już jest.");
    return { input: { owner: userId, books }, name: "Cel książek na rok", before: String(now), after: String(books), title: "Cel zmieniony", openTitle: "Zmienić cel?", link: booksLink };
  },
  scope: ({ owner }) => [{ table: "learn_settings", column: "user_id", values: [owner], key: ["user_id"] }],
  run: ({ books }) => setBookGoal(books),
});

// The list ------------------------------------------------------------------------------------------------------------

// dates: by which a period finds it. isCurrent: shown without a filter
type Line = { text: string; dates: (string | null)[]; isCurrent: boolean };
const DAYS_BACK = 14;
// Of one kind without a filter
const MAX_LINES = 20;
const MAX_FOUND = 100;

export const learn: AppModule = {
  actions: {
    save_course: saveCourse,
    delete_lesson: deleteLesson,
    delete_course: deleteCourse,
    save_term: saveTermAction,
    delete_term: deleteTermAction,
    save_book: saveBook,
    delete_book: deleteBookAction,
    save_genre: saveGenreAction,
    delete_genre: deleteGenreAction,
    set_book_goal: setBookGoalAction,
  },
  async list(env, { from, to, name }) {
    const { supabase, userId, clock } = env;
    const { today } = clock;
    const [courseData, termData, bookData, genres, plans] = await Promise.all([
      supabase.from("learn_courses").select("*").eq("user_id", userId).is("deleted_at", null).order("created_at", { ascending: true }),
      supabase.from("learn_terms").select("*").eq("user_id", userId).is("deleted_at", null).order("date", { ascending: true }),
      supabase.from("learn_books").select("*").eq("user_id", userId).is("deleted_at", null).order("created_at", { ascending: false }),
      loadGenres(env),
      loadCoursePlans(supabase, userId, today, clock.nowMin),
    ]);
    const recent = addDays(today, -DAYS_BACK);
    const courses = read(courseData, "courses").map((row) => courseFromRow({ ...row, learn_terms: [] }, plans.get(row.id)));
    const titles = new Map(courses.map((c) => [c.id, clean(c.title)]));

    const courseLines = courses.map((c): Line => {
      const lessons = c.lessons.map((_, i) => `${i + 1}. ${clean(lessonName(c, i))}`);
      // The names of all lessons only when this course is asked for
      const shown = name ? `. Lekcje: ${lessons.join("; ")}` : c.done < lessons.length ? `. Następna lekcja: ${lessons[c.done]}` : "";
      const facts = joined([courseText(c, today).replaceAll(" · ", ", "), `lekcja ${c.lessonMin} min`, c.finishedOn && `ukończony ${c.finishedOn}`], ", ");
      return { text: `${refOf(c.id)} kurs „${clean(c.title)}” (${c.platform}): ${facts}${shown}`, dates: [c.due, c.finishedOn], isCurrent: c.status !== "fin" || c.finishedOn! >= recent };
    });
    const termLines = read(termData, "terms")
      .filter((t) => titles.has(t.course_id))
      .map((t): Line => ({
        text: `${refOf(t.id)} termin „${clean(t.name)}” (${titles.get(t.course_id)}): ${t.date}${t.start_min === null ? "" : ` ${time(t.start_min)}`}${t.done_at ? ", zrobiony" : ""}`,
        dates: [t.date],
        isCurrent: t.date >= recent && (!t.done_at || t.date >= today),
      }));
    const order = ["now", "want", "drop", "read"];
    const bookLines = read(bookData, "books")
      .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status))
      .map((b): Line => ({
        text: `${refOf(b.id)} książka „${clean(b.title)}”${b.author.trim() ? ` (${clean(b.author)})` : ""}: ${bookText({ status: b.status as Book["status"], page: b.page, pages: b.pages, rating: b.rating, finishedOn: b.finished_on as IsoDate | null }, genres.find((g) => g.id === b.genre_id)?.name)}${b.note.trim() ? `, notatka: ${clean(b.note, 160)}` : ""}`,
        dates: [b.finished_on],
        isCurrent: b.status === "now" || b.status === "want" || (b.finished_on !== null && b.finished_on >= recent),
      }));

    const cut = (lines: string[], max: number) => (lines.length > max ? [...lines.slice(0, max), `Dalszych nie ma tu dla długości: ${lines.length - max}. Znajdziesz je po nazwie.`] : lines);
    const genreLines = genres.length > 0 ? [`Gatunki książek: ${genres.map((g) => `${refOf(g.id)} ${clean(g.name)}`).join(", ")}`] : [];
    if (!from && !to && !name) return [...[courseLines, termLines, bookLines].flatMap((lines) => cut(lines.filter((x) => x.isCurrent).map((x) => x.text), MAX_LINES)), ...genreLines];
    const isIn = ({ dates }: Line) => (!from && !to) || dates.some((d) => d !== null && d >= (from ?? "0000") && d <= (to ?? "9999"));
    const wanted = plain(name ?? "");
    return cut([...courseLines, ...termLines, ...bookLines].filter(isIn).map((x) => x.text).filter((text) => plain(text).includes(wanted)), MAX_FOUND);
  },
};
