import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";

import { ToastProvider } from "~/components/toast";

import { ExerciseScreen } from "./exercise";
import { ExercisesScreen } from "./exercises";
import { SportProvider } from "./provider";
import { NOW, sport } from "./sample-sport";
import { TemplateScreen } from "./template";
import { TemplatesScreen } from "./templates";

const mockRun = jest.fn();
const mockGo = jest.fn();
const mockParams = { id: "" };
let mockData: unknown;
let mockPrevented: ((event: { data: { action: { target?: string } }; repeat: () => void }) => void) | null = null;
jest.mock("expo-router", () => ({
  useNavigation: () => ({ isFocused: () => true, setParams: ({ id }: { id: string }) => (mockParams.id = id) }),
  useNavigationContainerRef: () => ({ dispatch: mockGo }),
  usePreventRemove(isOn: boolean, onPrevented: typeof mockPrevented) {
    mockPrevented = isOn ? onPrevented : null;
    return () => (mockPrevented = null);
  },
  useRouter: () => ({ push: mockGo, back: () => (mockPrevented ? mockPrevented({ data: { action: {} }, repeat: () => mockGo("back") }) : mockGo("back")), dismissTo: mockGo, canGoBack: () => true }),
  usePathname: () => "/moduly/sport/szablony",
  useLocalSearchParams: () => mockParams,
  useFocusEffect: (effect: () => void) => jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));
jest.mock("expo-crypto", () => ({ randomUUID: () => "id" }));
jest.mock("~/auth/session", () => ({ run: (...args: unknown[]) => mockRun(...args) }));
jest.mock("~/data/network", () => ({ isOnline: () => true, onNetwork: () => () => {}, useNetworkNotice: () => null }));
jest.mock("~/data/screens", () => ({ useScreen: () => ({ data: mockData, loadedAt: 1, hasFailed: false, refresh: async () => {} }) }));

const settle = () => act(async () => {});
async function show(body: React.ReactNode, id = "") {
  mockParams.id = id;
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
const later = () => act(async () => jest.advanceTimersByTime(20_000));
const own = { id: "own", name: "Wymach kulą", kind: "wr", bodyweight: false, hidden: false, rest_s: null, note: null, muscle_group: "Nogi", equipment: null };

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockData = { ...sport, exercises: [...sport.exercises, own] };
  mockRun.mockImplementation(async () => ({ ok: true, result: { ok: true, id: "made" } }));
});

it("shows the limit instead of a fourth template", async () => {
  mockData = { ...sport, templates: ["a", "b", "c"].map((id) => ({ ...sport.templates[0], id })) };
  await show(<TemplatesScreen />);
  await press("Nowy szablon");
  expect(screen.getByText("Masz już 3 z 3 szablonów")).toBeOnTheScreen();
  expect(mockGo).not.toHaveBeenCalled();
});

it("saves all changes of a template at once", async () => {
  await show(<TemplateScreen />, "legs");
  await press("Edytuj");
  await fireEvent.changeText(screen.getByLabelText("Nazwa szablonu"), "Dół");
  await press("Więcej serii: Przysiad ze sztangą");
  await press("Piątek", "checkbox");
  expect(calls("saveTemplate")).toEqual([]);
  await press("Gotowe");
  expect(calls("saveTemplate")).toMatchObject([[{ id: "legs", name: "Dół", weekdays: [3, 5], startTime: "18:30", items: [{ exerciseName: "Przysiad ze sztangą", setsCount: 4 }] }]]);
  expect(screen.getByRole("button", { name: "Edytuj" })).toBeOnTheScreen();
});

it("asks before it drops a template that cannot be saved, and saves one that can", async () => {
  await show(<TemplateScreen />, "legs");
  await press("Edytuj");
  await press("Usuń z szablonu: Przysiad ze sztangą");
  await press("Wróć: Szablony");
  expect(screen.getByText("Odrzucić zmiany?")).toBeOnTheScreen();
  expect(mockGo).not.toHaveBeenCalled();
  await press("Cofnij");
  await fireEvent.changeText(screen.getByLabelText("Nazwa szablonu"), "Dół");
  await press("Wróć: Szablony");
  expect(calls("saveTemplate")).toMatchObject([[{ name: "Dół", items: [{ exerciseName: "Przysiad ze sztangą" }] }]]);
  expect(mockGo).toHaveBeenLastCalledWith("back");
});

it("makes one template from a new draft with a new exercise", async () => {
  await show(
    <>
      <TemplatesScreen />
      <TemplateScreen />
    </>,
    "nowy",
  );
  await press("Nowy szablon");
  await fireEvent.changeText(screen.getByLabelText("Nazwa szablonu"), "Góra");
  await press("Dodaj ćwiczenie");
  await fireEvent.changeText(screen.getByLabelText("Szukaj ćwiczenia"), "pompki diamentowe");
  await press(/^Dodaj „pompki diamentowe”/);
  await press("Dodaj do szablonu");
  await press("Gotowe");
  await act(async () => jest.advanceTimersByTime(1000));
  await press("Gotowe");
  expect(calls("saveTemplate")).toMatchObject([[{ name: "Góra", items: [{ exerciseName: "Pompki diamentowe" }] }]]);
  expect(calls("saveTemplate")[0][0]).not.toHaveProperty("id");
});

it("keeps the changes open when they were not saved on the way out", async () => {
  mockRun.mockResolvedValue({ ok: false, code: "server" });
  await show(<TemplateScreen />, "legs");
  await press("Edytuj");
  await fireEvent.changeText(screen.getByLabelText("Nazwa szablonu"), "Dół");
  await press("Wróć: Szablony");
  expect(mockGo).not.toHaveBeenCalled();
  expect(screen.getByDisplayValue("Dół")).toBeOnTheScreen();
  mockRun.mockResolvedValue({ ok: true, result: { ok: true, id: "legs" } });
  await press("Wróć: Szablony");
  expect(mockGo).toHaveBeenLastCalledWith("back");
});

it("saves the changes also when the tab bar leaves the module", async () => {
  await show(<TemplateScreen />, "legs");
  await press("Edytuj");
  await fireEvent.changeText(screen.getByLabelText("Nazwa szablonu"), "Dół");
  const action = { type: "POP_TO", target: "modules" };
  await act(async () => mockPrevented!({ data: { action }, repeat: () => {} }));
  expect(calls("saveTemplate")).toMatchObject([[{ name: "Dół" }]]);
  expect(mockGo).toHaveBeenLastCalledWith(action);
});

it("does not make a new template twice after a failure", async () => {
  await show(
    <>
      <TemplatesScreen />
      <TemplateScreen />
    </>,
    "nowy",
  );
  await press("Nowy szablon");
  await fireEvent.changeText(screen.getByLabelText("Nazwa szablonu"), "Góra");
  await press("Dodaj ćwiczenie");
  await press(/^Wyciskanie na ławce/, "checkbox");
  await press("Gotowe");
  await act(async () => jest.advanceTimersByTime(1000));
  mockRun.mockResolvedValueOnce({ ok: false, code: "server" });
  await press("Gotowe");
  await press("Ponów");
  expect(calls("saveTemplate")).toHaveLength(2);
  expect(calls("saveTemplate")[1][0]).not.toHaveProperty("id");
});

it("does not take back an exercise that is already saved without it", async () => {
  await show(<TemplateScreen />, "legs");
  await press("Edytuj");
  await press("Dodaj ćwiczenie");
  await press(/^Wyciskanie na ławce/, "checkbox");
  await press("Gotowe");
  await act(async () => jest.advanceTimersByTime(1000));
  await press("Usuń z szablonu: Przysiad ze sztangą");
  await press("Gotowe");
  expect(calls("saveTemplate")).toMatchObject([[{ items: [{ exerciseName: "Wyciskanie na ławce" }] }]]);
  await press("Cofnij");
  expect(screen.getByText("Tego już nie można cofnąć.")).toBeOnTheScreen();
});

it("deletes a template only after the time for taking it back", async () => {
  await show(<TemplateScreen />, "legs");
  await press("Edytuj");
  await press("Usuń");
  await press("Cofnij");
  await later();
  expect(calls("deleteTemplate")).toEqual([]);
  await press("Edytuj");
  await press("Usuń");
  await later();
  expect(calls("deleteTemplate")).toEqual([["legs"]]);
});

it("hides a used exercise and brings it back", async () => {
  await show(<ExerciseScreen />, "bench");
  await press("Ukryj z wyboru");
  await press("Cofnij");
  expect(calls("setExerciseHidden")).toEqual([[{ id: "bench" }, true], [{ id: "bench" }, false]]);
});

it("lets only an unused own exercise be deleted, and changes a built-in one in part", async () => {
  await show(<ExerciseScreen />, "own");
  await press("Usuń ćwiczenie");
  await later();
  expect(calls("deleteExercise")).toEqual([["own"]]);
  await screen.unmount();
  await show(<ExerciseScreen />, "bench");
  expect(screen.queryByRole("button", { name: "Usuń ćwiczenie" })).toBeNull();
  await press("Edytuj");
  expect(screen.queryByLabelText("Nazwa ćwiczenia")).toBeNull();
});

it("adds an exercise straight to the list and refuses a taken name", async () => {
  await show(<ExercisesScreen />);
  await press("Nowe ćwiczenie");
  await fireEvent.changeText(screen.getByLabelText("Nazwa ćwiczenia"), "wymach kulą");
  expect(screen.getByText("Takie ćwiczenie już jest.")).toBeOnTheScreen();
  await fireEvent.changeText(screen.getByLabelText("Nazwa ćwiczenia"), "Wymach hantlem");
  await press("Dodaj ćwiczenie");
  await press("Cofnij");
  expect(calls("saveExercise")).toMatchObject([[{ name: "Wymach hantlem" }]]);
  expect(calls("deleteExercise")).toEqual([["made"]]);
});
