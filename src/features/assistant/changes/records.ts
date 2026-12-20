// Entries of Money, Learning and Travel that the assistant can add, and the progress of a book: carried out, compared
// and undone with the actions of their screens.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addBook, deleteBook, patchBook } from "@/features/learn/book-actions";
import { deleteTerm, saveTerm } from "@/features/learn/course-actions";
import { addTransaction, discardTransaction } from "@/features/money/actions";
import { deletePoint, savePoint } from "@/features/travel/actions";
import type { Db } from "./change-store";
import type { ResolvedOp } from "./operations";

// Only a book that is not finished yet: finishing one asks for a rating
export type BookProgress = { status: "now" | "want" | "drop"; page: number };
// amount: in hundredths. name: of the entry itself, as it was typed
export type RecordOp =
  | { kind: "add_transaction"; name: string; type: "expense" | "income"; amount: number; date: IsoDate; categoryId: string | null; accountId: string }
  | { kind: "add_book"; name: string; author: string; status: "now" | "want"; pages: number | null }
  | { kind: "update_book"; name: string; bookId: string; before: BookProgress; after: BookProgress }
  | { kind: "add_term"; name: string; courseId: string; date: IsoDate; startMin: number | null }
  // pointId: made together with the card; day: of the trip, from 1
  | { kind: "add_trip_point"; name: string; tripId: string; pointId: string; day: number; startMin: number | null; endMin: number | null };
export type RecordKind = RecordOp["kind"];

const KINDS: readonly string[] = ["add_transaction", "add_book", "update_book", "add_term", "add_trip_point"] satisfies RecordKind[];
export const isRecordOp = (op: ResolvedOp): op is RecordOp => KINDS.includes(op.kind);

type Env = { supabase: Db; userId: string };
type Result = { ok: boolean; message?: string; id?: string };

const read = <T>({ data, error }: { data: T; error: { code: string } | null }): T => {
  if (error) throw new Error(`Assistant change: entry ${error.code}`);
  return data;
};

// The fields that a person can edit later. null = there is no such entry (any more).
export async function readRecord({ supabase, userId }: Env, op: RecordOp, id: string | undefined): Promise<unknown[] | null> {
  if (!id) return null;
  switch (op.kind) {
    case "add_transaction": {
      const row = read(await supabase.from("money_transactions").select("kind, date, description, amount, category_id, account_id").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle());
      return row && [row.kind, row.date, row.description, Number(row.amount), row.category_id, row.account_id];
    }
    case "add_book": {
      const row = read(await supabase.from("learn_books").select("title, author, status, pages, page, rating, note").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle());
      return row && [row.title, row.author, row.status, row.pages, row.page, row.rating, row.note];
    }
    case "update_book": {
      const row = read(await supabase.from("learn_books").select("status, page").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle());
      return row && [row.status, row.page];
    }
    case "add_term": {
      const row = read(await supabase.from("learn_terms").select("name, date, start_min, done_at").eq("id", id).eq("user_id", userId).is("deleted_at", null).maybeSingle());
      return row && [row.name, row.date, row.start_min, row.done_at];
    }
    case "add_trip_point": {
      // Row level security: the point of another person's trip is not there
      const row = read(await supabase.from("trip_points").select("title, day, start_min, end_min, cost, place").eq("id", id).eq("trip_id", op.tripId).is("deleted_at", null).maybeSingle());
      return row && [row.title, row.day, row.start_min, row.end_min, Number(row.cost), row.place];
    }
  }
}

// Entries that look like the new one, by which it is found when the answer with its id was lost
export async function similarRecords({ supabase, userId }: Env, op: RecordOp): Promise<string[]> {
  const ids = (rows: { id: string }[] | null) => (rows ?? []).map((row) => row.id);
  switch (op.kind) {
    case "add_transaction":
      return ids(read(await supabase.from("money_transactions").select("id").eq("user_id", userId).eq("date", op.date).eq("description", op.name).eq("amount", op.amount / 100).is("deleted_at", null)));
    case "add_book":
      return ids(read(await supabase.from("learn_books").select("id").eq("user_id", userId).eq("title", op.name).is("deleted_at", null)));
    case "add_term":
      return ids(read(await supabase.from("learn_terms").select("id").eq("user_id", userId).eq("course_id", op.courseId).eq("name", op.name).eq("date", op.date).is("deleted_at", null)));
    default:
      return [];
  }
}

export const isRecordDone = (op: RecordOp, now: unknown[]): boolean => op.kind !== "update_book" || (now[0] === op.after.status && now[1] === op.after.page);

export async function applyRecord(op: RecordOp): Promise<Result> {
  switch (op.kind) {
    case "add_transaction":
      return addTransaction({ kind: op.type, amount: op.amount, date: op.date, description: op.name, categoryId: op.categoryId, incomeOther: op.type === "income", accountId: op.accountId, toAccountId: null, tripId: null });
    case "add_book":
      return addBook({ title: op.name, author: op.author, status: op.status, pages: op.pages, page: 0, genreId: null, rating: 0, finishedOn: null, note: "" });
    case "update_book":
      return patchBook(op.bookId, op.after);
    case "add_term":
      return saveTerm({ id: null, courseId: op.courseId, name: op.name, date: op.date, startMin: op.startMin });
    case "add_trip_point": {
      const result = await savePoint(op.tripId, { id: op.pointId, day: op.day, startMin: op.startMin, endMin: op.endMin, title: op.name, cost: 0, inCalendar: true, place: "", address: "", at: null, kind: "see", atStay: false });
      return { ...result, id: op.pointId };
    }
  }
}

export async function undoRecord(op: RecordOp, id: string): Promise<Result> {
  switch (op.kind) {
    case "add_transaction":
      return discardTransaction(id);
    case "add_book":
      return deleteBook(id);
    case "update_book":
      return patchBook(id, op.before);
    case "add_term":
      return deleteTerm(id);
    case "add_trip_point":
      return deletePoint(op.tripId, id);
  }
}
