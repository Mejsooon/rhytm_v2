import { AppState } from "react-native";
import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView, State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import type { PhoneOnboarding } from "@/features/phone/contract";

import { refreshAccount, run } from "~/auth/session";
import { ToastProvider } from "~/components/toast";

import { StartScreen } from ".";

jest.mock("~/api/call", () => ({ ORIGIN: "https://rhytm.test", APP_HEADERS: {} }));
jest.mock("~/auth/session", () => ({ run: jest.fn(), refreshAccount: jest.fn(), signOut: jest.fn() }));
let mockId = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `n${++mockId}` }));
jest.mock("expo-haptics", () => ({ impactAsync: async () => {}, ImpactFeedbackStyle: {} }));
jest.mock("expo-localization", () => ({ Weekday: { SUNDAY: 1 }, getCalendars: () => [{ timeZone: "Europe/London", uses24hourClock: false, firstWeekday: 1 }] }));
jest.mock("~/data/changes", () => ({ isQueueLoaded: () => true, useUnsent: () => 0 }));

const server = run as unknown as jest.Mock;
const saved = () => server.mock.calls.filter(([name]) => name === "saveOnboardingStep").map(([, ...args]) => args);
const press = (name: string | RegExp, role: "button" | "radio" = "button") => fireEvent.press(screen.getByRole(role, { name }));
const WORK = { id: "w", title: "Praca albo zajęcia", category: "Praca", start: 540, end: 780 } as const;
const GYM = { id: "s", title: "Siłownia", category: "Sport", start: 1080, end: 1140 } as const;

async function show() {
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <StartScreen />
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await act(async () => {});
}

async function open({ draft, ...more }: Omit<Partial<PhoneOnboarding>, "draft"> & { draft?: Partial<PhoneOnboarding["draft"]> } = {}, answer: object = { ok: true, result: { ok: true } }) {
  const start: PhoneOnboarding = { reached: 1, savedDay: null, hasHealth: true, isFree: true, ...more, draft: { name: "", goals: [], sports: [], blocks: [], habit: "", when: null, frequency: "daily", ...draft } };
  server.mockImplementation(async (name: string) => (name === "onboarding" ? { ok: true, result: start } : answer));
  await show();
}

beforeEach(() => {
  jest.clearAllMocks();
  mockId = 0;
  // 8:12 on the phone
  jest.useFakeTimers({ now: new Date(2026, 10, 17, 8, 12) });
});
afterEach(() => jest.useRealTimers());

it("needs a name and a goal, and saves them with the phone's time settings", async () => {
  await open();
  expect(screen.getByRole("button", { name: "Dalej" })).toBeDisabled();
  await fireEvent.changeText(screen.getByLabelText("Mów mi"), "Mejson");
  await press("Regularnie trenować");
  await press("Joga");
  await press("Dalej");
  expect(saved()).toEqual([[1, { display_name: "Mejson", goals: ["train"], sports: ["Joga"], timezone: "Europe/London", week_start: "sun", clock: "12" }]]);
  expect(screen.getByText("Ułóż swój dzień")).toBeOnTheScreen();
});

it("stops a fourth optional module on Free, but not on a paid plan", async () => {
  await open({ draft: { goals: ["learn", "proj", "money"] } });
  await press("Jeść lepiej");
  expect(screen.getByText(/Plan Free ma 3 moduły/)).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Jeść lepiej" })).not.toBeSelected();
  // Passwords have no limit
  await press("Uporządkować hasła");
  expect(screen.queryByText(/Plan Free ma 3 moduły/)).toBeNull();
  expect(screen.getByRole("button", { name: "Uporządkować hasła" })).toBeSelected();
});

it("offers no health goals without the consent", async () => {
  await open({ hasHealth: false });
  expect(screen.queryByRole("button", { name: "Lepiej spać" })).toBeNull();
  expect(screen.getByText(/dołożysz po włączeniu danych o zdrowiu/)).toBeOnTheScreen();
});

it("a failed save stays on the step with everything in it", async () => {
  await open({ draft: { name: "Mejson", goals: ["learn"] } }, { ok: false, code: "offline" });
  await press("Dalej");
  expect(screen.getByText(/Sprawdź internet/)).toBeOnTheScreen();
  expect(screen.getByDisplayValue("Mejson")).toBeOnTheScreen();
});

it("taps two blocks onto the day and saves it", async () => {
  await open({ reached: 2, draft: { goals: ["learn"] } });
  expect(screen.getByRole("button", { name: "Ułóż 2 bloki" })).toBeDisabled();
  await press(/^Dodaj: Praca albo zajęcia/);
  await press(/^Dodaj: Czytanie/);
  await press("Dalej");
  expect(saved()).toEqual([[2, { date: "2026-11-17", blocks: [{ title: "Praca albo zajęcia", category: "Praca", start: 540, end: 780 }, { title: "Czytanie", category: "Nauka", start: 1230, end: 1260 }] }]]);
});

it("plans tomorrow in the evening, and keeps a day that is already saved", async () => {
  jest.setSystemTime(new Date(2026, 10, 17, 20, 30));
  await open({ reached: 2, draft: { blocks: [WORK, GYM] } });
  expect(screen.getByText("Ułóż swoje jutro")).toBeOnTheScreen();
  await press("Pomiń");
  expect(saved()[0][1]).toMatchObject({ date: "2026-11-18" });
  await screen.unmount();
  await open({ reached: 2, savedDay: "2026-11-17", draft: { blocks: [WORK, GYM] } });
  expect(screen.getByText("Ułóż swój dzień")).toBeOnTheScreen();
});

it("an own block starts at the hour one typed, not over another one", async () => {
  await open({ reached: 2, draft: { blocks: [GYM] } });
  await press("Własny blok");
  await fireEvent.changeText(screen.getByLabelText("Godzina i nazwa"), "18:15 Kolacja");
  expect(screen.getByText("O 18:15 masz już coś na osi.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Godzina i nazwa"), "7:30 Kawa");
  expect(screen.getByText("Ta godzina już minęła.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Godzina i nazwa"), "19:00 kolacja");
  await press("Dodaj o 19:00");
  expect(screen.getByRole("button", { name: "Kolacja, 19:00–20:00, zmień" })).toBeOnTheScreen();
});

it("changes the time of a block and removes it", async () => {
  await open({ reached: 2, draft: { blocks: [{ ...WORK, start: 960, end: 1050 }, GYM] } });
  await press(/^Siłownia/);
  for (let i = 0; i < 3; i++) await press("Wcześniej o 15 minut");
  expect(screen.getByText("Zachodzi na: Praca albo zajęcia, 16:00–17:30.")).toBeOnTheScreen();
  await press("Później o 15 minut");
  await press("30 min", "radio");
  await press("Zapisz 17:30–18:00");
  await press("Siłownia, 17:30–18:00, zmień");
  await press("Usuń z planu");
  expect(screen.queryByRole("button", { name: /^Siłownia/ })).toBeNull();
});

it("a finger let go outside the axis adds nothing", async () => {
  await open({ reached: 2, draft: { goals: ["learn"] } });
  await act(async () => {
    fireGestureHandler(getByGestureTestId("Czytanie"), [{ state: State.BEGAN }, { state: State.ACTIVE, absoluteX: 10, absoluteY: 10 }, { absoluteX: 10, absoluteY: -40 }, { state: State.END }]);
    await jest.advanceTimersByTimeAsync(50);
  });
  expect(screen.getByRole("button", { name: "Ułóż 2 bloki" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: /^Dodaj: Czytanie/ })).toBeOnTheScreen();
});

it("holding a block without moving it opens its sheet", async () => {
  await open({ reached: 2, draft: { blocks: [GYM] } });
  await act(async () => {
    fireGestureHandler(getByGestureTestId("s"), [{ state: State.BEGAN }, { state: State.ACTIVE, translationX: 0, translationY: 0 }, { state: State.END, translationX: 0, translationY: 0 }]);
    await jest.advanceTimersByTimeAsync(50);
  });
  expect(screen.getByRole("button", { name: "Zapisz 18:00–19:00" })).toBeOnTheScreen();
});

it("coming back the next day plans that day", async () => {
  await open({ reached: 2, draft: { blocks: [WORK, GYM] } });
  jest.setSystemTime(new Date(2026, 10, 18, 9, 0));
  await act(async () => jest.mocked(AppState.addEventListener).mock.calls.forEach(([, heard]) => heard("active")));
  await press("Dalej");
  expect(saved()[0][1]).toMatchObject({ date: "2026-11-18" });
});

it("a second quick tap does not skip the next step", async () => {
  await open({ reached: 2, draft: { blocks: [WORK, GYM] } });
  await press("Pomiń");
  await press("Pomiń");
  expect(saved()).toHaveLength(1);
  expect(screen.getByText("Wybierz jeden nawyk")).toBeOnTheScreen();
});

it("an own habit may begin like one of the ideas", async () => {
  await open({ reached: 3, draft: { blocks: [GYM] } });
  await fireEvent.changeText(screen.getByLabelText("Własny nawyk"), "Woda 2 l");
  expect(screen.getByDisplayValue("Woda 2 l")).toBeOnTheScreen();
  await press("Woda 2 l", "radio");
  expect(screen.queryByDisplayValue("Woda 2 l")).toBeNull();
});

it("ends with a habit after a block and opens the app", async () => {
  await open({ reached: 3, draft: { goals: ["train"], blocks: [WORK, GYM] } }, { ok: true, redirect: "/dzis" });
  await press("Rozciąganie 10 min", "radio");
  expect(screen.getByText("Kiedy to zrobisz?")).toBeOnTheScreen();
  await press("Po: Siłownia", "radio");
  expect(screen.getByText("Codziennie zaraz po bloku „Siłownia”: rozciąganie 10 min.")).toBeOnTheScreen();
  await press("Dalej");
  expect(saved()).toEqual([[3, { habit: { name: "Rozciąganie 10 min", time: 1140, frequency: "daily" } }]]);
  expect(refreshAccount).toHaveBeenCalled();
});

it("skipping the habit saves none, even a chosen one", async () => {
  await open({ reached: 3, draft: { blocks: [GYM], habit: "Woda 2 l", when: "rano" } }, { ok: true, redirect: "/dzis" });
  await press("Pomiń");
  expect(saved()).toEqual([[3, { habit: null }]]);
});

it("a setup that could not be loaded can be asked for again", async () => {
  server.mockResolvedValue({ ok: false, code: "offline" });
  await show();
  await press("Spróbuj ponownie");
  expect(server.mock.calls.filter(([name]) => name === "onboarding")).toHaveLength(2);
});
