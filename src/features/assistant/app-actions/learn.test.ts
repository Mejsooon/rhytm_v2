import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { createClient } = vi.hoisted(() => ({ createClient: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));
vi.mock("next/server", () => ({ after: vi.fn() }));

import { exception, FRI, MON, NOW, TODAY, uid, WED } from "../changes/test-plan";
import { refOf } from "./core";
import { learn } from "./learn";
import { carryOut, envOf, openAccount, plan, quiet, tables, type Account } from "./test-actions";
import { book, byId, course, COURSE_BLOCK, DUNE, EXAM, FANTASY, GIT, last, LEARN, PYTHON, SAPIENS, seedLearnAccount, type Row } from "./test-learn";

let db: Account;
beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ["Date"] });
  quiet();
  db = openAccount();
  seedLearnAccount(db);
  createClient.mockImplementation(async () => db.client);
});
afterEach(() => void vi.useRealTimers());

// Carries it out, looks at the result, and everything goes back
async function roundTrip(name: string, input: object, look: () => void) {
  const before = tables(db, ...LEARN);
  const { planned, undo } = await carryOut(db, name, input);
  look();
  expect(tables(db, ...LEARN)).not.toEqual(before);
  expect(await undo()).toMatchObject({ ok: true });
  expect(tables(db, ...LEARN)).toEqual(before);
  return planned;
}
const python = () => byId("learn_courses", PYTHON);
const pythonLog = () => db.all("learn_lesson_log").filter((l) => l.course_id === PYTHON).map((l) => l.lesson_no);

describe("courses for the agent", () => {
  it("creates a course with lessons, blocks and terms in one go", async () => {
    const planned = await roundTrip("save_course", { title: "SQL", platform: "YouTube", lessons: ["SELECT", "JOIN", "Indeksy"], done_lessons: 1, blocks: { days: [3, 5], start: "19:00", minutes: 45 }, terms: [{ name: "Test", date: FRI, start: "12:00" }] }, () => {
      const made = last("learn_courses");
      expect(made).toMatchObject({ title: "SQL", done: 1, status: "active", platform: "YouTube" });
      expect(last("blocks")).toMatchObject({ title: "SQL", start_local: `${WED}T19:00:00`, duration_min: 45 });
      expect(last("learn_terms")).toMatchObject({ course_id: made.id, name: "Test", start_min: 720 });
      // Lessons done before are not today's study time
      expect(db.all("learn_lesson_log")).toHaveLength(3);
    });
    expect(planned.card.rows[0][2]).toContain("w trakcie · 1 z 3 lekcji · bloki śr i pt, 19:00, 45 min · Test pt. 20.11");
    await roundTrip("save_course", { title: "Krótki", lessons: 5 }, () => expect(last("learn_courses")).toMatchObject({ status: "plan", lessons: ["", "", "", "", ""] }));
  });

  it("ticks lessons, and the last one ends the course with its blocks", async () => {
    await roundTrip("save_course", { id: refOf(PYTHON), done_lessons: 4 }, () => {
      expect(python()).toMatchObject({ done: 4, status: "fin", finished_on: TODAY });
      expect(byId("blocks", COURSE_BLOCK).recurrence).toMatchObject({ until: "2026-11-16" });
      expect(db.all("tasks").some((t) => t.block_id === COURSE_BLOCK)).toBe(false);
      expect(pythonLog()).toEqual([1, 2, 3, 4]);
    });
    await roundTrip("save_course", { id: refOf(PYTHON), done_lessons: 1 }, () => expect(pythonLog()).toEqual([1]));
  });

  it("waits for a click when blocks, log entries or names of lessons would go", async () => {
    const needsClick = async (input: object) => (await plan(db, "save_course", { id: refOf(PYTHON), ...input })).needsClick;
    for (const input of [{ status: "fin" }, { status: "plan" }, { done_lessons: 4 }, { done_lessons: 1 }, { lessons: ["A", "B", "C", "D"] }, { blocks: "none" }]) expect(await needsClick(input), JSON.stringify(input)).toBe(true);
    for (const input of [{ add_lessons: ["Klasy"] }, { due: FRI }]) expect(await needsClick(input), JSON.stringify(input)).toBe(false);
  });

  it("adds and renames lessons, changes the title with its blocks, moves the blocks, starts a planned course", async () => {
    await roundTrip("save_course", { id: refOf(PYTHON), title: "Python 3", add_lessons: ["Klasy"], rename_lessons: [{ number: 3, name: "Słowniki" }], due: FRI }, () => {
      expect(python()).toMatchObject({ title: "Python 3", lessons: ["Start", "Pętle", "Słowniki", "Pliki", "Klasy"], due: FRI, platform: "Udemy", done: 3 });
      expect(byId("blocks", COURSE_BLOCK).title).toBe("Python 3");
    });
    await roundTrip("save_course", { id: refOf(PYTHON), blocks: { days: [2], start: "08:00", minutes: 30 } }, () => expect(last("blocks")).toMatchObject({ title: "Python", duration_min: 30, recurrence: { byWeekday: [2] } }));
    await roundTrip("save_course", { id: refOf(PYTHON), blocks: "none" }, () => expect(byId("blocks", COURSE_BLOCK).recurrence).toHaveProperty("until"));
    await roundTrip("save_course", { id: refOf(GIT), status: "active" }, () => expect(last("blocks")).toMatchObject({ title: "Git", duration_min: 45 }));
    await roundTrip("save_course", { id: refOf(GIT), status: "fin" }, () => expect(byId("learn_courses", GIT)).toMatchObject({ status: "fin", done: 2 }));
  });

  it("deletes a lesson, and an undo never gives one number to two entries", async () => {
    // As the unique index of the database
    const { from } = db.client;
    db.client.from = (table) => {
      const query = from(table);
      const { upsert } = query;
      if (table === "learn_lesson_log")
        query.upsert = (rows, o) => {
          for (const row of [rows].flat()) expect(db.all(table).some((x) => x.id !== row.id && x.lesson_no !== null && x.lesson_no === row.lesson_no)).toBe(false);
          return upsert(rows, o);
        };
      return query;
    };
    expect(await plan(db, "delete_lesson", { course: refOf(PYTHON), number: 1 })).toMatchObject({ needsClick: true });
    await roundTrip("delete_lesson", { course: refOf(PYTHON), number: 1 }, () => {
      expect(python()).toMatchObject({ lessons: ["Pętle", "", "Pliki"], done: 2 });
      expect(pythonLog()).toEqual([null, 1, 2]);
    });
  });

  it("deletes a course with its blocks", async () => {
    await roundTrip("delete_course", { id: refOf(PYTHON) }, () => {
      expect(python().deleted_at).not.toBeNull();
      expect(byId("blocks", COURSE_BLOCK).recurrence).toHaveProperty("until");
    });
  });

  it("adds, changes, ticks and deletes a term", async () => {
    await roundTrip("save_term", { course: "git", name: "Zaliczenie", date: MON, start: "09:30" }, () => expect(last("learn_terms")).toMatchObject({ course_id: GIT, start_min: 570 }));
    await roundTrip("save_term", { id: refOf(EXAM), date: MON, start: "none" }, () => expect(byId("learn_terms", EXAM)).toMatchObject({ name: "Egzamin", date: MON, start_min: null }));
    await roundTrip("save_term", { id: refOf(EXAM), done: true }, () => expect(byId("learn_terms", EXAM).done_at).not.toBeNull());
    await roundTrip("delete_term", { id: refOf(EXAM) }, () => expect(byId("learn_terms", EXAM).deleted_at).not.toBeNull());
  });
});

describe("books for the agent", () => {
  it("adds a book, saves progress, finishes and deletes one", async () => {
    await roundTrip("save_book", { title: "Deep Work", author: "Cal Newport", pages: 296, genre: "fantastyka" }, () => expect(last("learn_books")).toMatchObject({ status: "want", page: 0, genre_id: FANTASY }));
    await roundTrip("save_book", { id: refOf(DUNE), page: 40 }, () => expect(byId("learn_books", DUNE)).toMatchObject({ status: "now", page: 40, title: "Diuna" }));
    const planned = await roundTrip("save_book", { id: refOf(SAPIENS), status: "read", rating: 5, note: "Świetna" }, () => expect(byId("learn_books", SAPIENS)).toMatchObject({ status: "read", page: 300, rating: 5, finished_on: TODAY, note: "Świetna" }));
    expect(planned.card.title).toBe("Książka skończona");
    await roundTrip("delete_book", { id: refOf(DUNE) }, () => expect(byId("learn_books", DUNE).deleted_at).not.toBeNull());
  });

  it("keeps genres and the goal", async () => {
    await roundTrip("save_genre", { name: "Historia", color: "piasek" }, () => expect(last("learn_genres")).toMatchObject({ name: "Historia", color: "#a8a29e", position: 1 }));
    await roundTrip("save_genre", { id: refOf(FANTASY), name: "Fantasy" }, () => expect(byId("learn_genres", FANTASY)).toMatchObject({ name: "Fantasy", color: "#c9b3e6" }));
    await roundTrip("delete_genre", { id: refOf(FANTASY) }, () => expect(byId("learn_genres", FANTASY).deleted_at).not.toBeNull());
    await roundTrip("set_book_goal", { books: 20 }, () => expect(db.all("learn_settings")[0].book_goal).toBe(20));
  });
});

describe("learning for the agent", () => {
  it("says what is wrong", async () => {
    const refused = (name: string, input: object, reason: RegExp) => expect(plan(db, name, input)).rejects.toThrow(reason);
    await refused("save_course", { title: "SQL" }, /potrzebuje lessons/);
    await refused("save_course", { id: refOf(PYTHON), done_lessons: 9 }, /ma 4 lekcje/);
    await refused("save_course", { id: refOf(PYTHON), done_lessons: 3 }, /Tak już jest/);
    await refused("save_course", { id: refOf(PYTHON), blocks: { days: [1], start: "23:30", minutes: 60 } }, /przed północą/);
    await refused("save_course", { title: "SQL", lessons: 3, due: "2026-11-01" }, /przeszłości/);
    await refused("save_term", { name: "Test", date: FRI }, /Kursy: „Python”, „Git”/);
    await refused("save_book", { title: "Nowa" }, /pages/);
    await refused("save_book", { title: "diuna", pages: 100 }, /już jest: #/);
    await refused("save_book", { id: refOf(DUNE), page: 900 }, /ma 300 stron/);
    db.all("block_exceptions").push({ ...exception("x", "2026-11-26", null, { trip_id: uid("trip") }), block_id: COURSE_BLOCK });
    await refused("delete_course", { id: refOf(PYTHON) }, /na czas wyjazdu/);
  });

  it("a new course that cannot be finished leaves nothing behind", async () => {
    const before = tables(db, ...LEARN);
    const { rpc } = db.client;
    const undone: Row[] = [];
    let saves = 0;
    db.client.rpc = async (name, args) => {
      if (name === "undo_learn_course") undone.push((args as { p_undo: Row }).p_undo);
      if (name === "save_learn_course" && ++saves === 2) return { data: null, error: { code: "XX000", message: "down" } };
      if (name !== "undo_learn_course") return rpc(name, args);
      db.tables.learn_courses = db.all("learn_courses").filter((c) => c.id !== undone.at(-1)!.id);
      return { data: null, error: null };
    };
    await expect(carryOut(db, "save_course", { title: "SQL", lessons: 3, done_lessons: 1 })).rejects.toThrow(/Not carried out/);
    expect(undone).toHaveLength(1);
    expect(tables(db, ...LEARN)).toEqual(before);
  });

  it("lists current things with references, and the lessons of a course by its name", async () => {
    db.all("learn_books").push(book("Stara", { status: "read", finished_on: "2026-03-01", rating: 4 }));
    const lines = await learn.list(envOf(db), {});
    expect(lines).toEqual([
      `${refOf(PYTHON)} kurs „Python” (Udemy): w trakcie, 3 z 4 lekcji, bloki pn i cz, 19:00, 60 min, lekcja 30 min. Następna lekcja: 4. Pliki`,
      expect.stringContaining(`${refOf(GIT)} kurs „Git”`),
      `${refOf(EXAM)} termin „Egzamin” (Python): ${FRI} 10:00`,
      `${refOf(SAPIENS)} książka „Sapiens” (Autor): czytana, strona 120 z 300`,
      `${refOf(DUNE)} książka „Diuna” (Autor): do przeczytania, 300 str.`,
      `Gatunki książek: ${refOf(FANTASY)} Fantastyka`,
    ]);
    expect((await learn.list(envOf(db), { name: "python" }))[0]).toContain("Lekcje: 1. Start; 2. Pętle; 3. Lekcja 3; 4. Pliki");
    expect(await learn.list(envOf(db), { from: "2026-03-01", to: "2026-03-31" })).toEqual([expect.stringContaining("„Stara”")]);
  });
});
