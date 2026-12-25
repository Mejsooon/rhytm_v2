// How each kind of thing leaves the trash. Used by the trash of the web and of the phone.
import { deleteProduct, deleteProductForever, restoreProduct } from "@/features/food/product-actions";
import { deleteRecipe, deleteRecipeForever, restoreRecipe } from "@/features/food/recipe-actions";
import { deleteHabit } from "@/features/habits/actions";
import { deleteBook, deleteBookForever, restoreBook } from "@/features/learn/book-actions";
import { changeCourse, deleteCourseForever, restoreCourse } from "@/features/learn/course-actions";
import { deleteTransactions, restoreTransactions } from "@/features/money/actions";
import { deletePage, deletePageForever, deleteRow, deleteRowForever, restorePage, restoreRow } from "@/features/pages/actions";
import { deleteDatabaseForever, restoreDatabase } from "@/features/pages/doc-actions";
import { deleteProjectForever, restoreProject } from "@/features/projects/project-actions";
import { deleteTask, deleteTaskForever, restoreTask } from "@/features/projects/task-actions";
import { deleteBookingForever, deletePointForever, deleteTripForever, restoreBooking, restorePoint, restoreTrip } from "@/features/travel/actions";
import { deleteTransactionForever, deleteTrashItem, restoreTrashItem, trashBlock } from "./trash-actions";
import type { TrashKind } from "./trash-model";

export type TrashOutcome = { ok: true } | { ok: false; message: string };
export type TrashAction = (id: string) => Promise<TrashOutcome>;

const row = { restore: (id: string) => restoreRow(id), revert: (id: string) => deleteRow(id), remove: deleteRowForever };

// revert: deleting again right after a restore (the 30 days then count from the start). Missing where deleting in the
// module asks for something more (trip: payments, project: blocks).
export const TRASH_ACTIONS: Record<TrashKind, { restore: TrashAction; revert?: TrashAction; remove: TrashAction }> = {
  page: { restore: (id) => restorePage(id, true), revert: deletePage, remove: deletePageForever },
  database: { restore: restoreDatabase, remove: deleteDatabaseForever },
  row,
  password: row,
  subscription: row,
  book: { restore: restoreBook, revert: deleteBook, remove: deleteBookForever },
  course: { restore: restoreCourse, revert: (id) => changeCourse(id, { kind: "delete" }), remove: deleteCourseForever },
  project: { restore: restoreProject, remove: deleteProjectForever },
  task: { restore: restoreTask, revert: deleteTask, remove: deleteTaskForever },
  trip: { restore: restoreTrip, remove: deleteTripForever },
  point: { restore: restorePoint, remove: deletePointForever },
  booking: { restore: restoreBooking, remove: deleteBookingForever },
  recipe: { restore: restoreRecipe, revert: deleteRecipe, remove: deleteRecipeForever },
  product: { restore: restoreProduct, revert: deleteProduct, remove: deleteProductForever },
  habit: { restore: restoreTrashItem, revert: deleteHabit, remove: deleteTrashItem },
  block: { restore: restoreTrashItem, revert: trashBlock, remove: deleteTrashItem },
  transaction: { restore: (id) => restoreTransactions([id]), revert: (id) => deleteTransactions([id]), remove: deleteTransactionForever },
};
