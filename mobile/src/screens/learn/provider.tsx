import { usePathname, useRouter } from "expo-router";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";

import type { Book, Course, Genre, LearnData, Term } from "@/features/learn/model";
import { LIMIT_INFO, type LimitKind, limitTitle } from "@/features/plan/limits";
import { plPlural } from "@/features/sport/model";

import { limitParts } from "~/components/limit-sheet";
import { Place } from "~/components/place";
import { BackPill } from "~/components/round-buttons";
import { Sheet, type SheetParts } from "~/components/sheet";
import { Txt } from "~/components/text";
import { useToast } from "~/components/toast";
import { useScreen } from "~/data/screens";
import { Failed } from "~/screens/habits/provider";
import { colors } from "~/theme";
import { useNow } from "~/utils/use-now";

import { bookParts, finishParts, pageParts } from "./book-sheets";
import { blockParts, courseParts, lessonParts, listParts, termParts } from "./course-sheets";
import { type BookDraft, bookDraft, type CourseDraft, courseDraft, type FinishDraft, finishDraft, type GenreDraft, genreDraft, type HabitDraft, type ListDraft, listDraft, NEW_COURSE, newBook, newTerm, type PageDraft, pageDraft, READING_HABIT, type TermDraft, termDraft } from "./form-model";
import { fillParts, genreParts, genresParts } from "./genre-sheets";
import { atNow, type Sort, withoutGenre } from "./model";
import { addParts, certificateParts, goalParts, habitParts, sortParts } from "./small-sheets";
import { type LearnActions, useLearnActions } from "./use-learn-actions";
import { useSteps } from "./use-steps";

export type BlockDraft = { course: Course; plan: Course["plan"] };
export type LessonDraft = { course: Course; index: number; name: string };
type NewSheet =
  | { name: "add" }
  | { name: "course"; draft: CourseDraft }
  | { name: "block"; draft: BlockDraft }
  | { name: "term"; draft: TermDraft }
  | { name: "lesson"; draft: LessonDraft }
  | { name: "list"; draft: ListDraft }
  | { name: "book"; draft: BookDraft }
  | { name: "finish"; draft: FinishDraft }
  | { name: "page"; draft: PageDraft }
  | { name: "goal" }
  | { name: "habit"; draft: HabitDraft }
  | { name: "genres" }
  // `entry`: the book being typed, which comes back with the new genre
  | { name: "genre"; draft: GenreDraft; entry?: BookDraft }
  | { name: "fill"; ids: string[]; picked: Record<string, string> }
  | { name: "sort" }
  | { name: "certificates" }
  | { name: "limit"; kind: LimitKind; back?: Open };
type Open = NewSheet & { id: number };
type WithDraft = Extract<NewSheet, { draft: object }>;

type Value = {
  data: LearnData;
  actions: LearnActions;
  setLearnGoal: (hours: number) => void;
  setBookGoal: (count: number) => void;
  sort: Sort;
  openAdd: () => void;
  // null: a new one
  openCourse: (course: Course | null) => void;
  openBlock: (course: Course) => void;
  openTerm: (term: Term | null, courseId?: string) => void;
  openLesson: (course: Course, index: number) => void;
  openList: (course: Course) => void;
  openBook: (book: Book | null) => void;
  openFinish: (book: Book) => void;
  openPage: (book: Book) => void;
  openGoal: () => void;
  openHabit: () => void;
  openGenres: () => void;
  openGenre: (genre: Genre | null) => void;
  openFill: () => void;
  openSort: () => void;
  openCertificates: () => void;
};
const LearnContext = createContext<Value | null>(null);
export function useLearn(): Value {
  const value = useContext(LearnContext);
  if (!value) throw new Error("Outside of LearnProvider");
  return value;
}

// One copy of the module for all its screens
export function LearnProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { data: loaded, hasFailed, refresh } = useScreen("learn");
  const now = useNow();
  const data = useMemo(() => loaded && atNow(loaded, now), [loaded, now]);
  if (!data)
    return (
      <Place title="Nauka" left={<BackPill label="Moduły" accessibilityLabel="Wróć do modułów" onPress={() => router.dismissTo("/moduly")} />}>
        {hasFailed ? <Failed what="nauki" onRetry={() => void refresh()} /> : <Txt color={colors.secondary}>Wczytuję naukę.</Txt>}
      </Place>
    );
  return (
    <Content loaded={data} refresh={refresh}>
      {children}
    </Content>
  );
}

// For what happens after a wait: a late answer must not close a form opened since
function useLatest<Value>(value: Value) {
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);
  return useCallback(() => latest.current, []);
}

let nextId = 1;

const coursesOf = ({ courses }: LearnData) => courses;
const booksOf = ({ books }: LearnData) => books;
const termsOf = ({ courses }: LearnData) => courses.flatMap(({ terms }) => terms);

function Content({ loaded, refresh, children }: { loaded: LearnData; refresh: () => Promise<void>; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const toast = useToast();
  const [sheet, setSheet] = useState<Open | null>(null);
  const [openId, setOpenId] = useState(0);
  const [sort, setSort] = useState<Sort>("recent");
  const latestId = useLatest(openId);

  const show = (next: NewSheet) => {
    const id = nextId++;
    setSheet({ ...next, id });
    setOpenId(id);
  };
  const close = () => setOpenId((id) => (id === sheet?.id ? 0 : id));
  // In place of the open one, unless it was closed in the meantime
  const swap = (from: number, next: NewSheet) => {
    const id = nextId++;
    setSheet((now) => (now?.id === from ? { ...next, id } : now));
    setOpenId((now) => (now === from ? id : now));
  };
  const actions = useLearnActions(loaded, refresh, (kind) => {
    if (latestId() !== openId) return false;
    show({ name: "limit", kind, back: openId !== 0 && sheet ? sheet : undefined });
    return true;
  });
  const learnGoal = useSteps(loaded.goalHours, actions.setLearnGoal);
  const bookGoal = useSteps(loaded.bookGoal, actions.setBookGoal);
  const goalHours = learnGoal.value ?? loaded.goalHours;
  const goal = bookGoal.value ?? loaded.bookGoal;
  const data = useMemo(() => ({ ...loaded, goalHours, bookGoal: goal }), [loaded, goalHours, goal]);

  const latestData = useLatest(data);
  // With the values from the newest copy, unless something else was opened in the meantime
  const edit = <Item extends { id: string }>(listOf: (now: LearnData) => Item[], item: Item, open: (now: Item) => void) => {
    const from = latestId();
    actions.whenFresh(() => {
      const now = latestId() === from && listOf(latestData()).find(({ id }) => id === item.id);
      if (now) open(now);
    });
  };

  const value: Value = {
    data,
    actions,
    setLearnGoal: learnGoal.change,
    setBookGoal: bookGoal.change,
    sort,
    openAdd: () => show({ name: "add" }),
    openCourse: (course) => (course ? edit(coursesOf, course, (now) => show({ name: "course", draft: courseDraft(now) })) : show({ name: "course", draft: NEW_COURSE })),
    openBlock: (course) => edit(coursesOf, course, (now) => show({ name: "block", draft: { course: now, plan: now.plan } })),
    openTerm: (term, courseId) => (term ? edit(termsOf, term, (now) => show({ name: "term", draft: termDraft(now) })) : show({ name: "term", draft: newTerm(data, courseId) })),
    openLesson: (course, index) => edit(coursesOf, course, (now) => index < now.lessons.length && show({ name: "lesson", draft: { course: now, index, name: now.lessons[index] } })),
    openList: (course) => edit(coursesOf, course, (now) => show({ name: "list", draft: listDraft(now) })),
    openBook: (book) => (book ? edit(booksOf, book, (now) => show({ name: "book", draft: bookDraft(now, latestData()) })) : show({ name: "book", draft: newBook(data) })),
    openFinish: (book) => edit(booksOf, book, (now) => show({ name: "finish", draft: finishDraft(now, data) })),
    // Without a number of pages there is nothing to count to
    openPage: (book) => edit(booksOf, book, (now) => (now.pages === null ? show({ name: "book", draft: bookDraft(now, latestData()) }) : show({ name: "page", draft: pageDraft(now) }))),
    openGoal: () => show({ name: "goal" }),
    openHabit: () => show({ name: "habit", draft: READING_HABIT }),
    openGenres: () => show({ name: "genres" }),
    openGenre: (genre) => show({ name: "genre", draft: genreDraft(genre, data) }),
    openFill: () => show({ name: "fill", ids: withoutGenre(data).map(({ id }) => id), picked: {} }),
    openSort: () => show({ name: "sort" }),
    openCertificates: () => show({ name: "certificates" }),
  };

  const partsOf = (current: Open): SheetParts => {
    const { id } = current;
    const changer =
      <Name extends WithDraft["name"]>(name: Name) =>
      (next: Partial<Extract<WithDraft, { name: Name }>["draft"]>) =>
        setSheet((now) => (now?.id === id && now.name === name && "draft" in now ? ({ ...now, draft: { ...now.draft, ...next } } as Open) : now));
    // From the page of what was deleted
    const leave = () => {
      if (latestId() !== id) return;
      close();
      // A form can also be opened from a list
      if (!/\/(kurs|ksiazka)\//.test(pathname)) return;
      if (router.canGoBack()) router.back();
      else router.dismissTo("/moduly/nauka");
    };
    switch (current.name) {
      case "add":
        return addParts({ hasTerms: data.courses.some(({ status }) => status !== "fin"), onCourse: () => value.openCourse(null), onBook: () => value.openBook(null), onTerm: () => value.openTerm(null) });
      case "course":
        return courseParts({ draft: current.draft, change: changer("course"), close, onRemoved: leave });
      case "block":
        return blockParts({ draft: current.draft, change: changer("block"), close });
      case "term":
        return termParts({ draft: current.draft, change: changer("term"), close });
      case "lesson":
        return lessonParts({ draft: current.draft, change: changer("lesson"), close });
      case "list":
        return listParts({ draft: current.draft, change: changer("list"), close });
      case "book":
        return bookParts({ draft: current.draft, change: changer("book"), close, onRemoved: leave, onNewGenre: () => swap(id, { name: "genre", draft: genreDraft(null, data), entry: current.draft }) });
      case "finish":
        return finishParts({ draft: current.draft, data, change: changer("finish"), close });
      case "page":
        return pageParts({ draft: current.draft, change: changer("page"), close, onFinish: () => swap(id, { name: "finish", draft: finishDraft(current.draft.book, data) }) });
      case "goal":
        return goalParts();
      case "habit":
        return habitParts({ draft: current.draft, change: changer("habit"), close });
      case "genres":
        return genresParts();
      case "genre": {
        const { draft, entry } = current;
        return genreParts({ draft, change: changer("genre"), close, onSaved: (genreId) => swap(id, entry ? { name: "book", draft: { ...entry, genreId } } : { name: "genres" }) });
      }
      case "fill":
        return fillParts({
          ids: current.ids,
          picked: current.picked,
          onPick: (bookId, genreId) => setSheet((now) => (now?.id === id && now.name === "fill" ? { ...now, picked: genreId ? { ...now.picked, [bookId]: genreId } : Object.fromEntries(Object.entries(now.picked).filter(([one]) => one !== bookId)) } : now)),
          close,
        });
      case "sort":
        return sortParts({
          value: sort,
          onPick: (next) => {
            setSort(next);
            close();
          },
        });
      case "certificates":
        return certificateParts({
          onOpen: (courseId) => {
            close();
            router.push({ pathname: "/moduly/nauka/kurs/[id]", params: { id: courseId } });
          },
        });
      case "limit": {
        const { kind, back } = current;
        return limitParts({
          title: limitTitle(kind),
          amount: kind === "habits" ? plPlural(LIMIT_INFO.habits.limit, "nawyk", "nawyki", "nawyków") : `${LIMIT_INFO.learn.limit} w toku`,
          advice: kind === "habits" ? "Możesz też zwolnić miejsce: zarchiwizuj nawyk, którego już nie robisz." : "Możesz też zwolnić miejsce: skończ albo usuń kurs lub książkę, do których już nie wrócisz.",
          onPlans: () => {
            close();
            toast("Porównanie planów: jeszcze nie działa w tej wersji aplikacji.");
          },
          onClose: () => (back ? swap(id, back) : close()),
        });
      }
    }
  };
  const parts = sheet && partsOf(sheet);
  // A genre belongs to a list or to a book, so closing it goes back there, and the message about the limit to its form
  const dismiss = () => {
    if (sheet?.name === "limit" && sheet.back) return swap(sheet.id, sheet.back);
    if (sheet?.name !== "genre") return close();
    swap(sheet.id, sheet.entry ? { name: "book", draft: sheet.entry } : { name: "genres" });
  };
  return (
    <LearnContext value={value}>
      {children}
      {parts && (
        <Sheet open={openId === sheet?.id} onClose={dismiss} title={parts.title} subtitle={parts.subtitle} isTall={parts.isTall}>
          {parts.body}
        </Sheet>
      )}
    </LearnContext>
  );
}
