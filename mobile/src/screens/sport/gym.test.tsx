import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ToastProvider } from "~/components/toast";
import { currentGym, setGym } from "~/data/workouts";

import { GymScreen } from "./gym";
import { SportScreen } from "./index";
import { SportProvider } from "./provider";
import { NOW, sport } from "./sample-sport";
import { WorkoutScreen } from "./workout";

const mockRun = jest.fn();
const mockGo = jest.fn();
let mockData: unknown;
let mockParams: object = {};
jest.mock("expo-router", () => ({
  useNavigation: () => ({ isFocused: () => true }),
  useRouter: () => ({ push: mockGo, navigate: mockGo, back: () => mockGo("back"), dismissTo: mockGo, canGoBack: () => true }),
  usePathname: () => "/moduly/sport/trwa",
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
  Redirect: () => null,
}));
let mockIds = 0;
jest.mock("expo-crypto", () => ({ randomUUID: () => `id-${++mockIds}` }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: async () => {} }) }));

const settle = () => act(async () => {});
async function show(body: React.ReactNode) {
  await render(
    <GestureHandlerRootView>
      <ToastProvider>
        <SportProvider>{body}</SportProvider>
      </ToastProvider>
    </GestureHandlerRootView>,
  );
  await settle();
}
const press = async (name: string | RegExp, role: "button" | "radio" | "checkbox" = "button") => {
  await fireEvent.press((await screen.findAllByRole(role, { name })).at(-1)!);
  await settle();
};
const calls = (name: string) => mockRun.mock.calls.filter(([called]) => called === name).map(([, ...args]) => args);
const both = (
  <>
    <SportScreen />
    <GymScreen />
  </>
);

beforeEach(async () => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockParams = {};
  await act(async () => setGym(null));
  mockData = { ...sport, exercises: [...sport.exercises, { id: "squat", name: "Przysiad ze sztangą", kind: "wr", bodyweight: false, rest_s: null, note: null, hidden: false }] };
  mockRun.mockImplementation(async (name: string) => ({ ok: true, result: name === "dayBusy" ? { ok: true, busy: [] } : { ok: true, id: "made" } }));
});

it("starts a template, fills a set in on the keypad and finishes", async () => {
  await show(both);
  await press("Dodaj trening");
  await press(/^Nogi\s*3 serie/);
  expect(mockGo).toHaveBeenLastCalledWith("/moduly/sport/trwa");
  // The first time: the keypad asks for the weight
  await press("Przysiad ze sztangą, seria 1: zrobiona", "checkbox");
  await press("8");
  await press("0");
  await press("Dalej: powtórzenia");
  await press("5");
  await press("Seria zrobiona");
  expect(screen.getByLabelText("Przerwa 3:00")).toBeOnTheScreen();
  await press("Zakończ");
  expect(screen.getByText("Pustych serii: 2. Nie zapiszemy ich.")).toBeOnTheScreen();
  await press("Zakończ i zapisz");
  expect(currentGym()).toBeNull();
  expect(mockGo).toHaveBeenLastCalledWith({ pathname: "/moduly/sport/[id]", params: { id: "s:id-1" } });
});

it("does not let a second workout replace the one with a finished set", async () => {
  await show(both);
  await press("Dodaj trening");
  await press(/^Nogi\s*3 serie/);
  await act(async () => setGym({ ...currentGym()!, exercises: currentGym()!.exercises.map((exercise) => ({ ...exercise, sets: exercise.sets.map((set) => ({ ...set, isDone: true, result: "5", load: "80" })) })) }));
  const { id } = currentGym()!;
  await press("Dodaj trening");
  await press(/^Bez szablonu/);
  expect(currentGym()!.id).toBe(id);
  await act(async () => jest.advanceTimersByTime(400));
  expect(screen.getByText("Najpierw zakończ trwający trening")).toBeOnTheScreen();
});

it("closes an empty past workout at once and asks about one with sets", async () => {
  await show(both);
  await press("Dodaj trening");
  await press(/^Zapisz siłownię/);
  await press("Dalej: serie");
  expect(currentGym()).toMatchObject({ mode: "later", title: "Nogi", day: "2026-11-16", startMin: 960 });
  const gym = currentGym()!;
  await press("Zamknij wpis");
  expect(currentGym()).toBeNull();
  await act(async () => setGym({ ...gym, exercises: gym.exercises.map((exercise) => ({ ...exercise, sets: exercise.sets.map((set) => ({ ...set, load: "80" })) })) }));
  await press("Zamknij wpis");
  expect(currentGym()).not.toBeNull();
  await press("Odrzuć trening");
  expect(currentGym()).toBeNull();
});

it("adds an exercise from the list", async () => {
  await show(both);
  await press("Dodaj trening");
  await press(/^Bez szablonu/);
  await press("Dodaj ćwiczenie");
  await fireEvent.changeText(screen.getByLabelText("Szukaj ćwiczenia"), "lawce");
  await press(/^Wyciskanie na ławce/, "checkbox");
  expect(currentGym()!.exercises).toMatchObject([{ id: "bench", sets: [{ previous: { load: 72.5, result: 5 } }, {}, {}] }]);
});

it("makes a new exercise and puts it in the workout", async () => {
  await show(both);
  await press("Dodaj trening");
  await press(/^Bez szablonu/);
  await press("Dodaj ćwiczenie");
  await fireEvent.changeText(screen.getByLabelText("Szukaj ćwiczenia"), "wymach kulą");
  await press(/^Dodaj „wymach kulą”/);
  await press("Dodaj do treningu");
  expect(calls("saveExercise")[0][0]).toMatchObject({ name: "Wymach kulą", group: "Klatka", kind: "wr", restS: 90 });
  expect(currentGym()!.exercises).toMatchObject([{ id: "made", name: "Wymach kulą" }]);
});

it("saves the changed sets of a finished workout and takes them back", async () => {
  mockParams = { id: "s:gym-2026-11-16" };
  await show(
    <>
      <WorkoutScreen />
      <GymScreen />
    </>,
  );
  await press("Edytuj");
  await press(/^Wyciskanie na ławce, seria 1, Ciężar, kg/);
  await press("Więcej o 2,5");
  await press("Schowaj klawiaturę");
  await press("Zapisz");
  await press("Zapisz zmiany");
  expect(calls("saveWorkout")[0][0]).toMatchObject({ id: "gym-2026-11-16", isEdit: true, exercises: [{ sets: [{ kg: 75, reps: 5 }, { kg: 60, reps: 8 }] }] });
  await press("Cofnij");
  expect(calls("saveWorkout")[1][0]).toMatchObject({ isEdit: true, exercises: [{ sets: [{ kg: 72.5 }, { kg: 60 }] }] });
});
