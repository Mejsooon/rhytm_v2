import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import { type BusySlot, cleanLessons, type CourseChange, suggestPlan } from "@/features/learn/course-model";
import type { BlockPlan, Book, BookStatus, Course, Genre, LearnData, Platform, Term } from "@/features/learn/model";
import { GENRE_COLORS } from "@/features/learn/schemas";
import { PRESETS } from "@/features/habits/presets";
import type { PhoneFunctions } from "@/features/phone/contract";

import { type HabitInput, inputOf as habitInputOf, newDraft as newHabitDraft } from "~/screens/habits/form-model";

import { lessonsText, NO_GENRE, pagesText } from "./model";

// Every form has one button, which says what is still missing
export type Read<Input> = { problem: string; input: Input };
const DAY_MIN = 1440;
export const MAX_LESSONS = 500;
export const MAX_DAYS_AHEAD = 730;
const MAX_PAGES = 4999;
const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : 0);

export type CourseDraft = { edit: Course | null; title: string; platform: Platform; count: string; raw: string | null; minutes: string; due: IsoDate | null; status: Course["status"]; hasPlan: boolean; plan: BlockPlan | null };
export const NEW_COURSE: CourseDraft = { edit: null, title: "", platform: "Udemy", count: "20", raw: null, minutes: "30", due: null, status: "plan", hasPlan: false, plan: null };
export const courseDraft = (course: Course): CourseDraft => ({ ...NEW_COURSE, edit: course, title: course.title, platform: course.platform, count: String(course.lessons.length), minutes: String(course.lessonMin), due: course.due, status: course.status });

// The chosen times, or free ones once the calendar is known
export const planOf = (plan: BlockPlan | null, busy: BusySlot[] | null, today: IsoDate) => plan ?? (busy && suggestPlan(busy, today));
export const planProblem = (plan: BlockPlan | null) => (!plan ? "Sprawdzam Kalendarz" : plan.days.length === 0 ? "Wybierz dzień bloku" : plan.startMin + plan.durationMin > DAY_MIN ? "Blok kończy się po północy" : "");

export type CourseInput = Parameters<PhoneFunctions["addCourse"]>[0];
type ReadCourse = Read<CourseInput> & { lessons: string[] | null; count: number; badMinutes: boolean };
export function readCourse(draft: CourseDraft, plan: BlockPlan | null): ReadCourse {
  const { edit, raw } = draft;
  const pasted = raw === null ? null : cleanLessons(raw);
  const count = pasted ? pasted.length : whole(draft.count);
  const hasCount = count >= 1 && count <= MAX_LESSONS;
  const names = pasted ?? edit?.lessons ?? [];
  const lessons = hasCount ? Array.from({ length: count }, (_, i) => names[i] ?? "") : [];
  const title = draft.title.trim();
  const lessonMin = whole(draft.minutes);
  const badMinutes = lessonMin < 5 || lessonMin > 480;
  const hasPlan = !edit && draft.hasPlan;
  const problem = !title ? "Wpisz nazwę kursu" : !hasCount ? `${pasted ? "Wklej" : "Podaj"} od 1 do ${MAX_LESSONS} lekcji` : badMinutes ? "Podaj od 5 do 480 minut" : hasPlan ? planProblem(plan) : "";
  const status = draft.status === "active" ? "active" : "plan";
  return { problem, lessons: pasted, count, badMinutes, input: { title, platform: draft.platform, lessonMin, due: draft.due, lessons, status, plan: hasPlan ? plan : null } };
}
// Only what is different, in the order in which the server has to do it
export function courseChanges({ edit, status }: CourseDraft, { title, platform, lessonMin, due, lessons }: CourseInput): CourseChange[] {
  if (!edit) return [];
  const isSame = title === edit.title && platform === edit.platform && lessonMin === edit.lessonMin && due === edit.due;
  const list = lessons.length === edit.lessons.length ? [] : [{ kind: "lessons" as const, lessons }];
  const state = status === edit.status ? [] : [{ kind: "status" as const, to: status }];
  // A longer list would first reopen a finished course as one in progress
  const isBackToPlan = edit.status === "fin" && status === "plan";
  return [...(isSame ? [] : [{ kind: "details" as const, title, platform, lessonMin, due }]), ...(isBackToPlan ? [...state, ...list] : [...list, ...state])];
}
export function listText(lessons: string[] | null): string {
  if (!lessons?.length) return "Tu zobaczysz, ile lekcji rozpoznaliśmy.";
  return `${lessonsText(lessons.length)}: ${lessons.slice(0, 2).map((name) => name || "bez nazwy").join(", ")}${lessons.length > 2 ? " i dalsze" : ""}`;
}

export type ListDraft = { course: Course; raw: string };
export const listDraft = (course: Course): ListDraft => ({ course, raw: course.lessons.some(Boolean) ? course.lessons.map((name, i) => name || `Lekcja ${i + 1}`).join("\n") : "" });
export function readList({ course, raw }: ListDraft) {
  const lessons = cleanLessons(raw);
  const problem = lessons.length === 0 ? "Wklej przynajmniej jedną lekcję" : lessons.length > MAX_LESSONS ? `Limit to ${MAX_LESSONS} lekcji` : "";
  const warning = lessons.length > 0 && lessons.length <= course.done && course.status !== "fin" ? `Masz już ${lessonsText(course.done)}. Po zapisie kurs będzie ukończony.` : null;
  return { problem, input: lessons, warning };
}

export type TermDraft = { edit: Term | null; courseId: string; name: string; date: IsoDate; startMin: number | null };
export const newTerm = ({ courses, today }: LearnData, courseId?: string): TermDraft => ({
  edit: null,
  courseId: courseId ?? (courses.find(({ status }) => status === "active") ?? courses.find(({ status }) => status !== "fin"))?.id ?? "",
  name: "",
  date: addDays(today, 7),
  startMin: null,
});
export const termDraft = (term: Term): TermDraft => ({ edit: term, courseId: term.courseId, name: term.name, date: term.date, startMin: term.startMin });
export const TERM_START = 1020;
export function readTerm({ edit, courseId, name, date, startMin }: TermDraft): Read<Parameters<PhoneFunctions["saveTerm"]>[0]> {
  return { problem: !name.trim() ? "Wpisz nazwę terminu" : !courseId ? "Wybierz kurs" : "", input: { id: edit?.id ?? null, courseId, name: name.trim(), date, startMin } };
}

export type BookDraft = { edit: Book | null; title: string; author: string; status: BookStatus; pages: string; page: string; genreId: string | null; rating: number; finishedOn: IsoDate | null; note: string };
export const newBook = ({ today }: LearnData): BookDraft => ({ edit: null, title: "", author: "", status: "want", pages: "", page: "", genreId: null, rating: 0, finishedOn: today, note: "" });
export const bookDraft = (book: Book, { genres, today }: LearnData): BookDraft => ({
  edit: book,
  title: book.title,
  author: book.author,
  status: book.status,
  pages: book.pages === null ? "" : String(book.pages),
  page: String(book.page),
  // A deleted genre is not among the choices
  genreId: genres.some(({ id }) => id === book.genreId) ? book.genreId : null,
  rating: book.rating,
  // An imported book may have been read nobody knows when
  finishedOn: book.status === "read" ? book.finishedOn : today,
  note: book.note,
});
export type BookInput = Parameters<PhoneFunctions["addBook"]>[0];
export function readBook(draft: BookDraft): Read<BookInput> & { badPage: boolean } {
  const { edit, status } = draft;
  const title = draft.title.trim();
  const typed = whole(draft.pages);
  // An imported book may stay without its pages, or with more of them than one can type
  const isOwn = edit !== null && (edit.pages === null ? draft.pages.trim() === "" : typed === edit.pages);
  const pages = isOwn ? edit.pages : typed;
  const at = whole(draft.page);
  const badPage = status === "now" && pages !== null && pages > 0 && at > pages;
  // Without the number of pages the server keeps the old page
  const isPageLost = status === "now" && pages === null && at !== (edit?.page ?? 0);
  const problem = !title ? "Wpisz tytuł" : !isOwn && typed < 1 ? "Podaj liczbę stron" : !isOwn && typed > MAX_PAGES ? `Podaj najwyżej ${MAX_PAGES} stron` : isPageLost ? "Podaj liczbę stron" : badPage ? `Książka ma tylko ${pagesText(pages)}` : "";
  const page = status === "read" ? (pages ?? 0) : status === "want" ? 0 : pages === null ? (edit?.page ?? 0) : Math.min(pages, at);
  // What this status does not show stays as it was
  const isRead = status === "read";
  return { problem, badPage, input: { title, author: draft.author.trim(), status, pages, page, genreId: draft.genreId, rating: isRead ? draft.rating : (edit?.rating ?? 0), finishedOn: isRead ? draft.finishedOn : (edit?.finishedOn ?? null), note: draft.note.trim() } };
}

export type FinishDraft = { book: Book; rating: number; finishedOn: IsoDate; note: string };
export const finishDraft = (book: Book, { today }: LearnData): FinishDraft => ({ book, rating: book.rating, finishedOn: today, note: book.note });

// `isNew`: the first digit replaces what is shown
export type PageDraft = { book: Book; text: string; isNew: boolean };
export const pageDraft = (book: Book): PageDraft => ({ book, text: String(book.page), isNew: true });
export function typePage({ text, isNew }: PageDraft, key: string): Partial<PageDraft> {
  if (key === "<") return { text: text.slice(0, -1), isNew: false };
  const before = isNew || text === "0" ? "" : text;
  return before.length >= 6 ? {} : { text: before + key, isNew: false };
}
export function readPage({ book, text }: PageDraft) {
  const pages = book.pages ?? 0;
  const page = Number(text || "0");
  const part = pages > 0 ? Math.min(1, page / pages) : 0;
  const isLast = page === pages;
  const added = page > book.page ? `, dziś +${page - book.page}` : "";
  return { problem: page > pages ? `Książka ma ${pagesText(pages)}` : "", input: page, part, isLast, note: page >= pages ? "ostatnia strona" : `${Math.round(part * 100)}%, zostało ${pagesText(pages - page)}${added}` };
}
export const movePage = ({ book, text }: PageDraft, by: number): Partial<PageDraft> => ({ text: String(Math.max(0, Math.min(book.pages ?? 0, Number(text || "0") + by))), isNew: true });

export type GenreColor = (typeof GENRE_COLORS)[number];
const COLOR_NAMES = ["szałwia", "las", "oliwka", "żółty", "pomarańcz", "cegła", "róż", "lawenda", "niebieski", "morski", "piasek", "grafit"];
export type GenreDraft = { edit: Genre | null; name: string; color: string };
export const genreColors = ({ genres }: LearnData, edit: Genre | null) =>
  GENRE_COLORS.map((value, i) => {
    const isUsed = genres.some(({ id, color }) => color === value && id !== edit?.id);
    return { value, isUsed, label: `Kolor ${COLOR_NAMES[i]}${isUsed ? ", już używany" : ""}` };
  });
export const genreDraft = (genre: Genre | null, data: LearnData): GenreDraft => ({ edit: genre, name: genre?.name ?? "", color: genre?.color ?? (genreColors(data, null).find(({ isUsed }) => !isUsed)?.value ?? GENRE_COLORS[0]) });
const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
export function readGenre({ edit, name, color }: GenreDraft, { genres }: LearnData): Read<Parameters<PhoneFunctions["saveGenre"]>[0]> {
  const isTaken = sameName(name, NO_GENRE.name) || genres.some((genre) => genre.id !== edit?.id && sameName(genre.name, name));
  return { problem: !name.trim() ? "Wpisz nazwę gatunku" : isTaken ? "Taki gatunek już jest" : "", input: { id: edit?.id ?? null, name: name.trim(), color } };
}

const READING = PRESETS.find(({ countsReading }) => countsReading);
export type HabitDraft = { name: string; minutes: string; remindMin: number; counts: boolean };
export const READING_HABIT: HabitDraft = { name: "Czytanie 20 min", minutes: "20", remindMin: 1290, counts: true };
export function readHabit({ name, minutes, remindMin, counts }: HabitDraft): Read<HabitInput> {
  const count = whole(minutes);
  const draft = { ...newHabitDraft(0, READING), name, hasAmount: true, qty: String(count), unit: "min", countsReading: counts, remindMin };
  return { problem: !name.trim() ? "Wpisz nazwę nawyku" : count < 1 || count > 480 ? "Podaj od 1 do 480 minut" : "", input: habitInputOf(draft, null, null) };
}
