import { useRef } from "react";

import type { CourseChange } from "@/features/learn/course-model";
import { lessonName } from "@/features/learn/course-model";
import { type BlockPlan, type Book, BOOK_STATUS, type Course, type Genre, type LearnData, type Term } from "@/features/learn/model";
import type { PhoneFunctions } from "@/features/phone/contract";
import type { LimitKind } from "@/features/plan/limits";
import { dm } from "@/features/travel/model";

import type { CallResult } from "~/api/call";
import { run } from "~/auth/session";
import { useToast } from "~/components/toast";
import { useSend } from "~/data/use-send";
import type { HabitInput } from "~/screens/habits/form-model";
import { clockText } from "~/screens/today/words";

import { type BookInput, type CourseDraft, courseChanges, type CourseInput, type FinishDraft, MAX_LESSONS } from "./form-model";
import { lessonsText, planText, progressText } from "./model";

type Answer<Name extends keyof PhoneFunctions> = Extract<ReturnType<PhoneFunctions[Name]>, { ok: true }>;
type BookPatch = Parameters<PhoneFunctions["patchBook"]>[1];

// `onFull`: the plan has no more places; false when it could not say so
export function useLearnActions(data: LearnData, refresh: () => Promise<void>, onFull: (kind: LimitKind) => boolean) {
  const toast = useToast();
  const { send, submit } = useSend(refresh, "Nie wiadomo, czy to się zapisało. Sprawdź w Nauce.", (result) => "limit" in result && result.limit !== undefined && onFull(result.limit as LimitKind));

  // Until the new copy comes, a form would open with the old values and write them back
  const settling = useRef<Promise<unknown> | null>(null);
  const settle = (change: Promise<unknown>) => {
    settling.current = change;
    return change.finally(() => {
      if (settling.current === change) settling.current = null;
    });
  };

  const undoing: ReturnType<typeof useSend>["undoing"] = (ask, onUndone) => void settle(send(ask, onUndone, { waits: true }));

  // A change says which version of the course it was made on, so the next one waits for the new copy
  const isChanging = useRef(false);
  async function changeCourse(course: Course, changes: CourseChange[], text: string | ((result: Answer<"changeCourse">) => string), onSaved?: () => void, canDropTime = false) {
    if (isChanging.current) return;
    isChanging.current = true;
    await settle(submit(
      () => run("changeCourse", course.id, changes, course.updatedAt),
      (result) => {
        const { undo, logIds } = result;
        const back = undo?.length ? () => undoing(() => run("undoCourse", undo)) : undefined;
        const drop = canDropTime && logIds?.length ? { label: "Nie licz czasu", onPress: () => undoing(() => run("dropLessonTime", logIds), () => toast("Czas tych lekcji nie jest liczony", back)) } : undefined;
        toast(typeof text === "string" ? text : text(result), back, "Cofnij", drop);
      },
      { onFresh: onSaved },
    )).finally(() => {
      isChanging.current = false;
    });
  }

  const changeBook = <Name extends "patchBook" | "finishBook" | "updateBook">(ask: () => Promise<CallResult<ReturnType<PhoneFunctions[Name]>>>, text: string, onSaved?: () => void) =>
    settle(submit(ask, (result) => {
      const { undo } = result as Answer<"patchBook">;
      toast(text, undo && (() => undoing(() => run("undoBook", undo))));
    }, { onFresh: onSaved }));

  return {
    whenFresh: (open: () => void) => void (settling.current ? settling.current.finally(open) : open()),
    setLearnGoal: (hours: number) => send(() => run("setLearnGoal", hours), undefined, { waits: true, noRetry: true }),
    setBookGoal: (count: number) => send(() => run("setBookGoal", count), undefined, { waits: true, noRetry: true }),

    addCourse: (input: CourseInput, onSaved: () => void) =>
      submit(
        () => run("addCourse", input),
        ({ undo }) => {
          onSaved();
          toast(`Dodano kurs: ${input.title}`, undo !== undefined ? () => undoing(() => run("undoCourse", [undo])) : undefined);
        },
        { once: true },
      ),
    editCourse(draft: CourseDraft, input: CourseInput, onSaved: () => void) {
      if (!draft.edit) return;
      const changes = courseChanges(draft, input);
      return changes.length > 0 ? changeCourse(draft.edit, changes, `Zapisano: ${input.title}`, onSaved) : onSaved();
    },
    startCourse: (course: Course) => changeCourse(course, [{ kind: "status", to: "active" }], `Zaczynasz: ${course.title}`),
    // `to`: how many lessons are done then
    setProgress: (course: Course, to: number) => changeCourse(course, [{ kind: "progress", to }], ({ grew }) => progressText(course, to, grew), undefined, to - course.done > 1),
    savePlan: (course: Course, plan: BlockPlan | null, onSaved: () => void) => changeCourse(course, [{ kind: "plan", plan }], plan ? `Blok nauki: ${planText(plan, data.clock)}` : "Usunięto blok nauki", onSaved),
    renameLesson: (course: Course, index: number, name: string, onSaved: () => void) =>
      changeCourse(course, [{ kind: "lessons", lessons: course.lessons.map((old, i) => (i === index ? name : old)) }], name ? `Zmieniono lekcję ${index + 1}` : `Lekcja ${index + 1} jest bez nazwy`, onSaved),
    removeLesson: (course: Course, index: number, onSaved: () => void) => changeCourse(course, [{ kind: "removeLesson", index }], `Usunięto: ${lessonName(course, index)}`, onSaved),
    addLesson(course: Course) {
      if (course.lessons.length >= MAX_LESSONS) return toast(`Kurs może mieć najwyżej ${MAX_LESSONS} lekcji.`);
      void changeCourse(course, [{ kind: "lessons", lessons: [...course.lessons, ""] }], `Dodano lekcję ${course.lessons.length + 1}`);
    },
    saveList: (course: Course, lessons: string[], onSaved: () => void) => changeCourse(course, [{ kind: "lessons", lessons }], `Zapisano listę: ${lessonsText(lessons.length)}`, onSaved),
    removeCourse: (course: Course, onSaved: () => void) => changeCourse(course, [{ kind: "delete" }], `Usunięto kurs: ${course.title}`, onSaved),

    saveTerm: (input: Parameters<PhoneFunctions["saveTerm"]>[0], onSaved: () => void) =>
      settle(submit(
        () => run("saveTerm", input),
        ({ id, before }) => {
          const undo = before ? () => undoing(() => run("undoTerm", before)) : id ? () => undoing(() => run("deleteTerm", id)) : undefined;
          toast(`${input.id ? "Zapisano" : "Dodano termin"}: ${input.name}, ${dm(input.date)}`, undo);
        },
        { once: input.id === null, onFresh: onSaved },
      )),
    checkTerm: ({ id, name, done }: Term) => submit(() => run("setTermDone", id, !done), () => toast(`${done ? "Cofnięto" : "Odhaczono"}: ${name}`, () => undoing(() => run("setTermDone", id, done)))),
    removeTerm: ({ id, name }: Term, onSaved: () => void) =>
      submit(
        () => run("deleteTerm", id),
        () => {
          onSaved();
          toast(`Usunięto termin: ${name}`, () => undoing(() => run("restoreTerm", id)));
        },
      ),

    addBook: (input: BookInput, onSaved: () => void) =>
      submit(
        () => run("addBook", input),
        ({ id }) => {
          onSaved();
          toast(`Dodano książkę: ${input.title}`, id ? () => undoing(() => run("deleteBook", id)) : undefined);
        },
        { once: true },
      ),
    editBook: ({ id }: Book, input: BookInput, onSaved: () => void) => changeBook<"updateBook">(() => run("updateBook", id, input), `Zapisano: ${input.title}`, onSaved),
    moveBook: ({ id, title }: Book, status: "now" | "want" | "drop") => changeBook<"patchBook">(() => run("patchBook", id, { status }), `${title}: ${BOOK_STATUS[status].label.toLowerCase()}`),
    rateBook: ({ id, title }: Book, rating: number) => changeBook<"patchBook">(() => run("patchBook", id, { rating }), `${title}: ocena ${rating} z 5`),
    setPage: ({ id, title }: Book, page: number, onSaved: () => void) => changeBook<"patchBook">(() => run("patchBook", id, { page }), `${title}: strona ${page}`, onSaved),
    // Saved at once from a list of books, without a message for each of them
    setGenre: ({ id }: Book, genreId: BookPatch["genreId"]) => send(() => run("patchBook", id, { genreId }), undefined, { waits: true }),
    finishBook: ({ book, rating, finishedOn, note }: FinishDraft, onSaved: () => void) => changeBook<"finishBook">(() => run("finishBook", book.id, { rating, finishedOn, note: note.trim() }), `Przeczytana: ${book.title}`, onSaved),
    removeBook: ({ id, title }: Book, onSaved: () => void) =>
      submit(
        () => run("deleteBook", id),
        () => {
          onSaved();
          toast(`Usunięto książkę: ${title}`, () => undoing(() => run("restoreBook", id)));
        },
      ),

    saveGenre: (input: Parameters<PhoneFunctions["saveGenre"]>[0], onSaved: (id: string) => void) =>
      submit(
        () => run("saveGenre", input),
        ({ id, before }) => {
          const saved = input.id ?? id;
          if (saved) onSaved(saved);
          const undo = before ? () => undoing(() => run("saveGenre", before)) : saved && !input.id ? () => undoing(() => run("deleteGenre", saved)) : undefined;
          toast(`${input.id ? "Zapisano" : "Dodano"} gatunek: ${input.name}`, undo);
        },
        { once: input.id === null },
      ),
    removeGenre: ({ id, name }: Genre) => submit(() => run("deleteGenre", id), () => toast(`Usunięto gatunek: ${name}`, () => undoing(() => run("restoreGenre", id)))),

    addReadingHabit: (input: HabitInput, remindMin: number, onSaved: () => void) =>
      submit(
        // Today shows only so many habits, and here nobody asks about it
        () => run("createHabit", input, { fitToday: true }),
        ({ id }) => {
          onSaved();
          toast(`Dodano nawyk: ${input.name}, ${clockText(remindMin, data.clock)}`, id ? () => undoing(() => run("discardHabit", id)) : undefined);
        },
        { once: true },
      ),
  };
}
export type LearnActions = ReturnType<typeof useLearnActions>;
