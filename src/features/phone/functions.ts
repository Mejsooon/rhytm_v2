import "server-only";

import { z } from "zod";

import { stopAnswer, rateAnswer, setConversationSources, openConversation, deleteConversation, forgetMemory, waitForData, setReturn, dropReturn, answerReturn, postponeReturn, endReturn, saveConsent, saveAddressForm, saveChangeModules, saveWebSearch, saveTalkSwitch, editMemory, forgetMemories, restoreMemories, deleteAllConversations, withdrawConsent } from "@/features/assistant/actions";
import { applyChange, applyFill, applyMenu, applyPlan, chooseChange, declineChange, redoChange, refreshChange, undoChange } from "@/features/assistant/changes/change-actions";
import { changeOccurrence, createBlock, loadMoveBusy } from "@/features/calendar/actions";
import { changeOccurrenceSchema, createBlockSchema, idSchema, isoDateSchema, taskTitleSchema } from "@/features/calendar/schemas";
import { calendarPatchSchema } from "@/features/calendar/settings-schema";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { addDays, FIRST_DAY, LAST_DAY } from "@/features/calendar/view-range";
import { createCategory, deleteCategory, moveCategory, setCategoryHidden, updateCategory } from "@/features/categories/actions";
import { changeEntries, setShopping, undoEntries, undoShopping } from "@/features/food/entry-actions";
import { saveFoodGoal } from "@/features/food/goal-actions";
import { deleteProduct, restoreProduct, saveProduct, undoSaveProduct } from "@/features/food/product-actions";
import { deleteRecipe, saveRecipe, toggleFavorite, undoDeleteRecipe, undoSaveRecipe } from "@/features/food/recipe-actions";
import { entriesUndoSchema, goalInputSchema, opsSchema, productIdSchema, productInputSchema, productUndoSchema, recipeInputSchema, recipeSaveUndoSchema, recipeUndoSchema, shoppingSchema, shoppingStateSchema } from "@/features/food/schemas";
import { addHabitNote, createHabit, deleteHabit, deleteHabitNote, deleteSleepLog, discardHabit, saveSleepLog, setHabitArchived, setHabitReminder, undoHabitArchive, undoHabitEdit, updateHabit } from "@/features/habits/actions";
import { habitArchiveUndoSchema, habitInputSchema, habitUndoSchema, noteTextSchema, sleepInputSchema, timeSchema } from "@/features/habits/schemas";
import { confirmStart, setHealthConsent } from "@/features/health/actions";
import { sendFeedback } from "@/features/help/actions";
import { feedbackSchema } from "@/features/help/feedback-schema";
import { setModule, setModuleOrder } from "@/features/modules/actions";
import { MODULE_KEYS, TILE_KEYS } from "@/features/modules/model";
import { addColumn, addOption, addRow, copyRows, deleteColumn, deletePage, deletePageRows, deleteRow, fetchLinkTitles, importCsvRows, importRows, insertRow, movePageRows, purgePageRows, reorderFields, reorderPages, restoreColumn, restorePage, restorePageRows, restoreRow, saveColumn, saveRowBody, saveTableSettings, setFavorite, setRowValues, updateRow } from "@/features/pages/actions";
import { deleteCategory as deletePasswordCategory, saveCategory as savePasswordCategory, undoDeleteCategory as undoDeletePasswordCategory } from "@/features/passwords/category-actions";
import { importOptionsSchema, importRowsSchema as csvRowsSchema } from "@/features/pages/schemas";
import { cloneDatabase, createBlankPage, createDatabase, createNamedPage, createSubpage, duplicatePage, fillDatabase, savePageBody, setDatabase, setRowIcon, updatePage } from "@/features/pages/doc-actions";
import { saveIconBytes } from "@/features/pages/icon-bytes";
import { rowPath } from "@/features/pages/load-page";
import { addBook, deleteBook, deleteGenre, finishBook, patchBook, restoreBook, restoreGenre, saveGenre, setBookGoal, undoBook, updateBook } from "@/features/learn/book-actions";
import { addCourse, deleteTerm, dropLessonTime, loadStudyBusy, restoreTerm, saveTerm, setLearnGoal, setTermDone, undoTerm } from "@/features/learn/course-actions";
import { loadLearn } from "@/features/learn/load-learn";
import { bookGoalSchema, bookInputSchema, bookUndoSchema, courseChangeSchema, courseInputSchema, courseUndoSchema, finishInputSchema, genreInputSchema, learnGoalSchema, logIdsSchema, termInputSchema } from "@/features/learn/schemas";
import { markRead } from "@/features/notifications/inbox-actions";
import { saveNotificationSettings, sendTestPush } from "@/features/notifications/actions";
import { savePhoneDevice, setDeviceEnabled } from "@/features/notifications/push-actions";
import { saveOnboardingStep } from "@/features/onboarding/actions";
import { loadOnboarding } from "@/features/onboarding/load-onboarding";
import type { GoalsPatch } from "@/features/profile/schemas";
import { changePassword, requestAccountDeletion, requestEmailChange, restoreAccount, revokeSession, signOutOtherSessions } from "@/features/settings/account-actions";
import { removeAvatar, saveClock, saveGoals, saveProfile, saveTrackedSports, type AvatarResult } from "@/features/settings/actions";
import { savePhotoBytes } from "@/features/settings/avatar-bytes";
import { loadAccountSettings } from "@/features/settings/load-settings";
import { emptyTrash } from "@/features/settings/trash-actions";
import { TRASH_KINDS } from "@/features/settings/trash-model";
import { deleteArea, saveArea, undoDeleteArea } from "@/features/projects/area-actions";
import { loadBlockTaskOptions, setBlockTasks, undoBlockTasks } from "@/features/projects/block-tasks";
import { loadProjects } from "@/features/projects/load-projects";
import { addProject, changeProject, loadProjectBusy, planAttention, undoProject } from "@/features/projects/project-actions";
import { areaInputSchema, areaUndoSchema, blockTasksSchema, blockTasksUndoSchema, projectChangeSchema, projectInputSchema, projectUndoSchema, slotsSchema, taskInputSchema, taskSeenSchema, taskStatusSchema } from "@/features/projects/schemas";
import { deleteTask as deleteProjectTask, setTaskStatus } from "@/features/projects/task-actions";
import {
  addTransaction,
  deleteCategory as deleteMoneyCategory,
  deleteTransactions,
  discardTransaction,
  duplicateTransaction,
  removeAccount,
  restoreCategory as restoreMoneyCategory,
  restoreTransactions,
  saveAccount,
  saveCategory as saveMoneyCategory,
  unarchiveAccount,
  undoAccount,
  undoCategory as undoMoneyCategory,
  updateTransaction,
} from "@/features/money/actions";
import { importStatement, loadKnown, undoImport } from "@/features/money/import-actions";
import { accountInputSchema, categoryInputSchema, importRowsSchema, importUndoSchema, rowIdsSchema, subInputSchema, subUndoSchema, txInputSchema } from "@/features/money/schemas";
import { addSubscription, deleteSubscription, setSubscriptionActive, setSubscriptionRemind, setTodayRenewals, undoAddSubscription, undoImportSubscriptions, undoSubscription, updateSubscription } from "@/features/money/subscription-actions";
import { copyWorkout, deleteTemplate, planGymSession, saveRun, saveSessionAsTemplate, saveTemplate } from "@/features/sport/actions";
import { saveActivity } from "@/features/sport/activity-actions";
import { deleteExercise, saveExercise, setExerciseHidden } from "@/features/sport/exercise-actions";
import { activityInputSchema, deleteItemsSchema, exerciseInputSchema, exerciseTargetSchema, gymPlanSchema, moveSchema as sessionMoveSchema, runDistanceSchema, runInputSchema, sessionBeforeSchema, skipReasonSchema, sportTargetSchema, templateInputSchema, templateNameSchema } from "@/features/sport/schemas";
import { deleteItems, extendRun, markMissed, moveSession, restoreToPlan, undoSession } from "@/features/sport/session-actions";
import { addTask, deleteTask } from "@/features/tasks/actions";
import { setFirstStepsHidden } from "@/features/today/actions";
import { extendOccurrence, finishBlock, insertFromTemplate, moveOccurrence, restoreOccurrence, saveDaySummary, undoFinishBlock, undoMovedRest } from "@/features/today/status-actions";
import { finishBlockSchema, moveOccurrenceSchema, occurrenceKeySchema, restoreSchema, saveDaySummarySchema, templateSchema, undoFinishSchema, undoMovedRestSchema } from "@/features/today/status-schemas";
import {
  addItem,
  addTripExpense,
  createTrip,
  deleteBooking,
  deleteItem,
  deletePoint,
  deleteTrip,
  deleteTripExpense,
  findPlaces,
  loadRoute,
  lookupCity,
  movePoint,
  payBooking,
  refundBooking,
  restoreSkipped,
  restoreTrip,
  saveBooking,
  savePoint,
  setBookingCalendar,
  setTripCalendar,
  fillPackingList,
  setPointCalendar,
  setTravel,
  toggleItem,
  uncheckItems,
  undoCreateTrip,
  undoTrip,
  updateTrip,
} from "@/features/travel/actions";
import { bookingSchema, createUndoSchema, editTripSchema, expenseSchema, itemSchema, moveSchema, nearSchema, newTripSchema, packTemplateSchema, pointSchema, querySchema, refundSchema, skipKeySchema, travelSchema } from "@/features/travel/schemas";
import { createVault, resetVault, rewrapVault, saveVaultSettings } from "@/features/vault/actions";
import type { ActionResult } from "@/lib/action-result";
import { loadPhoneAssistant, loadPhoneAssistantSettings } from "./assistant";
import { loadPhoneCalendar } from "./calendar";
import type { PhoneAccount } from "./check-phone";
import type { AccountStage, PhoneFunctions } from "./contract";
import { loadFoodWeek, loadPhoneFood } from "./food";
import { loadPhoneHabits } from "./habits";
import { changeCourseAtOnce, undoCourseAtOnce } from "./learn";
import { loadProjectHistory, saveProjectTask, undoProjectTask } from "./projects";
import { loadPhoneModules } from "./modules";
import { searchPhone } from "./search";
import { loadPhoneSettings } from "./settings";
import { loadPhoneNotifications } from "./notifications";
import { changeSchema, saveChange } from "./save-change";
import { loadMonthTransactions, loadPhoneMoney, searchPhoneMoney, showRenewals } from "./money";
import { loadPhoneSport } from "./sport";
import { savePhoneWorkout, workoutSchema } from "./workout";
import { loadPhoneToday } from "./today";
import { loadPhoneIcons, loadPhonePage, loadPhonePages, loadPhoneRow, photoPlace, photoUrl } from "./pages";
import { loadPhonePasswords, loadPhoneVault } from "./passwords";
import { loadPhoneTravel } from "./travel";
import { loadPhoneTrash, removeForever, restoreFromTrash, undoRestore } from "./trash";

const jsonOf = (schema: z.ZodType) => z.json().refine((value) => schema.safeParse(value).success);
const projectTaskSchema = z.strictObject({
  id: idSchema.nullable(),
  projectId: idSchema,
  task: taskInputSchema.omit({ block: true }),
  seen: taskSeenSchema.nullable(),
  place: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("same") }),
    z.strictObject({ kind: z.literal("none") }),
    z.strictObject({ kind: z.literal("new"), slot: taskInputSchema.shape.block.unwrap() }),
    z.strictObject({ kind: z.literal("pin"), blockId: idSchema, date: isoDateSchema }),
  ]),
});

export type PhoneFunction<Args extends unknown[] = unknown[], Result = unknown> = {
  // Account stages in which the function may run
  stages: readonly AccountStage[];
  args: z.ZodType<Args>;
  run(args: Args, account: PhoneAccount): Promise<Result>;
};

type PhoneList = { [Name in keyof PhoneFunctions]: PhoneFunction<Parameters<PhoneFunctions[Name]>, ReturnType<PhoneFunctions[Name]>> };

// The action parses its input again, and its schema turns an empty note into null, which it does not take
const withNote = <Input extends { note: string | null }>(input: Input) => ({ ...input, note: input.note ?? "" });
// A month with its margins, or a list opened a few weeks further
const MOST_DAYS = 171;
const rangeSchema = z
  .strictObject({ from: isoDateSchema, to: isoDateSchema })
  .refine(({ from, to }) => from >= FIRST_DAY && to <= LAST_DAY && from <= to && to <= addDays(from, MOST_DAYS));
const shortText = z.string().max(100);
const monthSchema = z.string().regex(/^[1-9]\d{3}-(0[1-9]|1[0-2])$/);
const password = z.string().max(1000);
const withMessage = (result: AvatarResult): ActionResult => (result.ok ? result : { ok: false, message: result.error });
const layersSchema = z.strictObject({ showSport: z.boolean(), showRenewals: z.boolean(), showPages: z.boolean() }).partial();
const trashKindSchema = z.enum(TRASH_KINDS);
const newBlockSchema = createBlockSchema.transform(withNote);

// Every action of Pages and of the assistant checks its input by itself, with messages for the user
const actionInput = z.json();
const versionSchema = z.string().min(1).max(64);
const rowSchema = z.record(z.string(), actionInput);
const pageAction = <Args extends unknown[], Result>(args: z.ZodType[], action: (...args: Args) => Promise<Result>): PhoneFunction<Args, Result> => ({
  stages: ["active"],
  args: z.tuple(args as [z.ZodType, ...z.ZodType[]]) as unknown as z.ZodType<Args>,
  run: (input) => action(...input),
});

// The only functions that the phone can call. A new one needs a schema for its arguments and an entry in contract.ts.
export const PHONE_FUNCTIONS: PhoneList = {
  accountState: {
    stages: ["start", "onboarding", "deleting", "active"],
    args: z.tuple([]),
    run: async (_args, { stage, deletionRequestedAt, isOnboarded }) => ({ stage, deletionRequestedAt, isOnboarded }),
  },
  confirmStart: {
    stages: ["start"],
    args: z.tuple([z.strictObject({ isOldEnough: z.boolean(), healthConsent: z.boolean() })]),
    run: ([input]) => confirmStart(input),
  },
  restoreAccount: {
    stages: ["deleting"],
    args: z.tuple([]),
    run: () => restoreAccount(),
  },
  onboarding: {
    stages: ["onboarding"],
    args: z.tuple([]),
    async run(_args, { supabase, userId }) {
      const { data: profile } = await supabase.from("profiles").select("*").eq("user_id", userId).single().throwOnError();
      const { reached, draft, savedDay, hasHealth, isFree } = await loadOnboarding(supabase, profile);
      return { reached, draft, savedDay, hasHealth, isFree };
    },
  },
  saveOnboardingStep: {
    // Also "active": a lost answer to the last step is asked for again
    stages: ["onboarding", "active"],
    // The action checks the payload of its step
    args: z.tuple([z.literal([1, 2, 3]), z.unknown()]),
    run: ([step, payload]) => saveOnboardingStep(step, payload),
  },
  saveChange: {
    stages: ["active"],
    args: z.tuple([changeSchema]),
    run: ([change], { supabase }) => saveChange(supabase, change),
  },
  today: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneToday(supabase, userId) },
  calendar: { stages: ["active"], args: z.tuple([rangeSchema]), run: ([range], { supabase, userId }) => loadPhoneCalendar(supabase, userId, range) },
  saveCalendarLayers: { stages: ["active"], args: z.tuple([layersSchema]), run: ([layers]) => saveCalendarSettings(layers) },
  addTask: { stages: ["active"], args: z.tuple([z.strictObject({ blockId: idSchema, date: isoDateSchema, title: taskTitleSchema })]), run: ([input]) => addTask(input) },
  deleteTask: { stages: ["active"], args: z.tuple([z.strictObject({ id: idSchema })]), run: ([input]) => deleteTask(input) },
  loadBlockTaskOptions: { stages: ["active"], args: z.tuple([idSchema, z.strictObject({ blockId: idSchema, date: isoDateSchema }).nullable()]), run: ([projectId, block]) => loadBlockTaskOptions(projectId, block) },
  setBlockTasks: { stages: ["active"], args: z.tuple([blockTasksSchema]), run: ([input]) => setBlockTasks(input) },
  undoBlockTasks: { stages: ["active"], args: z.tuple([blockTasksUndoSchema]), run: ([undo]) => undoBlockTasks(undo) },
  movePoint: { stages: ["active"], args: z.tuple([idSchema, idSchema, moveSchema]), run: ([tripId, pointId, to]) => movePoint(tripId, pointId, to) },
  setPointCalendar: { stages: ["active"], args: z.tuple([idSchema, idSchema, z.boolean()]), run: ([tripId, pointId, on]) => setPointCalendar(tripId, pointId, on) },
  setBookingCalendar: { stages: ["active"], args: z.tuple([idSchema, idSchema, z.boolean()]), run: ([tripId, bookingId, on]) => setBookingCalendar(tripId, bookingId, on) },
  restoreSkipped: { stages: ["active"], args: z.tuple([idSchema, skipKeySchema]), run: ([tripId, key]) => restoreSkipped(tripId, key) },
  finishBlock: { stages: ["active"], args: z.tuple([finishBlockSchema]), run: ([input]) => finishBlock(input) },
  undoFinishBlock: { stages: ["active"], args: z.tuple([undoFinishSchema]), run: ([input]) => undoFinishBlock(input) },
  extendOccurrence: { stages: ["active"], args: z.tuple([occurrenceKeySchema]), run: ([input]) => extendOccurrence(input) },
  moveOccurrence: { stages: ["active"], args: z.tuple([moveOccurrenceSchema]), run: ([input]) => moveOccurrence(input) },
  restoreOccurrence: { stages: ["active"], args: z.tuple([restoreSchema]), run: ([input]) => restoreOccurrence(input) },
  insertFromTemplate: { stages: ["active"], args: z.tuple([templateSchema]), run: ([input]) => insertFromTemplate(input) },
  createBlock: { stages: ["active"], args: z.tuple([newBlockSchema]), run: ([input]) => createBlock(input) },
  changeOccurrence: { stages: ["active"], args: z.tuple([changeOccurrenceSchema]), run: ([input]) => changeOccurrence(input) },
  // The action checks the name and the color
  createCategory: { stages: ["active"], args: z.tuple([z.strictObject({ name: z.string(), color: z.string() })]), run: ([input]) => createCategory(input) },
  moveSession: {
    stages: ["active"],
    args: z.tuple([sportTargetSchema, isoDateSchema, sessionMoveSchema.shape.start, sessionMoveSchema.shape.end, sessionMoveSchema.pick({ endDate: true }).optional()]),
    run: ([target, date, start, end, options]) => moveSession(target, date, start, end, options),
  },
  setFirstStepsHidden: { stages: ["active"], args: z.tuple([z.boolean()]), run: ([hidden]) => setFirstStepsHidden(hidden) },
  payBooking: { stages: ["active"], args: z.tuple([idSchema, idSchema, idSchema.optional()]), run: ([tripId, bookingId, accountId]) => payBooking(tripId, bookingId, accountId) },
  toggleItem: { stages: ["active"], args: z.tuple([idSchema, idSchema, z.boolean()]), run: ([tripId, itemId, done]) => toggleItem(tripId, itemId, done) },
  createHabit: { stages: ["active"], args: z.tuple([habitInputSchema, z.strictObject({ fitToday: z.boolean().optional() })]), run: ([input, options]) => createHabit(input, options) },
  discardHabit: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => discardHabit(id) },
  habits: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneHabits(supabase, userId) },
  updateHabit: { stages: ["active"], args: z.tuple([idSchema, habitInputSchema]), run: ([id, input]) => updateHabit(id, input) },
  undoHabitEdit: { stages: ["active"], args: z.tuple([idSchema, habitUndoSchema]), run: ([id, undo]) => undoHabitEdit(id, undo) },
  deleteHabit: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteHabit(id) },
  setHabitArchived: { stages: ["active"], args: z.tuple([idSchema, z.boolean(), z.strictObject({ fitToday: z.boolean().optional() })]), run: ([id, isArchived, options]) => setHabitArchived(id, isArchived, options) },
  undoHabitArchive: { stages: ["active"], args: z.tuple([idSchema, habitArchiveUndoSchema]), run: ([id, undo]) => undoHabitArchive(id, undo) },
  addHabitNote: { stages: ["active"], args: z.tuple([idSchema, isoDateSchema, noteTextSchema]), run: ([id, date, text]) => addHabitNote(id, date, text) },
  deleteHabitNote: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteHabitNote(id) },
  saveSleepLog: { stages: ["active"], args: z.tuple([sleepInputSchema]), run: ([input]) => saveSleepLog(input) },
  deleteSleepLog: { stages: ["active"], args: z.tuple([isoDateSchema]), run: ([date]) => deleteSleepLog(date) },
  setHabitReminder: { stages: ["active"], args: z.tuple([idSchema, timeSchema.nullable()]), run: ([id, remindAt]) => setHabitReminder(id, remindAt) },
  setHealthConsent: { stages: ["active"], args: z.tuple([z.boolean()]), run: ([on]) => setHealthConsent(on) },
  saveRun: { stages: ["active"], args: z.tuple([runInputSchema.transform(withNote)]), run: ([input]) => saveRun(input) },
  planGymSession: { stages: ["active"], args: z.tuple([gymPlanSchema]), run: ([input]) => planGymSession(input) },
  copyWorkout: { stages: ["active"], args: z.tuple([idSchema, isoDateSchema]), run: ([sessionId, date]) => copyWorkout(sessionId, date) },
  sport: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneSport(supabase, userId) },
  saveWorkout: { stages: ["active"], args: z.tuple([workoutSchema]), run: ([workout], { supabase, userId }) => savePhoneWorkout(supabase, userId, workout) },
  saveExercise: { stages: ["active"], args: z.tuple([exerciseInputSchema]), run: ([exercise]) => saveExercise(exercise) },
  setExerciseHidden: { stages: ["active"], args: z.tuple([exerciseTargetSchema, z.boolean()]), run: ([target, hidden]) => setExerciseHidden(target, hidden) },
  deleteExercise: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteExercise(id) },
  saveTemplate: { stages: ["active"], args: z.tuple([templateInputSchema]), run: ([template]) => saveTemplate(template) },
  deleteTemplate: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteTemplate(id) },
  saveSessionAsTemplate: { stages: ["active"], args: z.tuple([idSchema, templateNameSchema]), run: ([sessionId, name]) => saveSessionAsTemplate(sessionId, name) },
  money: { stages: ["active"], args: z.tuple([monthSchema.nullable()]), run: ([month], { supabase, userId }) => loadPhoneMoney(supabase, userId, month) },
  moneyMonth: { stages: ["active"], args: z.tuple([monthSchema]), run: ([month], { supabase, userId }) => loadMonthTransactions(supabase, userId, month) },
  searchMoney: { stages: ["active"], args: z.tuple([z.string().trim().min(2).max(100)]), run: ([query], { supabase, userId }) => searchPhoneMoney(supabase, userId, query) },
  addTransaction: { stages: ["active"], args: z.tuple([txInputSchema]), run: ([input]) => addTransaction(input) },
  updateTransaction: { stages: ["active"], args: z.tuple([idSchema, txInputSchema]), run: ([id, input]) => updateTransaction(id, input) },
  duplicateTransaction: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => duplicateTransaction(id) },
  deleteTransactions: { stages: ["active"], args: z.tuple([rowIdsSchema]), run: ([ids]) => deleteTransactions(ids) },
  restoreTransactions: { stages: ["active"], args: z.tuple([rowIdsSchema]), run: ([ids]) => restoreTransactions(ids) },
  discardTransaction: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => discardTransaction(id) },
  saveAccount: { stages: ["active"], args: z.tuple([accountInputSchema]), run: ([input]) => saveAccount(input) },
  removeAccount: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => removeAccount(id) },
  unarchiveAccount: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => unarchiveAccount(id) },
  undoAccount: { stages: ["active"], args: z.tuple([z.json()]), run: ([undo]) => undoAccount(undo) },
  saveMoneyCategory: { stages: ["active"], args: z.tuple([categoryInputSchema]), run: ([input]) => saveMoneyCategory(input) },
  undoMoneyCategory: { stages: ["active"], args: z.tuple([z.json()]), run: ([undo]) => undoMoneyCategory(undo) },
  deleteMoneyCategory: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([id, toId]) => deleteMoneyCategory(id, toId) },
  restoreMoneyCategory: { stages: ["active"], args: z.tuple([idSchema, z.array(idSchema), idSchema]), run: ([id, moved, fromId]) => restoreMoneyCategory(id, moved, fromId) },
  addSubscription: { stages: ["active"], args: z.tuple([subInputSchema]), run: ([input]) => addSubscription(input) },
  updateSubscription: { stages: ["active"], args: z.tuple([idSchema, subInputSchema]), run: ([id, input]) => updateSubscription(id, input) },
  setSubscriptionActive: { stages: ["active"], args: z.tuple([idSchema, z.boolean()]), run: ([id, on]) => setSubscriptionActive(id, on) },
  setSubscriptionRemind: { stages: ["active"], args: z.tuple([idSchema, z.boolean()]), run: ([id, on]) => setSubscriptionRemind(id, on) },
  undoSubscription: { stages: ["active"], args: z.tuple([subUndoSchema]), run: ([undo]) => undoSubscription(undo) },
  undoAddSubscription: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => undoAddSubscription(id) },
  deleteSubscription: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteSubscription(id) },
  // Undoes deleteSubscription
  restoreSubscription: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => restoreRow(id) },
  knownTransactions: { stages: ["active"], args: z.tuple([isoDateSchema, isoDateSchema]), run: ([from, to]) => loadKnown(from, to) },
  importStatement: { stages: ["active"], args: z.tuple([idSchema, importRowsSchema, idSchema]), run: ([accountId, rows, importId]) => importStatement(accountId, rows, importId) },
  undoImport: { stages: ["active"], args: z.tuple([idSchema]), run: ([importId]) => undoImport(importId) },
  importSubscriptions: { stages: ["active"], args: z.tuple([idSchema, csvRowsSchema, importOptionsSchema]), run: ([blockId, rows, options]) => importCsvRows(blockId, [], rows, options) },
  undoImportSubscriptions: { stages: ["active"], args: z.tuple([importUndoSchema.shape.rowIds, importUndoSchema.shape.options]), run: ([rowIds, options]) => undoImportSubscriptions(rowIds, options) },
  learn: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadLearn(supabase, userId) },
  addCourse: { stages: ["active"], args: z.tuple([courseInputSchema]), run: ([input]) => addCourse(input) },
  changeCourse: { stages: ["active"], args: z.tuple([idSchema, z.array(courseChangeSchema).min(1).max(3), z.string().max(40)]), run: ([id, changes, seenUpdatedAt]) => changeCourseAtOnce(id, changes, seenUpdatedAt) },
  // As JSON: the result of the save goes back to the letter
  undoCourse: { stages: ["active"], args: z.tuple([z.array(z.json().refine((undo) => courseUndoSchema.safeParse(undo).success)).max(3)]), run: ([undo]) => undoCourseAtOnce(undo) },
  dropLessonTime: { stages: ["active"], args: z.tuple([logIdsSchema]), run: ([logIds]) => dropLessonTime(logIds) },
  setLearnGoal: { stages: ["active"], args: z.tuple([learnGoalSchema]), run: ([hours]) => setLearnGoal(hours) },
  studyBusy: { stages: ["active"], args: z.tuple([idSchema.nullable()]), run: ([excludeCourseId]) => loadStudyBusy(excludeCourseId ?? undefined) },
  saveTerm: { stages: ["active"], args: z.tuple([termInputSchema]), run: ([input]) => saveTerm(input) },
  undoTerm: { stages: ["active"], args: z.tuple([termInputSchema.extend({ id: idSchema, done: z.boolean() })]), run: ([before]) => undoTerm(before) },
  setTermDone: { stages: ["active"], args: z.tuple([idSchema, z.boolean()]), run: ([id, done]) => setTermDone(id, done) },
  deleteTerm: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteTerm(id) },
  restoreTerm: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => restoreTerm(id) },
  addBook: { stages: ["active"], args: z.tuple([bookInputSchema]), run: ([input]) => addBook(input) },
  updateBook: { stages: ["active"], args: z.tuple([idSchema, bookInputSchema]), run: ([id, input]) => updateBook(id, input) },
  patchBook: {
    stages: ["active"],
    args: z.tuple([idSchema, z.strictObject({ status: bookInputSchema.shape.status, page: bookInputSchema.shape.page, rating: bookInputSchema.shape.rating, genreId: bookInputSchema.shape.genreId }).partial()]),
    run: ([id, patch]) => patchBook(id, patch),
  },
  finishBook: { stages: ["active"], args: z.tuple([idSchema, finishInputSchema]), run: ([id, input]) => finishBook(id, input) },
  undoBook: { stages: ["active"], args: z.tuple([bookUndoSchema]), run: ([before]) => undoBook(before) },
  deleteBook: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteBook(id) },
  restoreBook: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => restoreBook(id) },
  setBookGoal: { stages: ["active"], args: z.tuple([bookGoalSchema]), run: ([goal]) => setBookGoal(goal) },
  saveGenre: { stages: ["active"], args: z.tuple([genreInputSchema]), run: ([input]) => saveGenre(input) },
  deleteGenre: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteGenre(id) },
  restoreGenre: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => restoreGenre(id) },
  showTodayRenewals: { stages: ["active"], args: z.tuple([z.boolean()]), run: ([on]) => setTodayRenewals(on) },
  showRenewals: { stages: ["active"], args: z.tuple([z.boolean()]), run: ([on], { supabase, userId }) => showRenewals(supabase, userId, on) },
  pages: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhonePages(supabase, userId) },
  page: { stages: ["active"], args: z.tuple([idSchema]), run: ([id], { supabase }) => loadPhonePage(supabase, id) },
  rowContent: { stages: ["active"], args: z.tuple([idSchema]), run: ([rowId], { supabase }) => loadPhoneRow(supabase, rowId) },
  rowPath: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([pageId, rowId]) => rowPath(pageId, rowId) },
  addColumn: pageAction([idSchema, idSchema, actionInput, z.number()], addColumn),
  addOption: pageAction([idSchema, actionInput, actionInput], addOption),
  copyRows: pageAction([idSchema, actionInput], copyRows),
  createBlankPage: pageAction([], createBlankPage),
  createDatabase: pageAction([actionInput], createDatabase),
  cloneDatabase: pageAction([actionInput], cloneDatabase),
  linkTitles: pageAction([actionInput], fetchLinkTitles),
  photoPlace: { stages: ["active"], args: z.tuple([z.enum(["image/png", "image/jpeg", "image/webp", "image/gif"])]), run: ([type], { supabase, userId }) => photoPlace(supabase, userId, type) },
  photoUrl: { stages: ["active"], args: z.tuple([z.string().max(120)]), run: ([path], { supabase }) => photoUrl(supabase, path) },
  // 1 MB in base64
  savePageIcon: { stages: ["active"], args: z.tuple([z.string().max(1_400_000)]), run: ([base64], { supabase, userId }) => saveIconBytes(supabase, userId, base64) },
  pageIcons: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneIcons(supabase, userId) },
  createSubpage: pageAction([idSchema, idSchema.nullable()], createSubpage),
  deleteColumn: pageAction([idSchema, idSchema], deleteColumn),
  deletePage: pageAction([idSchema], deletePage),
  deletePageRows: pageAction([actionInput], deletePageRows),
  duplicatePage: pageAction([idSchema], duplicatePage),
  fillDatabase: pageAction([idSchema, actionInput], fillDatabase),
  importRows: pageAction([idSchema, actionInput], importRows),
  insertRow: pageAction([idSchema, actionInput], insertRow),
  movePageRows: pageAction([idSchema, actionInput], movePageRows),
  purgePageRows: pageAction([idSchema, actionInput, actionInput.optional(), actionInput.optional()], purgePageRows),
  reorderFields: pageAction([idSchema, actionInput], reorderFields),
  reorderPages: pageAction([actionInput], reorderPages),
  restoreColumn: pageAction([idSchema, actionInput], restoreColumn),
  restorePage: pageAction([idSchema, z.boolean().optional()], restorePage),
  restorePageRows: pageAction([actionInput], restorePageRows),
  saveColumn: pageAction([idSchema, idSchema, actionInput], saveColumn),
  savePageBody: pageAction([idSchema, actionInput, z.number(), actionInput, actionInput], savePageBody),
  saveRowBody: pageAction([idSchema, actionInput, z.number(), actionInput, actionInput], saveRowBody),
  saveTableSettings: pageAction([idSchema, actionInput], saveTableSettings),
  setDatabase: pageAction([idSchema, actionInput], setDatabase),
  setFavorite: pageAction([idSchema, z.boolean()], setFavorite),
  setRowIcon: pageAction([idSchema, shortText], setRowIcon),
  setRowValues: pageAction([idSchema, actionInput], setRowValues),
  updatePage: pageAction([idSchema, actionInput], updatePage),
  passwords: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhonePasswords(supabase, userId) },
  vault: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneVault(supabase, userId) },
  createVault: pageAction([actionInput], createVault),
  rewrapVault: pageAction([actionInput, versionSchema], rewrapVault),
  resetVault: { stages: ["active"], args: z.tuple([]), run: () => resetVault() },
  saveVaultSettings: pageAction([actionInput], saveVaultSettings),
  addPassword: pageAction([idSchema, rowSchema, z.strictObject({ strict: z.literal(true) })], addRow),
  updatePassword: pageAction([idSchema, rowSchema, z.strictObject({ expected: versionSchema, strict: z.literal(true) })], updateRow),
  deletePassword: pageAction([idSchema, versionSchema], deleteRow),
  restorePassword: pageAction([idSchema, versionSchema], restoreRow),
  savePasswordCategory: pageAction([actionInput], savePasswordCategory),
  deletePasswordCategory: pageAction([z.string(), z.string().nullable()], deletePasswordCategory),
  undoDeletePasswordCategory: pageAction([actionInput], undoDeletePasswordCategory),
  travel: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneTravel(supabase, userId) },
  createTrip: { stages: ["active"], args: z.tuple([newTripSchema]), run: ([input]) => createTrip(input) },
  undoCreateTrip: { stages: ["active"], args: z.tuple([jsonOf(createUndoSchema)]), run: ([undo]) => undoCreateTrip(undo) },
  updateTrip: { stages: ["active"], args: z.tuple([idSchema, editTripSchema]), run: ([id, input]) => updateTrip(id, input) },
  setTripCalendar: { stages: ["active"], args: z.tuple([idSchema, z.boolean()]), run: ([id, on]) => setTripCalendar(id, on) },
  fillPackingList: { stages: ["active"], args: z.tuple([idSchema, packTemplateSchema]), run: ([id, template]) => fillPackingList(id, template) },
  deleteTrip: { stages: ["active"], args: z.tuple([idSchema, z.enum(["keep", "remove"]).nullable()]), run: ([id, payments]) => deleteTrip(id, payments) },
  restoreTrip: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => restoreTrip(id) },
  savePoint: { stages: ["active"], args: z.tuple([idSchema, pointSchema]), run: ([tripId, point]) => savePoint(tripId, point) },
  deletePoint: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, id]) => deletePoint(tripId, id) },
  setTravel: { stages: ["active"], args: z.tuple([idSchema, travelSchema.shape.pointIds, travelSchema.shape.travel]), run: ([tripId, pointIds, travel]) => setTravel(tripId, pointIds, travel) },
  saveBooking: { stages: ["active"], args: z.tuple([idSchema, bookingSchema]), run: ([tripId, booking]) => saveBooking(tripId, booking) },
  deleteBooking: { stages: ["active"], args: z.tuple([idSchema, idSchema, z.boolean()]), run: ([tripId, id, keep]) => deleteBooking(tripId, id, keep) },
  refundBooking: { stages: ["active"], args: z.tuple([idSchema, idSchema, refundSchema]), run: ([tripId, id, refund]) => refundBooking(tripId, id, refund) },
  addItem: { stages: ["active"], args: z.tuple([idSchema, itemSchema]), run: ([tripId, item]) => addItem(tripId, item) },
  deleteItem: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, id]) => deleteItem(tripId, id) },
  uncheckItems: { stages: ["active"], args: z.tuple([idSchema]), run: ([tripId]) => uncheckItems(tripId) },
  findPlaces: { stages: ["active"], args: z.tuple([querySchema, nearSchema, z.boolean().optional()]), run: ([query, near, isExact]) => findPlaces(query, near, isExact) },
  lookupCity: { stages: ["active"], args: z.tuple([querySchema]), run: ([query]) => lookupCity(query) },
  loadRoute: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, pointId]) => loadRoute(tripId, pointId) },
  projects: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadProjects(supabase, userId) },
  projectHistory: { stages: ["active"], args: z.tuple([idSchema]), run: ([id], { supabase, userId }) => loadProjectHistory(supabase, userId, id) },
  projectBusy: { stages: ["active"], args: z.tuple([idSchema.nullable()]), run: ([id]) => loadProjectBusy(id ?? undefined) },
  addProject: { stages: ["active"], args: z.tuple([projectInputSchema]), run: ([input]) => addProject(input) },
  changeProject: { stages: ["active"], args: z.tuple([idSchema, projectChangeSchema, z.string().max(40), z.number().int().min(0).max(10_000).optional()]), run: ([id, change, seenUpdatedAt, acceptLost]) => changeProject(id, change, seenUpdatedAt, acceptLost) },
  undoProject: { stages: ["active"], args: z.tuple([jsonOf(projectUndoSchema)]), run: ([undo]) => undoProject(undo) },
  planAttention: { stages: ["active"], args: z.tuple([idSchema, slotsSchema]), run: ([id, slots]) => planAttention(id, slots) },
  saveProjectTask: { stages: ["active"], args: z.tuple([projectTaskSchema]), run: ([input]) => saveProjectTask(input) },
  undoProjectTask: { stages: ["active"], args: z.tuple([z.strictObject({ project: jsonOf(projectUndoSchema.nullable()), blockTasks: blockTasksUndoSchema.nullable() })]), run: ([undo]) => undoProjectTask(undo) },
  setProjectTaskStatus: { stages: ["active"], args: z.tuple([idSchema, taskStatusSchema]), run: ([id, status]) => setTaskStatus(id, status) },
  deleteProjectTask: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteProjectTask(id) },
  saveArea: { stages: ["active"], args: z.tuple([areaInputSchema]), run: ([input]) => saveArea(input) },
  deleteArea: { stages: ["active"], args: z.tuple([idSchema, idSchema.nullable()]), run: ([id, to]) => deleteArea(id, to) },
  undoDeleteArea: { stages: ["active"], args: z.tuple([jsonOf(areaUndoSchema)]), run: ([undo]) => undoDeleteArea(undo) },
  markMissed: { stages: ["active"], args: z.tuple([sportTargetSchema, skipReasonSchema.nullable()]), run: ([target, reason]) => markMissed(target, reason) },
  restoreToPlan: { stages: ["active"], args: z.tuple([idSchema]), run: ([sessionId]) => restoreToPlan(sessionId) },
  extendRun: { stages: ["active"], args: z.tuple([idSchema, runDistanceSchema]), run: ([sessionId, km]) => extendRun(sessionId, km) },
  // `excludeKey`: the workout being moved, "s:{id}" or "t:{template}:{day}"
  dayBusy: { stages: ["active"], args: z.tuple([z.string().max(100).nullable(), isoDateSchema]), run: ([excludeKey, day]) => loadMoveBusy(excludeKey, day) },
  saveActivity: { stages: ["active"], args: z.tuple([activityInputSchema.transform(withNote)]), run: ([input]) => saveActivity(input) },
  undoSession: { stages: ["active"], args: z.tuple([idSchema, sessionBeforeSchema]), run: ([id, before]) => undoSession(id, before) },
  deleteItems: { stages: ["active"], args: z.tuple([deleteItemsSchema]), run: ([input]) => deleteItems(input) },
  addTripExpense: { stages: ["active"], args: z.tuple([idSchema, expenseSchema]), run: ([tripId, input]) => addTripExpense(tripId, input) },
  deleteTripExpense: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, paymentId]) => deleteTripExpense(tripId, paymentId) },
  saveDaySummary: { stages: ["active"], args: z.tuple([saveDaySummarySchema]), run: ([input]) => saveDaySummary(input) },
  changeEntries: { stages: ["active"], args: z.tuple([opsSchema]), run: ([ops]) => changeEntries(ops) },
  food: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneFood(supabase, userId) },
  foodWeek: { stages: ["active"], args: z.tuple([z.number().int().min(-520).max(-1)]), run: ([week], { supabase, userId }) => loadFoodWeek(supabase, userId, week) },
  undoEntries: { stages: ["active"], args: z.tuple([entriesUndoSchema]), run: ([undo]) => undoEntries(undo) },
  setShopping: { stages: ["active"], args: z.tuple([productIdSchema, shoppingSchema]), run: ([productId, change]) => setShopping(productId, change) },
  undoShopping: { stages: ["active"], args: z.tuple([shoppingStateSchema]), run: ([state]) => undoShopping(state) },
  saveRecipe: { stages: ["active"], args: z.tuple([idSchema.nullable(), recipeInputSchema]), run: ([id, input]) => saveRecipe(id, input) },
  undoSaveRecipe: { stages: ["active"], args: z.tuple([recipeSaveUndoSchema]), run: ([undo]) => undoSaveRecipe(undo) },
  toggleFavorite: { stages: ["active"], args: z.tuple([idSchema, z.boolean()]), run: ([id, isOn]) => toggleFavorite(id, isOn) },
  deleteRecipe: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteRecipe(id) },
  undoDeleteRecipe: { stages: ["active"], args: z.tuple([recipeUndoSchema]), run: ([undo]) => undoDeleteRecipe(undo) },
  saveProduct: { stages: ["active"], args: z.tuple([productIdSchema.nullable(), productInputSchema]), run: ([id, input]) => saveProduct(id, input) },
  undoSaveProduct: { stages: ["active"], args: z.tuple([productUndoSchema]), run: ([undo]) => undoSaveProduct(undo) },
  deleteProduct: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => deleteProduct(id) },
  restoreProduct: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => restoreProduct(id) },
  undoMovedRest: { stages: ["active"], args: z.tuple([undoMovedRestSchema]), run: ([input]) => undoMovedRest(input) },
  notifications: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneNotifications(supabase, userId) },
  markNotificationsRead: { stages: ["active"], args: z.tuple([z.array(idSchema).min(1).max(100)]), run: ([ids]) => markRead(ids) },
  savePhoneDevice: { stages: ["active"], args: z.tuple([z.strictObject({ token: z.string().max(300), label: z.string().max(80) })]), run: ([input]) => savePhoneDevice(input) },
  modules: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneModules(supabase, userId) },
  setModule: { stages: ["active"], args: z.tuple([z.enum(MODULE_KEYS), z.boolean()]), run: ([key, on]) => setModule(key, on) },
  setModuleOrder: { stages: ["active"], args: z.tuple([z.array(z.enum(TILE_KEYS)).max(TILE_KEYS.length)]), run: ([order]) => setModuleOrder(order) },
  createPage: { stages: ["active"], args: z.tuple([z.object({ title: z.string().max(200), icon: z.string().max(40), kind: z.enum(["blank", "tasks", "database"]) })]), run: ([page]) => createNamedPage(page) },
  search: { stages: ["active"], args: z.tuple([z.string().max(100)]), run: ([query], { supabase, userId }) => searchPhone(supabase, userId, query) },
  settings: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneSettings(supabase, userId) },
  assistant: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneAssistant(supabase, userId) },
  assistantSettings: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneAssistantSettings(supabase, userId) },
  stopAnswer: pageAction([actionInput], stopAnswer),
  rateAnswer: pageAction([actionInput, actionInput], rateAnswer),
  setConversationSources: pageAction([actionInput, actionInput], setConversationSources),
  openConversation: pageAction([actionInput], openConversation),
  deleteConversation: pageAction([actionInput], deleteConversation),
  forgetMemory: pageAction([actionInput], forgetMemory),
  waitForData: pageAction([actionInput], waitForData),
  setReturn: pageAction([actionInput, actionInput], setReturn),
  dropReturn: pageAction([actionInput], dropReturn),
  answerReturn: pageAction([actionInput], answerReturn),
  postponeReturn: pageAction([actionInput], postponeReturn),
  endReturn: pageAction([actionInput], endReturn),
  saveConsent: pageAction([actionInput, actionInput, actionInput, actionInput.optional(), actionInput.optional()], saveConsent),
  saveAddressForm: pageAction([actionInput], saveAddressForm),
  saveChangeModules: pageAction([actionInput, actionInput], saveChangeModules),
  saveWebSearch: pageAction([actionInput, actionInput], saveWebSearch),
  saveTalkSwitch: pageAction([actionInput, actionInput], saveTalkSwitch),
  editMemory: pageAction([actionInput, actionInput], editMemory),
  forgetMemories: pageAction([actionInput], forgetMemories),
  restoreMemories: pageAction([actionInput], restoreMemories),
  deleteAllConversations: pageAction([], deleteAllConversations),
  withdrawConsent: pageAction([], withdrawConsent),
  applyChange: pageAction([actionInput], applyChange),
  applyFill: pageAction([actionInput, actionInput], applyFill),
  applyMenu: pageAction([actionInput, actionInput], applyMenu),
  applyPlan: pageAction([actionInput, actionInput], applyPlan),
  chooseChange: pageAction([actionInput, actionInput], chooseChange),
  declineChange: pageAction([actionInput], declineChange),
  redoChange: pageAction([actionInput], redoChange),
  refreshChange: pageAction([actionInput], refreshChange),
  undoChange: { stages: ["active"], args: z.tuple([idSchema, z.strictObject({ force: z.boolean() })]), run: ([id, options]) => undoChange(id, options) },
  accountSettings: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadAccountSettings(supabase, userId) },
  // From here on the actions check the values, with their messages for the user
  saveProfile: { stages: ["active"], args: z.tuple([z.strictObject({ display_name: shortText, timezone: shortText, weight_kg: shortText, height_cm: shortText }).partial()]), run: ([patch]) => saveProfile(patch) },
  saveGoals: { stages: ["active"], args: z.tuple([z.record(shortText, z.union([z.boolean(), z.number(), shortText])) as z.ZodType<GoalsPatch>]), run: ([patch]) => saveGoals(patch) },
  saveClock: { stages: ["active"], args: z.tuple([z.enum(["24", "12"])]), run: ([clock]) => saveClock(clock) },
  saveTrackedSports: { stages: ["active"], args: z.tuple([z.record(shortText, z.strictObject({ on: z.boolean(), goal: z.number().nullable() }))]), run: ([sports]) => saveTrackedSports(sports) },
  saveFoodGoal: { stages: ["active"], args: z.tuple([goalInputSchema]), run: ([goal]) => saveFoodGoal(goal) },
  saveCalendarSettings: { stages: ["active"], args: z.tuple([calendarPatchSchema]), run: ([patch]) => saveCalendarSettings(patch) },
  updateCategory: { stages: ["active"], args: z.tuple([z.strictObject({ id: idSchema, name: shortText.optional(), color: shortText.optional() })]), run: ([input]) => updateCategory(input) },
  setCategoryHidden: { stages: ["active"], args: z.tuple([z.strictObject({ id: idSchema, hidden: z.boolean() })]), run: ([input]) => setCategoryHidden(input) },
  moveCategory: { stages: ["active"], args: z.tuple([z.strictObject({ id: idSchema, dir: z.literal([-1, 1]) })]), run: ([input]) => moveCategory(input) },
  deleteCategory: { stages: ["active"], args: z.tuple([z.strictObject({ id: idSchema })]), run: ([input]) => deleteCategory(input) },
  saveNotificationSettings: {
    stages: ["active"],
    args: z.tuple([z.record(shortText, z.union([z.boolean(), shortText, z.literal(5), z.null()])) as z.ZodType<Parameters<typeof saveNotificationSettings>[0]>]),
    run: ([patch]) => saveNotificationSettings(patch),
  },
  setDeviceEnabled: { stages: ["active"], args: z.tuple([idSchema, z.boolean()]), run: ([id, enabled]) => setDeviceEnabled(id, enabled) },
  sendTestPush: { stages: ["active"], args: z.tuple([]), run: () => sendTestPush() },
  // 2 MB in base64
  savePhoto: { stages: ["active"], args: z.tuple([z.string().max(2_900_000)]), run: async ([base64], { supabase, userId }) => withMessage(await savePhotoBytes(supabase, userId, base64)) },
  removePhoto: { stages: ["active"], args: z.tuple([]), run: async () => withMessage(await removeAvatar()) },
  changeEmail: { stages: ["active"], args: z.tuple([z.string().max(254)]), run: ([email]) => requestEmailChange(email) },
  changePassword: { stages: ["active"], args: z.tuple([z.strictObject({ current: password, next: password, repeat: password })]), run: ([input]) => changePassword(input) },
  signOutOthers: { stages: ["active"], args: z.tuple([]), run: async () => ((await signOutOtherSessions()).ok ? { ok: true } : { ok: false, message: "Nie udało się wylogować innych urządzeń. Spróbuj ponownie." }) },
  revokeSession: { stages: ["active"], args: z.tuple([idSchema]), run: ([id]) => revokeSession(id) },
  deleteAccount: { stages: ["active"], args: z.tuple([shortText]), run: ([word]) => requestAccountDeletion(word) },
  trash: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneTrash(supabase, userId) },
  restoreFromTrash: { stages: ["active"], args: z.tuple([trashKindSchema, idSchema, z.string().transform((title) => title.slice(0, 300))]), run: ([kind, id, title]) => restoreFromTrash(kind, id, title) },
  undoRestore: { stages: ["active"], args: z.tuple([trashKindSchema, idSchema, idSchema.nullable()]), run: ([kind, id, logId]) => undoRestore(kind, id, logId) },
  removeForever: { stages: ["active"], args: z.tuple([trashKindSchema, idSchema]), run: ([kind, id]) => removeForever(kind, id) },
  emptyTrash: { stages: ["active"], args: z.tuple([z.string().max(40)]), run: ([before]) => emptyTrash(before) },
  sendFeedback: { stages: ["active"], args: z.tuple([feedbackSchema]), run: ([feedback]) => sendFeedback(feedback) },
  undoTrip: { stages: ["active"], args: z.tuple([z.json()]), run: ([snapshot]) => undoTrip(snapshot) },
};
