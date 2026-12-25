// The agreement between the server and the phone app (mobile/), imported by both. Installed apps are not updated all at
// once: functions and optional fields may be added, a breaking change gets a new name.
import type { stopAnswer, rateAnswer, setConversationSources, openConversation, deleteConversation, forgetMemory, waitForData, setReturn, dropReturn, answerReturn, postponeReturn, endReturn, saveConsent, saveAddressForm, saveChangeModules, saveWebSearch, saveTalkSwitch, editMemory, forgetMemories, restoreMemories, deleteAllConversations, withdrawConsent } from "@/features/assistant/actions";
import type { Access } from "@/features/assistant/access";
import type { ChangeView } from "@/features/assistant/changes/change-store";
import type { ChatClock } from "@/features/assistant/conversation-groups";
import type { AssistantUsage, HistorySummary } from "@/features/assistant/load-conversations";
import type { MemoryView } from "@/features/assistant/memory/memory-store";
import type { applyChange, applyFill, applyMenu, applyPlan, chooseChange, declineChange, redoChange, refreshChange, undoChange } from "@/features/assistant/changes/change-actions";
import type { ChatData } from "@/features/assistant/load-chat";
import type { ReturnCardData } from "@/features/today/load-return-card";
import type { changeOccurrence, createBlock, loadMoveBusy } from "@/features/calendar/actions";
import type { createCategory, deleteCategory, moveCategory, setCategoryHidden, updateCategory } from "@/features/categories/actions";
import type { BlockProject, CalendarData, CalendarProfile, PageDate, RenewalItem, TermItem } from "@/features/calendar/load-calendar";
import type { Occurrence } from "@/features/calendar/occurrences";
import type { CalendarSettings } from "@/features/calendar/settings";
import type { saveCalendarSettings } from "@/features/calendar/settings-actions";
import type { changeEntries, setShopping, undoEntries, undoShopping } from "@/features/food/entry-actions";
import type { saveFoodGoal } from "@/features/food/goal-actions";
import type { MealToConfirm } from "@/features/food/load-food";
import type { FoodData } from "@/features/food/model";
import type { deleteProduct, restoreProduct, saveProduct, undoSaveProduct } from "@/features/food/product-actions";
import type { deleteRecipe, saveRecipe, toggleFavorite, undoDeleteRecipe, undoSaveRecipe } from "@/features/food/recipe-actions";
import type { addHabitNote, createHabit, deleteHabit, deleteHabitNote, deleteSleepLog, discardHabit, saveSleepLog, setHabitArchived, setHabitReminder, undoHabitArchive, undoHabitEdit, updateHabit } from "@/features/habits/actions";
import type { SleepLog } from "@/features/habits/sleep";
import type { setHealthConsent } from "@/features/health/actions";
import type { BlockSeries } from "@/features/habits/block-items";
import type { HabitNoteRow } from "@/features/habits/load-habits";
import type { setModule, setModuleOrder } from "@/features/modules/actions";
import type { AccountModule, TileKey } from "@/features/modules/model";
import type { cloneDatabase, createBlankPage, createDatabase, createNamedPage, createSubpage, duplicatePage, fillDatabase, savePageBody, setDatabase, setRowIcon, updatePage } from "@/features/pages/doc-actions";
import type { LoadedDatabase, LoadedPage } from "@/features/pages/load-page";
import type { SearchGroup, SearchItem } from "@/features/search/actions";
import type { addBook, deleteBook, deleteGenre, finishBook, patchBook, restoreBook, restoreGenre, saveGenre, setBookGoal, undoBook, updateBook } from "@/features/learn/book-actions";
import type { addCourse, deleteTerm, dropLessonTime, loadStudyBusy, restoreTerm, saveTerm, setLearnGoal, setTermDone, undoTerm } from "@/features/learn/course-actions";
import type { LearnData } from "@/features/learn/model";
import type { markRead } from "@/features/notifications/inbox-actions";
import type { saveNotificationSettings, sendTestPush } from "@/features/notifications/actions";
import type { savePhoneDevice, setDeviceEnabled } from "@/features/notifications/push-actions";
import type { saveOnboardingStep } from "@/features/onboarding/actions";
import type { OnboardingDraft, Step } from "@/features/onboarding/model";
import type { Plan } from "@/features/plan/limits";
import type { deleteArea, saveArea, undoDeleteArea } from "@/features/projects/area-actions";
import type { loadBlockTaskOptions, setBlockTasks, undoBlockTasks } from "@/features/projects/block-tasks";
import type { ProjectsData } from "@/features/projects/model";
import type { addProject, changeProject, loadProjectBusy, planAttention, undoProject } from "@/features/projects/project-actions";
import type { deleteTask as deleteProjectTask, setTaskStatus } from "@/features/projects/task-actions";
import type { changePassword, requestEmailChange, revokeSession } from "@/features/settings/account-actions";
import type { saveClock, saveGoals, saveTrackedSports } from "@/features/settings/actions";
import type { loadAccountSettings, loadCategorySettings, loadGeneralSettings, loadNotificationSettings } from "@/features/settings/load-settings";
import type {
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
import type { MoneyData, Tx } from "@/features/money/model";
import type { importStatement, loadKnown, undoImport } from "@/features/money/import-actions";
import type { addColumn, addOption, addRow, copyRows, deleteColumn, deletePage, deletePageRows, deleteRow, fetchLinkTitles, importCsvRows, importRows, insertRow, movePageRows, purgePageRows, reorderFields, reorderPages, restoreColumn, restorePage, restorePageRows, restoreRow, saveColumn, saveRowBody, saveTableSettings, setFavorite, setRowValues, updateRow } from "@/features/pages/actions";
import type { deleteCategory as deletePasswordCategory, saveCategory as savePasswordCategory, undoDeleteCategory as undoDeletePasswordCategory } from "@/features/passwords/category-actions";
import type { PasswordsData } from "@/features/passwords/model";
import type { createVault, resetVault, rewrapVault, saveVaultSettings } from "@/features/vault/actions";
import type { VaultResponse } from "@/features/vault/get-vault";
import type { FieldOption } from "@/features/pages/fields";
import type { addSubscription, deleteSubscription, setSubscriptionActive, setSubscriptionRemind, undoAddSubscription, undoImportSubscriptions, undoSubscription, updateSubscription } from "@/features/money/subscription-actions";
import type { copyWorkout, deleteTemplate, planGymSession, saveRun, saveSessionAsTemplate, saveTemplate } from "@/features/sport/actions";
import type { ActivityKindRow } from "@/features/sport/activities";
import type { saveActivity } from "@/features/sport/activity-actions";
import type { SportData } from "@/features/sport/load-sport";
import type { deleteItems, extendRun, markMissed, moveSession, restoreToPlan, undoSession } from "@/features/sport/session-actions";
import type { SportItem } from "@/features/sport/model";
import type { deleteExercise, saveExercise, setExerciseHidden } from "@/features/sport/exercise-actions";
import type { GymSaveResult } from "@/features/sport/gym-actions";
import type { PhoneWorkout } from "./workout";
import type { addTask, deleteTask } from "@/features/tasks/actions";
import type { Busy } from "@/features/today/slots-model";
import type { TodayData } from "@/features/today/load-today";
import type { extendOccurrence, finishBlock, insertFromTemplate, moveOccurrence, restoreOccurrence, saveDaySummary, undoFinishBlock, undoMovedRest } from "@/features/today/status-actions";
import type {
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
import type { sendFeedback } from "@/features/help/actions";
import type { emptyTrash } from "@/features/settings/trash-actions";
import type { TrashItem } from "@/features/settings/trash-model";
import type { SkipItem, TravelData, TripContext, TripData } from "@/features/travel/model";
import type { ActionResult } from "@/lib/action-result";
import type { ChangeResult, PhoneChange } from "./changes";
import type { removeForever, restoreFromTrash, undoRestore } from "./trash";
import type { changeCourseAtOnce, undoCourseAtOnce } from "./learn";
import type { ProjectHistory, saveProjectTask, undoProjectTask } from "./projects";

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
  // null: no assistant, or nothing may come from it
  returnCard?: ReturnCardData | null;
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
  // Missing in a copy saved by an older app
  blockMin?: CalendarSettings["blockMin"];
  weekNumbers?: boolean;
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

// What a tile counts its one number from. null: not on the account, without the consent or could not be read.
// `isEmpty`: nothing was ever added there.
export type ModuleTiles = {
  // The workouts of the week that starts at `from`
  sport: { isEmpty: boolean; from: string; items: (Pick<SportItem, "title" | "date" | "startMin" | "durationMin" | "planned"> & { skippedAt: string | null })[] } | null;
  // Cents of `month` (2026-11); `limits` together, null without any
  pieniadze: { isEmpty: boolean; month: string; currency: string; left: number; income: number; spent: number; limits: { spent: number; sum: number } | null } | null;
  // The 7 days up to `date`
  nauka: { isEmpty: boolean; date: string; minutes: number; goalHours: number } | null;
  // In progress, those at risk first
  projekty: { isEmpty: boolean; active: { done: number; total: number; isAtRisk: boolean }[] } | null;
  podroze: { isEmpty: boolean; next: { title: string; start: string; end: string } | null } | null;
  // kcal of `date`
  odzywianie: { isEmpty: boolean; date: string; eaten: number; planned: number; target: number } | null;
};

export type PhoneModules = {
  timezone: string;
  clock: "24" | "12";
  // null: could not be read; the server still guards the limit
  plan: Plan | null;
  modules: AccountModule[];
  // The user's own order; tiles that are not in it come after
  order: TileKey[];
  hasHealth: boolean;
  tiles: ModuleTiles;
  vault: { isSet: boolean; entries: number } | null;
  // An empty title: "Nowa strona". `color`: of a drawn icon.
  pages: { id: string; title: string; rows: number; emoji: string | null; color: string | null }[];
  trash: number | null;
  // null: an account without the assistant
  conversations: { hasNew: boolean } | null;
};

// The whole Sport module; empty without the consent to health data. `lastMonth` (2027-03): how far the plan reaches.
export type PhoneSport = Pick<SportData, "profile" | "items" | "exercises" | "setsHistory" | "templates" | "activityKinds" | "draft"> & { hasHealth: boolean; lastMonth: string; plan: Plan | null };

// The whole Food module; empty without the consent to health data. Entries from 31 days back to four weeks ahead.
export type PhoneFood = FoodData & { hasHealth: boolean };
// An older week, only to look at. `from`: its first day.
export type FoodWeek = Pick<FoodData, "entries" | "trainings"> & { from: string };

// Addresses of private files by their path, valid for an hour
export type PhotoType = "image/png" | "image/jpeg" | "image/webp" | "image/gif";
export type PhoneFiles = Record<string, string>;
export type PhonePage = {
  id: string;
  title: string;
  icon: string;
  // Only for icons stored without a color
  color: string;
  favorite: boolean;
  // The others are subpages, which only the search shows
  isTop: boolean;
  databases: number;
  // Without children
  rows: number;
  // Not checked off
  tasks: number;
  // The beginning of the text and the names of rows, for the search
  text: string;
  names: string[];
};
export type PhonePages = { pages: PhonePage[]; databases: number; plan: Plan | null; files: PhoneFiles };
export type PhonePageView = LoadedPage & { files: PhoneFiles };
export type PhoneRowContent = { databases: LoadedDatabase[]; pages: string[]; files: PhoneFiles };

// The whole Travel module. Points have the length and the time of a saved route, but not its line.
export type PhoneTravel = TravelData & { plan: Plan | null };

// Money of one month; the lists of accounts, categories, limits and month sums are always whole
export type PhoneMoney = MoneyData & { timezone: string };
export type PhoneMoneySearch = { txs: Tx[]; isCut: boolean };

export type PhoneSearchGroup = { title: SearchGroup["title"] | "Pieniądze"; items: SearchItem[] };
export type PhoneSearch = { ok: true; groups: PhoneSearchGroup[] } | { ok: false; message: string };

// Where a new account stopped in the first setup. `savedDay`: of the blocks already saved.
export type PhoneOnboarding = { reached: Step; draft: OnboardingDraft; savedDay: string | null; hasHealth: boolean; isFree: boolean };

// The key and every secret are only encrypted here
export type PhonePasswords = { vault: VaultResponse; data: PasswordsData; plan: Plan | null };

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
  copyWorkout: Web<typeof copyWorkout>;
  sport: () => PhoneSport;
  saveWorkout: (workout: PhoneWorkout) => GymSaveResult;
  saveExercise: Web<typeof saveExercise>;
  setExerciseHidden: Web<typeof setExerciseHidden>;
  deleteExercise: Web<typeof deleteExercise>;
  saveTemplate: Web<typeof saveTemplate>;
  deleteTemplate: Web<typeof deleteTemplate>;
  saveSessionAsTemplate: Web<typeof saveSessionAsTemplate>;
  // null: the current month
  money: (month: string | null) => PhoneMoney;
  moneyMonth: (month: string) => Tx[];
  searchMoney: (query: string) => PhoneMoneySearch;
  addTransaction: Web<typeof addTransaction>;
  updateTransaction: Web<typeof updateTransaction>;
  duplicateTransaction: Web<typeof duplicateTransaction>;
  deleteTransactions: Web<typeof deleteTransactions>;
  restoreTransactions: Web<typeof restoreTransactions>;
  discardTransaction: Web<typeof discardTransaction>;
  saveAccount: Web<typeof saveAccount>;
  removeAccount: Web<typeof removeAccount>;
  unarchiveAccount: Web<typeof unarchiveAccount>;
  undoAccount: Web<typeof undoAccount>;
  saveMoneyCategory: Web<typeof saveMoneyCategory>;
  undoMoneyCategory: Web<typeof undoMoneyCategory>;
  deleteMoneyCategory: Web<typeof deleteMoneyCategory>;
  restoreMoneyCategory: Web<typeof restoreMoneyCategory>;
  addSubscription: Web<typeof addSubscription>;
  updateSubscription: Web<typeof updateSubscription>;
  setSubscriptionActive: Web<typeof setSubscriptionActive>;
  setSubscriptionRemind: Web<typeof setSubscriptionRemind>;
  undoSubscription: Web<typeof undoSubscription>;
  undoAddSubscription: Web<typeof undoAddSubscription>;
  deleteSubscription: Web<typeof deleteSubscription>;
  restoreSubscription: Web<typeof restoreRow>;
  // Saved transactions around the dates of a bank statement, to find the ones the file repeats
  knownTransactions: Web<typeof loadKnown>;
  importStatement: Web<typeof importStatement>;
  undoImport: Web<typeof undoImport>;
  // rows: values by field; options: kinds from the file that the table does not have yet
  importSubscriptions: (blockId: string, rows: Record<string, unknown>[], options: Record<string, FieldOption[]>) => Awaited<ReturnType<typeof importCsvRows>>;
  undoImportSubscriptions: Web<typeof undoImportSubscriptions>;
  showRenewals: (on: boolean) => ActionResult;
  showTodayRenewals: (on: boolean) => ActionResult;
  learn: () => LearnData;
  addCourse: Web<typeof addCourse>;
  // Up to three changes saved together; `undo` goes to undoCourse as it came
  changeCourse: Web<typeof changeCourseAtOnce>;
  undoCourse: Web<typeof undoCourseAtOnce>;
  dropLessonTime: Web<typeof dropLessonTime>;
  setLearnGoal: Web<typeof setLearnGoal>;
  // What stands in the calendar in the next 14 days, without the blocks of this course
  studyBusy: (excludeCourseId: string | null) => Awaited<ReturnType<typeof loadStudyBusy>>;
  saveTerm: Web<typeof saveTerm>;
  undoTerm: Web<typeof undoTerm>;
  setTermDone: Web<typeof setTermDone>;
  deleteTerm: Web<typeof deleteTerm>;
  restoreTerm: Web<typeof restoreTerm>;
  addBook: Web<typeof addBook>;
  updateBook: Web<typeof updateBook>;
  patchBook: Web<typeof patchBook>;
  finishBook: Web<typeof finishBook>;
  undoBook: Web<typeof undoBook>;
  deleteBook: Web<typeof deleteBook>;
  restoreBook: Web<typeof restoreBook>;
  setBookGoal: Web<typeof setBookGoal>;
  saveGenre: Web<typeof saveGenre>;
  deleteGenre: Web<typeof deleteGenre>;
  restoreGenre: Web<typeof restoreGenre>;
  food: () => PhoneFood;
  // How many weeks from now, below zero
  foodWeek: (week: number) => FoodWeek;
  undoEntries: Web<typeof undoEntries>;
  setShopping: Web<typeof setShopping>;
  undoShopping: Web<typeof undoShopping>;
  saveRecipe: Web<typeof saveRecipe>;
  undoSaveRecipe: Web<typeof undoSaveRecipe>;
  toggleFavorite: Web<typeof toggleFavorite>;
  deleteRecipe: Web<typeof deleteRecipe>;
  undoDeleteRecipe: Web<typeof undoDeleteRecipe>;
  saveProduct: Web<typeof saveProduct>;
  undoSaveProduct: Web<typeof undoSaveProduct>;
  deleteProduct: Web<typeof deleteProduct>;
  restoreProduct: Web<typeof restoreProduct>;
  pages: () => PhonePages;
  // null: there is no such page any more
  page: (id: string) => PhonePageView | null;
  // Databases and subpages in the content of a row
  rowContent: (rowId: string) => PhoneRowContent | null;
  // Rows that hold the database of this one, outermost first, and the row itself. Empty: not on this page.
  rowPath: (pageId: string, rowId: string) => { databaseId: string; rowId: string }[];
  addColumn: Web<typeof addColumn>;
  addOption: Web<typeof addOption>;
  copyRows: Web<typeof copyRows>;
  createBlankPage: Web<typeof createBlankPage>;
  createDatabase: Web<typeof createDatabase>;
  cloneDatabase: Web<typeof cloneDatabase>;
  linkTitles: Web<typeof fetchLinkTitles>;
  photoPlace: (type: PhotoType) => { ok: true; path: string; address: string } | { ok: false; message: string };
  photoUrl: (path: string) => { ok: true; url: string } | { ok: false; message: string };
  // A picture in base64; the answer goes into `own:<path>`
  savePageIcon: (base64: string) => { ok: true; path: string } | { ok: false; message: string };
  // Own icons, the newest first
  pageIcons: () => { path: string; url: string }[];
  createSubpage: Web<typeof createSubpage>;
  deleteColumn: Web<typeof deleteColumn>;
  deletePage: Web<typeof deletePage>;
  deletePageRows: Web<typeof deletePageRows>;
  duplicatePage: Web<typeof duplicatePage>;
  fillDatabase: Web<typeof fillDatabase>;
  importRows: Web<typeof importRows>;
  insertRow: Web<typeof insertRow>;
  movePageRows: Web<typeof movePageRows>;
  purgePageRows: Web<typeof purgePageRows>;
  reorderFields: Web<typeof reorderFields>;
  reorderPages: Web<typeof reorderPages>;
  restoreColumn: Web<typeof restoreColumn>;
  restorePage: Web<typeof restorePage>;
  restorePageRows: Web<typeof restorePageRows>;
  saveColumn: Web<typeof saveColumn>;
  savePageBody: Web<typeof savePageBody>;
  saveRowBody: Web<typeof saveRowBody>;
  saveTableSettings: Web<typeof saveTableSettings>;
  setDatabase: Web<typeof setDatabase>;
  setFavorite: Web<typeof setFavorite>;
  setRowIcon: Web<typeof setRowIcon>;
  setRowValues: Web<typeof setRowValues>;
  updatePage: Web<typeof updatePage>;
  passwords: () => PhonePasswords;
  vault: () => VaultResponse;
  createVault: Web<typeof createVault>;
  rewrapVault: Web<typeof rewrapVault>;
  resetVault: Web<typeof resetVault>;
  saveVaultSettings: Web<typeof saveVaultSettings>;
  // The server requires `strict` and the version on the screen: a save must not write over another one
  addPassword: Web<typeof addRow>;
  updatePassword: Web<typeof updateRow>;
  deletePassword: Web<typeof deleteRow>;
  restorePassword: Web<typeof restoreRow>;
  savePasswordCategory: Web<typeof savePasswordCategory>;
  deletePasswordCategory: Web<typeof deletePasswordCategory>;
  undoDeletePasswordCategory: Web<typeof undoDeletePasswordCategory>;
  travel: () => PhoneTravel;
  createTrip: Web<typeof createTrip>;
  undoCreateTrip: Web<typeof undoCreateTrip>;
  updateTrip: Web<typeof updateTrip>;
  setTripCalendar: Web<typeof setTripCalendar>;
  fillPackingList: Web<typeof fillPackingList>;
  deleteTrip: Web<typeof deleteTrip>;
  restoreTrip: Web<typeof restoreTrip>;
  savePoint: Web<typeof savePoint>;
  deletePoint: Web<typeof deletePoint>;
  setTravel: Web<typeof setTravel>;
  saveBooking: Web<typeof saveBooking>;
  deleteBooking: Web<typeof deleteBooking>;
  refundBooking: Web<typeof refundBooking>;
  addItem: Web<typeof addItem>;
  deleteItem: Web<typeof deleteItem>;
  uncheckItems: Web<typeof uncheckItems>;
  findPlaces: Web<typeof findPlaces>;
  lookupCity: Web<typeof lookupCity>;
  // Fetches the route that leads to the point and saves it
  loadRoute: Web<typeof loadRoute>;
  projects: () => ProjectsData;
  // Six weeks of time and the log, newest first
  projectHistory: (id: string) => ProjectHistory;
  // What stands in the calendar in the next 60 days, without the fixed blocks of this project
  projectBusy: (projectId: string | null) => Awaited<ReturnType<typeof loadProjectBusy>>;
  addProject: Web<typeof addProject>;
  changeProject: Web<typeof changeProject>;
  // Undoes every change of a project and of its tasks, except for saveProjectTask
  undoProject: Web<typeof undoProject>;
  planAttention: Web<typeof planAttention>;
  saveProjectTask: Web<typeof saveProjectTask>;
  undoProjectTask: Web<typeof undoProjectTask>;
  setProjectTaskStatus: Web<typeof setTaskStatus>;
  deleteProjectTask: Web<typeof deleteProjectTask>;
  saveArea: Web<typeof saveArea>;
  deleteArea: Web<typeof deleteArea>;
  undoDeleteArea: Web<typeof undoDeleteArea>;
  markMissed: Web<typeof markMissed>;
  restoreToPlan: Web<typeof restoreToPlan>;
  extendRun: Web<typeof extendRun>;
  dayBusy: (excludeKey: string | null, day: string) => Awaited<ReturnType<typeof loadMoveBusy>>;
  addTripExpense: Web<typeof addTripExpense>;
  deleteTripExpense: Web<typeof deleteTripExpense>;
  saveDaySummary: Web<typeof saveDaySummary>;
  changeEntries: Web<typeof changeEntries>;
  undoMovedRest: Web<typeof undoMovedRest>;
  notifications: () => PhoneNotifications;
  markNotificationsRead: Web<typeof markRead>;
  savePhoneDevice: Web<typeof savePhoneDevice>;
  modules: () => PhoneModules;
  setModule: Web<typeof setModule>;
  setModuleOrder: Web<typeof setModuleOrder>;
  createPage: Web<typeof createNamedPage>;
  search: (query: string) => PhoneSearch;
  settings: () => PhoneSettings;
  accountSettings: () => PhoneAccountSettings;
  assistant: () => PhoneAssistant | null;
  assistantSettings: () => PhoneAssistantSettings | null;
  stopAnswer: Web<typeof stopAnswer>;
  rateAnswer: Web<typeof rateAnswer>;
  setConversationSources: Web<typeof setConversationSources>;
  openConversation: Web<typeof openConversation>;
  deleteConversation: Web<typeof deleteConversation>;
  forgetMemory: Web<typeof forgetMemory>;
  waitForData: Web<typeof waitForData>;
  setReturn: Web<typeof setReturn>;
  dropReturn: Web<typeof dropReturn>;
  answerReturn: Web<typeof answerReturn>;
  postponeReturn: Web<typeof postponeReturn>;
  endReturn: Web<typeof endReturn>;
  saveConsent: Web<typeof saveConsent>;
  saveAddressForm: Web<typeof saveAddressForm>;
  saveChangeModules: Web<typeof saveChangeModules>;
  saveWebSearch: Web<typeof saveWebSearch>;
  saveTalkSwitch: Web<typeof saveTalkSwitch>;
  editMemory: Web<typeof editMemory>;
  forgetMemories: Web<typeof forgetMemories>;
  restoreMemories: Web<typeof restoreMemories>;
  deleteAllConversations: Web<typeof deleteAllConversations>;
  withdrawConsent: Web<typeof withdrawConsent>;
  applyChange: Web<typeof applyChange>;
  applyFill: Web<typeof applyFill>;
  applyMenu: Web<typeof applyMenu>;
  applyPlan: Web<typeof applyPlan>;
  chooseChange: Web<typeof chooseChange>;
  declineChange: Web<typeof declineChange>;
  redoChange: Web<typeof redoChange>;
  refreshChange: Web<typeof refreshChange>;
  undoChange: Web<typeof undoChange>;
  trash: () => PhoneTrash;
  restoreFromTrash: Web<typeof restoreFromTrash>;
  undoRestore: Web<typeof undoRestore>;
  removeForever: Web<typeof removeForever>;
  emptyTrash: Web<typeof emptyTrash>;
  sendFeedback: Web<typeof sendFeedback>;
  saveProfile: (patch: { display_name?: string; timezone?: string; weight_kg?: string; height_cm?: string }) => ActionResult;
  saveGoals: Web<typeof saveGoals>;
  saveClock: Web<typeof saveClock>;
  saveTrackedSports: Web<typeof saveTrackedSports>;
  saveFoodGoal: Web<typeof saveFoodGoal>;
  saveCalendarSettings: Web<typeof saveCalendarSettings>;
  updateCategory: Web<typeof updateCategory>;
  setCategoryHidden: Web<typeof setCategoryHidden>;
  moveCategory: Web<typeof moveCategory>;
  deleteCategory: Web<typeof deleteCategory>;
  saveNotificationSettings: Web<typeof saveNotificationSettings>;
  setDeviceEnabled: Web<typeof setDeviceEnabled>;
  sendTestPush: Web<typeof sendTestPush>;
  // A JPEG or a PNG in base64
  savePhoto: (base64: string) => ActionResult;
  removePhoto: () => ActionResult;
  changeEmail: Web<typeof requestEmailChange>;
  changePassword: Web<typeof changePassword>;
  signOutOthers: () => ActionResult;
  revokeSession: Web<typeof revokeSession>;
  // Answers with a redirect to /logowanie once the account is switched off
  deleteAccount: (word: string) => ActionResult;
};

// The questions themselves go through /api/rozmowy, which streams the answer
export type PhoneAssistant = ChatData & { hasHealth: boolean };
// recent: what it changed within 30 days, the newest first
export type PhoneAssistantSettings = { access: Access; usage: AssistantUsage; history: HistorySummary; recent: ChangeView[]; memories: MemoryView[]; clock: Pick<ChatClock, "timezone" | "today" | "clock">; hasHealth: boolean };

export type PhoneSettings = Awaited<ReturnType<typeof loadGeneralSettings>> & {
  timezones: { value: string; city: string; offset: string }[];
  calendar: CalendarSettings;
  categories: Awaited<ReturnType<typeof loadCategorySettings>>;
  // Devices are null when they could not be read
  notifications: Pick<NotificationSettings, "settings" | "habits"> & { devices: NotificationSettings["devices"] | null };
  modules: AccountModule[];
  plan: Plan | null;
  // Names of the modules at the limit of Free
  fullLimits: string[];
  trash: number | null;
  // null: not on this account
  assistant: { hasConsent: boolean } | null;
};
type NotificationSettings = Awaited<ReturnType<typeof loadNotificationSettings>>;
export type PhoneAccountSettings = Awaited<ReturnType<typeof loadAccountSettings>>;

// loadedAt: what emptying covers, so that something deleted later stays
export type PhoneTrash = { loadedAt: string; timeZone: string; items: TrashItem[] };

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
