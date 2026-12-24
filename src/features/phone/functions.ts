import "server-only";

import { z } from "zod";

import { changeOccurrence, createBlock } from "@/features/calendar/actions";
import { changeOccurrenceSchema, createBlockSchema, idSchema, isoDateSchema, taskTitleSchema } from "@/features/calendar/schemas";
import { saveCalendarSettings } from "@/features/calendar/settings-actions";
import { addDays, FIRST_DAY, LAST_DAY } from "@/features/calendar/view-range";
import { createCategory } from "@/features/categories/actions";
import { changeEntries } from "@/features/food/entry-actions";
import { opsSchema } from "@/features/food/schemas";
import { addHabitNote, createHabit, deleteHabit, deleteHabitNote, deleteSleepLog, discardHabit, saveSleepLog, setHabitArchived, setHabitReminder, undoHabitArchive, undoHabitEdit, updateHabit } from "@/features/habits/actions";
import { habitArchiveUndoSchema, habitInputSchema, habitUndoSchema, noteTextSchema, sleepInputSchema, timeSchema } from "@/features/habits/schemas";
import { confirmStart, setHealthConsent } from "@/features/health/actions";
import { setModule, setModuleOrder } from "@/features/modules/actions";
import { MODULE_KEYS, TILE_KEYS } from "@/features/modules/model";
import { createNamedPage } from "@/features/pages/doc-actions";
import { markRead } from "@/features/notifications/inbox-actions";
import { savePhoneDevice } from "@/features/notifications/push-actions";
import { saveOnboardingStep } from "@/features/onboarding/actions";
import { loadOnboarding } from "@/features/onboarding/load-onboarding";
import { restoreAccount } from "@/features/settings/account-actions";
import { loadBlockTaskOptions, setBlockTasks, undoBlockTasks } from "@/features/projects/block-tasks";
import { blockTasksSchema, blockTasksUndoSchema } from "@/features/projects/schemas";
import { planGymSession, saveRun } from "@/features/sport/actions";
import { saveActivity } from "@/features/sport/activity-actions";
import { activityInputSchema, deleteItemsSchema, gymPlanSchema, moveSchema as sessionMoveSchema, runInputSchema, sessionBeforeSchema, sportTargetSchema } from "@/features/sport/schemas";
import { deleteItems, moveSession, undoSession } from "@/features/sport/session-actions";
import { addTask, deleteTask } from "@/features/tasks/actions";
import { setFirstStepsHidden } from "@/features/today/actions";
import { extendOccurrence, finishBlock, insertFromTemplate, moveOccurrence, restoreOccurrence, saveDaySummary, undoFinishBlock, undoMovedRest } from "@/features/today/status-actions";
import { finishBlockSchema, moveOccurrenceSchema, occurrenceKeySchema, restoreSchema, saveDaySummarySchema, templateSchema, undoFinishSchema, undoMovedRestSchema } from "@/features/today/status-schemas";
import { addTripExpense, deleteTripExpense, movePoint, payBooking, restoreSkipped, setBookingCalendar, setPointCalendar, toggleItem, undoTrip } from "@/features/travel/actions";
import { expenseSchema, moveSchema, skipKeySchema } from "@/features/travel/schemas";
import { loadPhoneCalendar } from "./calendar";
import type { PhoneAccount } from "./check-phone";
import type { AccountStage, PhoneFunctions } from "./contract";
import { loadPhoneHabits } from "./habits";
import { loadPhoneModules } from "./modules";
import { searchPhone } from "./search";
import { loadPhoneNotifications } from "./notifications";
import { changeSchema, saveChange } from "./save-change";
import { loadPhoneToday } from "./today";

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
const layersSchema = z.strictObject({ showSport: z.boolean(), showRenewals: z.boolean(), showPages: z.boolean() }).partial();
const newBlockSchema = createBlockSchema.transform(withNote);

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
    args: z.tuple([sportTargetSchema, isoDateSchema, sessionMoveSchema.shape.start, sessionMoveSchema.shape.end]),
    run: ([target, date, start, end]) => moveSession(target, date, start, end),
  },
  setFirstStepsHidden: { stages: ["active"], args: z.tuple([z.boolean()]), run: ([hidden]) => setFirstStepsHidden(hidden) },
  payBooking: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, bookingId]) => payBooking(tripId, bookingId) },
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
  saveActivity: { stages: ["active"], args: z.tuple([activityInputSchema.transform(withNote)]), run: ([input]) => saveActivity(input) },
  undoSession: { stages: ["active"], args: z.tuple([idSchema, sessionBeforeSchema]), run: ([id, before]) => undoSession(id, before) },
  deleteItems: { stages: ["active"], args: z.tuple([deleteItemsSchema]), run: ([input]) => deleteItems(input) },
  addTripExpense: { stages: ["active"], args: z.tuple([idSchema, expenseSchema]), run: ([tripId, input]) => addTripExpense(tripId, input) },
  deleteTripExpense: { stages: ["active"], args: z.tuple([idSchema, idSchema]), run: ([tripId, paymentId]) => deleteTripExpense(tripId, paymentId) },
  saveDaySummary: { stages: ["active"], args: z.tuple([saveDaySummarySchema]), run: ([input]) => saveDaySummary(input) },
  changeEntries: { stages: ["active"], args: z.tuple([opsSchema]), run: ([ops]) => changeEntries(ops) },
  undoMovedRest: { stages: ["active"], args: z.tuple([undoMovedRestSchema]), run: ([input]) => undoMovedRest(input) },
  notifications: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneNotifications(supabase, userId) },
  markNotificationsRead: { stages: ["active"], args: z.tuple([z.array(idSchema).min(1).max(100)]), run: ([ids]) => markRead(ids) },
  savePhoneDevice: { stages: ["active"], args: z.tuple([z.strictObject({ token: z.string().max(300), label: z.string().max(80) })]), run: ([input]) => savePhoneDevice(input) },
  modules: { stages: ["active"], args: z.tuple([]), run: (_args, { supabase, userId }) => loadPhoneModules(supabase, userId) },
  setModule: { stages: ["active"], args: z.tuple([z.enum(MODULE_KEYS), z.boolean()]), run: ([key, on]) => setModule(key, on) },
  setModuleOrder: { stages: ["active"], args: z.tuple([z.array(z.enum(TILE_KEYS)).max(TILE_KEYS.length)]), run: ([order]) => setModuleOrder(order) },
  createPage: { stages: ["active"], args: z.tuple([z.object({ title: z.string().max(200), icon: z.string().max(40), kind: z.enum(["blank", "tasks", "database"]) })]), run: ([page]) => createNamedPage(page) },
  search: { stages: ["active"], args: z.tuple([z.string().max(100)]), run: ([query], { supabase, userId }) => searchPhone(supabase, userId, query) },
  undoTrip: { stages: ["active"], args: z.tuple([z.json()]), run: ([snapshot]) => undoTrip(snapshot) },
};
