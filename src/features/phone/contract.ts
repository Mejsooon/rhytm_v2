// The agreement between the server and the phone app (mobile/), imported by both. Installed apps are not updated all at
// once: functions and optional fields may be added, a breaking change gets a new name.
import type { changeOccurrence, createBlock } from "@/features/calendar/actions";
import type { createCategory } from "@/features/categories/actions";
import type { BlockProject, CalendarData, CalendarProfile, PageDate, RenewalItem, TermItem } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { CalendarSettings } from "@/features/calendar/settings";
import type { changeEntries } from "@/features/food/entry-actions";
import type { MealToConfirm } from "@/features/food/load-food";
import type { addHabitNote, createHabit, deleteHabit, deleteHabitNote, deleteSleepLog, discardHabit, saveSleepLog, setHabitArchived, setHabitReminder, undoHabitArchive, undoHabitEdit, updateHabit } from "@/features/habits/actions";
import type { SleepLog } from "@/features/habits/sleep";
import type { setHealthConsent } from "@/features/health/actions";
import type { BlockSeries } from "@/features/habits/block-items";
import type { HabitNoteRow } from "@/features/habits/load-habits";
import type { markRead } from "@/features/notifications/inbox-actions";
import type { savePhoneDevice } from "@/features/notifications/push-actions";
import type { saveOnboardingStep } from "@/features/onboarding/actions";
import type { OnboardingDraft, Step } from "@/features/onboarding/model";
import type { Plan } from "@/features/plan/limits";
import type { loadBlockTaskOptions, setBlockTasks, undoBlockTasks } from "@/features/projects/block-tasks";
import type { planGymSession, saveRun } from "@/features/sport/actions";
import type { ActivityKindRow } from "@/features/sport/activities";
import type { saveActivity } from "@/features/sport/activity-actions";
import type { deleteItems, moveSession, undoSession } from "@/features/sport/session-actions";
import type { SportItem } from "@/features/sport/model";
import type { addTask, deleteTask } from "@/features/tasks/actions";
import type { Busy } from "@/features/today/slots-model";
import type { TodayData } from "@/features/today/load-today";
import type { extendOccurrence, finishBlock, insertFromTemplate, moveOccurrence, restoreOccurrence, saveDaySummary, undoFinishBlock, undoMovedRest } from "@/features/today/status-actions";
import type { addTripExpense, deleteTripExpense, movePoint, payBooking, restoreSkipped, setBookingCalendar, setPointCalendar, toggleItem, undoTrip } from "@/features/travel/actions";
import type { SkipItem, TripContext, TripData } from "@/features/travel/model";
import type { ActionResult } from "@/lib/action-result";
import type { ChangeResult, PhoneChange } from "./changes";

export const PHONE_PATH = "/api/telefon";
// Before there is a session: no token and no cookies
export const PHONE_ACCOUNT_PATH = "/api/telefon/konto";
// The page with Turnstile for the app's web view
export const CAPTCHA_PATH = "/telefon/sprawdzenie";
export const PHONE_AGENT = "RhytmPhone/";
export const VERSION_HEADER = "x-rhytm-version";

// How far the account is. Everything but the listed functions is closed until "active".
export type AccountStage = "start" | "onboarding" | "deleting" | "active";

export type RefusalCode = "session" | "start" | "onboarding" | "deleting" | "missing" | "arguments" | "version" | "unavailable" | "server";

// Everything the Today screen counts with. Maps and sets do not survive JSON.
export type PhoneToday = Pick<
  TodayData,
  "today" | "trip" | "firstSteps" | "hasStats" | "categories" | "tasks" | "occurrences" | "statuses" | "statusSince" | "habits" | "sleepLogs"
> & {
  profile: Pick<
    TodayData["profile"],
    "timezone" | "weekStart" | "clock" | "currency" | "displayName" | "sleepGoalMin" | "sleepBedtime" | "confirmAsk" | "eveningSummary" | "eveningSummaryMin" | "autoRoutines"
  >;
  hasHealth: boolean;
  checks: [habitId: string, dates: string[]][];
  progress: NonNullable<TodayData["progress"]>;
  // The project's title by project_task_id
  taskProjects: Record<string, string>;
  // Workouts from today on; blocks and the trip are counted on the phone
  busy: Busy[];
  renewals: NonNullable<TodayData["renewals"]>["due"];
  // How many meals wait for a decision
  meals: number;
  // Missing in a copy saved by an older app
  mealList?: MealToConfirm[];
  // For adding: workout templates and the user's own kinds of activity
  templates?: { id: string; name: string }[];
  kinds?: ActivityKindRow[];
};

export type CalendarLayers = Pick<CalendarSettings, "showSport" | "showRenewals" | "showPages">;

// Everything between two days. The phone counts it into days, a month and a list by itself.
export type PhoneCalendar = Pick<CalendarData, "categories" | "statuses" | "statusSince" | "tasks"> & {
  profile: CalendarProfile & Pick<CalendarSettings, "autoRoutines">;
  layers: CalendarLayers;
  hasHealth: boolean;
  // Whether the account has any block at all, not only in this range
  hasBlocks: boolean;
  range: { from: string; to: string };
  today: string;
  occurrences: Occurrence[];
  taskProjects: Record<string, string>;
  blockProjects: Record<string, BlockProject>;
  habits: PhoneToday["habits"];
  checks: PhoneToday["checks"];
  progress: PhoneToday["progress"];
  sport: SportItem[];
  renewals: RenewalItem[];
  terms: TermItem[];
  pageDates: PageDate[];
  // For the form of a block; missing in a copy saved by an older app
  projects?: CalendarData["projects"];
  projectCategoryId?: string | null;
  // The first day of every series: "following" from there means the whole of it
  seriesStarts?: Record<string, string>;
  // null: without trips, also when they could not be read
  trips: { context: TripContext; trips: TripData[]; skips: (SkipItem & { tripId: string; categoryId: string | null })[] } | null;
  // What is taken from today to a week ahead, whatever the range
  busy: Busy[];
};

// All habits, archived ones too, with their whole history. The phone counts days, streaks and the map by itself.
export type PhoneHabits = {
  profile: Pick<PhoneToday["profile"], "timezone" | "weekStart" | "clock">;
  today: string;
  habits: PhoneToday["habits"];
  checks: PhoneToday["checks"];
  progress: PhoneToday["progress"];
  // Newest first
  notes: HabitNoteRow[];
  // Recurring blocks a habit can be a task in
  series: BlockSeries[];
  // null: could not be read; the server still guards the limit
  plan: Plan | null;
  // Missing in a copy saved by an older app
  sleep?: PhoneSleep;
};

// The last 60 nights, oldest first; none without the consent to health data
export type PhoneSleep = { hasHealth: boolean; logs: SleepLog[]; goalMin: number; bedtime: string; isPushOn: boolean };

export type PhoneNotifications = {
  timezone: string;
  clock: "24" | "12";
  // `kind`: a newer server may know more of them. `block`: only a question "Jak poszło?" has one.
  items: { id: string; kind: string; title: string; body: string; url: string; createdAt: string; isRead: boolean; block: { blockId: string; date: string } | null }[];
};

// Where a new account stopped in the first setup. `savedDay`: of the blocks already saved.
export type PhoneOnboarding = { reached: Step; draft: OnboardingDraft; savedDay: string | null; hasHealth: boolean; isFree: boolean };

// The same arguments and answers as in the web's action
type Web<Action extends (...args: never[]) => Promise<unknown>> = (...args: Parameters<Action>) => Awaited<ReturnType<Action>>;

export type PhoneFunctions = {
  accountState: () => { stage: AccountStage; deletionRequestedAt: string | null; isOnboarded: boolean };
  confirmStart: (input: { isOldEnough: boolean; healthConsent: boolean }) => ActionResult;
  restoreAccount: () => ActionResult;
  onboarding: () => PhoneOnboarding;
  // The last step answers with a redirect to /dzis, like every step after it
  saveOnboardingStep: Web<typeof saveOnboardingStep>;
  // The only way the phone checks things off, also with the internet
  saveChange: (change: PhoneChange) => ChangeResult;
  today: () => PhoneToday;
  calendar: (range: PhoneCalendar["range"]) => PhoneCalendar;
  saveCalendarLayers: (layers: Partial<CalendarLayers>) => ActionResult;
  addTask: Web<typeof addTask>;
  deleteTask: Web<typeof deleteTask>;
  loadBlockTaskOptions: Web<typeof loadBlockTaskOptions>;
  setBlockTasks: Web<typeof setBlockTasks>;
  undoBlockTasks: Web<typeof undoBlockTasks>;
  movePoint: Web<typeof movePoint>;
  setPointCalendar: Web<typeof setPointCalendar>;
  setBookingCalendar: Web<typeof setBookingCalendar>;
  restoreSkipped: Web<typeof restoreSkipped>;
  finishBlock: Web<typeof finishBlock>;
  undoFinishBlock: Web<typeof undoFinishBlock>;
  extendOccurrence: Web<typeof extendOccurrence>;
  moveOccurrence: Web<typeof moveOccurrence>;
  restoreOccurrence: Web<typeof restoreOccurrence>;
  insertFromTemplate: Web<typeof insertFromTemplate>;
  createBlock: Web<typeof createBlock>;
  changeOccurrence: Web<typeof changeOccurrence>;
  createCategory: Web<typeof createCategory>;
  moveSession: Web<typeof moveSession>;
  setFirstStepsHidden: (hidden: boolean) => ActionResult;
  payBooking: Web<typeof payBooking>;
  toggleItem: Web<typeof toggleItem>;
  undoTrip: Web<typeof undoTrip>;
  createHabit: Web<typeof createHabit>;
  discardHabit: Web<typeof discardHabit>;
  habits: () => PhoneHabits;
  updateHabit: Web<typeof updateHabit>;
  undoHabitEdit: Web<typeof undoHabitEdit>;
  deleteHabit: Web<typeof deleteHabit>;
  setHabitArchived: Web<typeof setHabitArchived>;
  undoHabitArchive: Web<typeof undoHabitArchive>;
  addHabitNote: Web<typeof addHabitNote>;
  deleteHabitNote: Web<typeof deleteHabitNote>;
  saveSleepLog: Web<typeof saveSleepLog>;
  deleteSleepLog: Web<typeof deleteSleepLog>;
  setHabitReminder: Web<typeof setHabitReminder>;
  setHealthConsent: Web<typeof setHealthConsent>;
  saveRun: Web<typeof saveRun>;
  planGymSession: Web<typeof planGymSession>;
  saveActivity: Web<typeof saveActivity>;
  undoSession: Web<typeof undoSession>;
  deleteItems: Web<typeof deleteItems>;
  addTripExpense: Web<typeof addTripExpense>;
  deleteTripExpense: Web<typeof deleteTripExpense>;
  saveDaySummary: Web<typeof saveDaySummary>;
  changeEntries: Web<typeof changeEntries>;
  undoMovedRest: Web<typeof undoMovedRest>;
  notifications: () => PhoneNotifications;
  markNotificationsRead: Web<typeof markRead>;
  savePhoneDevice: Web<typeof savePhoneDevice>;
};

export type PhoneSession = { ok: true; accessToken: string; refreshToken: string };
type Refused<Reason extends string> = { ok: false; reason: Reason };

// "many": a limit, "captcha": Turnstile, "failed": try again. None of them says whether an account exists.
export type PhoneAccountFunctions = {
  signIn: (input: { email: string; password: string; captcha: string }) => PhoneSession | Refused<"password" | "many" | "captcha" | "failed">;
  signUp: (input: { email: string; password: string; terms: true; captcha: string }) => { ok: true } | Refused<"leaked" | "captcha" | "failed">;
  // "password": the e-mail is confirmed, but the password was not saved and has to be reset
  confirmCode: (input: { email: string; code: string; password: string }) => PhoneSession | Refused<"code" | "many" | "password">;
  sendCode: (input: { email: string; captcha: string }) => { ok: true } | Refused<"captcha">;
  sendReset: (input: { email: string; captcha: string }) => { ok: true } | Refused<"captcha">;
};

// What the page with Turnstile tells the app
export type CaptchaMessage = { type: "token"; token: string } | { type: "question" } | { type: "error" };
