import { makeBook, makeCourse } from "@/features/learn/test-data";

import { bookDraft, courseChanges, courseDraft, NEW_COURSE, newBook, newTerm, pageDraft, planProblem, readBook, readCourse, readGenre, readHabit, readList, readPage, READING_HABIT, readTerm, typePage } from "./form-model";
import { learn } from "./sample-learn";

const course = learn.courses[0];
const changesOf = (change: object) => {
  const draft = { ...courseDraft(course), ...change };
  return courseChanges(draft, readCourse(draft, null).input);
};

it("reads a new course from a number and from a list", () => {
  const draft = { ...NEW_COURSE, title: " Rust " };
  expect(readCourse(NEW_COURSE, null).problem).toBe("Wpisz nazwę kursu");
  expect(readCourse({ ...draft, count: "0" }, null).problem).toContain("Podaj od 1");
  expect(readCourse({ ...draft, minutes: "3" }, null)).toMatchObject({ badMinutes: true });
  expect(readCourse({ ...draft, count: "2" }, null)).toMatchObject({ problem: "", input: { title: "Rust", lessons: ["", ""], plan: null } });
  expect(readCourse({ ...draft, raw: "1. Start 5:20\n2. Typy" }, null).input.lessons).toEqual(["Start", "Typy"]);
});

it("does not save a block without days or over midnight", () => {
  const plan = { days: [1], startMin: 1410, durationMin: 60 };
  expect(planProblem(null)).not.toBe("");
  expect(planProblem({ ...plan, days: [] })).toBe("Wybierz dzień bloku");
  expect(planProblem(plan)).toBe("Blok kończy się po północy");
  expect(planProblem({ ...plan, startMin: 1380 })).toBe("");
});

it("sends only the changed parts of a course", () => {
  expect(changesOf({})).toEqual([]);
  expect(changesOf({ minutes: "30" })).toEqual([{ kind: "details", title: course.title, platform: course.platform, lessonMin: 30, due: course.due }]);
  const [lessons, status] = changesOf({ count: "33", status: "plan" });
  expect(lessons).toMatchObject({ kind: "lessons", lessons: [...course.lessons, ""] });
  expect(status).toEqual({ kind: "status", to: "plan" });
});

it("takes a finished course back to the plan before its list grows", () => {
  const finished = { ...course, status: "fin" as const, done: course.lessons.length };
  const draft = { ...courseDraft(finished), status: "plan" as const, count: "40" };
  expect(courseChanges(draft, readCourse(draft, null).input).map(({ kind }) => kind)).toEqual(["status", "lessons"]);
});

it("warns when a pasted list ends the course", () => {
  expect(readList({ course, raw: "a\nb" }).warning).toContain("ukończony");
  expect(readList({ course: makeCourse(), raw: "a\nb" }).warning).toBeNull();
  expect(readList({ course, raw: " " }).problem).not.toBe("");
});

it("gives a term to the course in progress", () => {
  expect(newTerm(learn)).toMatchObject({ courseId: "jpt", date: "2026-11-24" });
  expect(readTerm({ ...newTerm(learn, "net"), name: " Egzamin " })).toMatchObject({ problem: "", input: { id: null, courseId: "net", name: "Egzamin" } });
});

it("reads a book by its status", () => {
  const draft = { ...newBook(learn), title: "Solaris", pages: "340" };
  expect(readBook({ ...draft, pages: "" }).problem).toBe("Podaj liczbę stron");
  expect(readBook({ ...draft, status: "now", page: "400" })).toMatchObject({ badPage: true });
  expect(readBook({ ...draft, status: "now", page: "40" }).input).toMatchObject({ page: 40, finishedOn: null });
  expect(readBook({ ...draft, status: "read", rating: 4 }).input).toMatchObject({ page: 340, rating: 4, finishedOn: "2026-11-17" });
});

it("keeps what an imported book does not know", () => {
  const book = makeBook({ status: "read", pages: null, page: 0, pct: 100, finishedOn: null });
  expect(readBook(bookDraft(book, learn))).toMatchObject({ problem: "", input: { pages: null, finishedOn: null } });
});

it("keeps the rating of a book that is not read any more", () => {
  const book = makeBook({ status: "drop", rating: 4, finishedOn: "2026-03-01" });
  expect(readBook(bookDraft(book, learn)).input).toMatchObject({ rating: 4, finishedOn: "2026-03-01" });
});

it("asks for the number of pages before a page is lost", () => {
  const draft = bookDraft(makeBook({ status: "now", pages: null, page: 0 }), learn);
  expect(readBook(draft).problem).toBe("");
  expect(readBook({ ...draft, page: "50" }).problem).toBe("Podaj liczbę stron");
});

it("types a page", () => {
  const draft = pageDraft(makeBook({ pages: 320, page: 142 }));
  expect(typePage(draft, "2")).toEqual({ text: "2", isNew: false });
  expect(typePage(draft, "<").text).toBe("14");
  expect(readPage({ ...draft, text: "321" }).problem).toContain("320");
  expect(readPage({ ...draft, text: "320" }).isLast).toBe(true);
  expect(readPage({ ...draft, text: "152" }).note).toContain("dziś +10");
});

it("does not repeat a genre", () => {
  const draft = { edit: null, name: " finanse ", color: "#6b9a78" };
  expect(readGenre(draft, learn).problem).toBe("Taki gatunek już jest");
  expect(readGenre({ ...draft, edit: learn.genres[2] }, learn).problem).toBe("");
});

it("makes a daily reading habit in minutes", () => {
  expect(readHabit(READING_HABIT)).toMatchObject({ problem: "", input: { name: "Czytanie 20 min" } });
  expect(readHabit({ ...READING_HABIT, minutes: "" }).problem).not.toBe("");
});
