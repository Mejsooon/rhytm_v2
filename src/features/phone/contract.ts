// The agreement between the server and the phone app (mobile/), imported by both. Installed apps are not updated all at
// once: functions and optional fields may be added, a breaking change gets a new name.
import type { changeOccurrence, createBlock } from "@/features/calendar/actions";
import type { changeEntries } from "@/features/food/entry-actions";
import type { MealToConfirm } from "@/features/food/load-food";
import type { createHabit, deleteSleepLog, discardHabit, saveSleepLog } from "@/features/habits/actions";
import type { planGymSession, saveRun } from "@/features/sport/actions";
import type { ActivityKindRow } from "@/features/sport/activities";
import type { saveActivity } from "@/features/sport/activity-actions";
import type { deleteItems, undoSession } from "@/features/sport/session-actions";
import type { Busy } from "@/features/today/slots-model";
import type { TodayData } from "@/features/today/load-today";
import type { extendOccurrence, finishBlock, insertFromTemplate, moveOccurrence, restoreOccurrence, saveDaySummary, undoFinishBlock, undoMovedRest } from "@/features/today/status-actions";
import type { addTripExpense, deleteTripExpense, payBooking, toggleItem, undoTrip } from "@/features/travel/actions";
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

// The same arguments and answers as in the web's action
type Web<Action extends (...args: never[]) => Promise<unknown>> = (...args: Parameters<Action>) => Awaited<ReturnType<Action>>;

export type PhoneFunctions = {
  accountState: () => { stage: AccountStage; deletionRequestedAt: string | null; isOnboarded: boolean };
  confirmStart: (input: { isOldEnough: boolean; healthConsent: boolean }) => ActionResult;
  restoreAccount: () => ActionResult;
  // The only way the phone checks things off, also with the internet
  saveChange: (change: PhoneChange) => ChangeResult;
  today: () => PhoneToday;
  finishBlock: Web<typeof finishBlock>;
  undoFinishBlock: Web<typeof undoFinishBlock>;
  extendOccurrence: Web<typeof extendOccurrence>;
  moveOccurrence: Web<typeof moveOccurrence>;
  restoreOccurrence: Web<typeof restoreOccurrence>;
  insertFromTemplate: Web<typeof insertFromTemplate>;
  createBlock: Web<typeof createBlock>;
  changeOccurrence: Web<typeof changeOccurrence>;
  setFirstStepsHidden: (hidden: boolean) => ActionResult;
  payBooking: Web<typeof payBooking>;
  toggleItem: Web<typeof toggleItem>;
  undoTrip: Web<typeof undoTrip>;
  createHabit: Web<typeof createHabit>;
  discardHabit: Web<typeof discardHabit>;
  saveSleepLog: Web<typeof saveSleepLog>;
  deleteSleepLog: Web<typeof deleteSleepLog>;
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
