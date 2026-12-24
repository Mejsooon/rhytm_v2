import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { resolve } from "~/data/changes";

import { ConflictSheet } from "./conflict-sheet";
import { describeMoment, describeState, describeUnsent } from "./describe";
import { useSignOut } from "./sign-out";
import { Button } from "~/components/button";

const mockSignOut = jest.fn();
let mockUnsent = 0;
let mockLoaded = true;
let mockConflicts: unknown[] = [];
jest.mock("~/auth/session", () => ({ signOut: (options?: object) => mockSignOut(options) }));
jest.mock("~/data/changes", () => ({ resolve: jest.fn(), isQueueLoaded: () => mockLoaded, useConflicts: () => mockConflicts, useUnsent: () => mockUnsent }));

const entry = { thing: { kind: "block", blockId: "b1", date: "2026-12-24" }, title: "Bieg 10 km", target: { status: "done", reason: null }, conflict: { status: "missed", reason: "tired" }, at: new Date().toISOString(), seen: [], savedAt: null } as const;

function SignOut() {
  const { signOut, question } = useSignOut();
  return (
    <>
      <Button label="Wyloguj" onPress={signOut} />
      {question}
    </>
  );
}
const press = (name: string) => fireEvent.press(screen.getByRole("button", { name }));

beforeEach(() => jest.clearAllMocks());

test("a conflict shows both versions and passes on the choice", async () => {
  mockConflicts = [["block:b1", entry]];
  await render(<ConflictSheet isAllowed />);
  expect(screen.getByText("Zrobiony")).toBeOnTheScreen();
  expect(screen.getByText("Niezrobiony · Zmęczenie")).toBeOnTheScreen();
  await press("Zostaw z innego urządzenia");
  expect(resolve).toHaveBeenCalledWith("block:b1", false);
});

test("signing out with unsent changes asks first", async () => {
  mockUnsent = 0;
  await render(<SignOut />);
  await press("Wyloguj");
  expect(mockSignOut).toHaveBeenCalledTimes(1);

  mockUnsent = 3;
  await act(async () => screen.rerender(<SignOut />));
  await press("Wyloguj");
  expect(mockSignOut).toHaveBeenCalledTimes(1);
  await press("Wyloguj mimo to");
  expect(mockSignOut).toHaveBeenCalledTimes(2);
});

test("signing out before the queue is read keeps what may wait in it", async () => {
  mockUnsent = 0;
  mockLoaded = false;
  await render(<SignOut />);
  await press("Wyloguj");
  expect(mockSignOut).toHaveBeenCalledWith({ keepChanges: true });
  mockLoaded = true;
});

test("names states, moments and numbers", () => {
  const habit = { thing: { kind: "habit", habitId: "h1", date: "2026-12-24" }, unit: "l" } as const;
  expect(describeState(habit, { done: false, amount: 1.5 })).toBe("Niezrobiony · 1,5 l");
  expect(describeState({ thing: { kind: "task", id: "t1" } }, { done: true })).toBe("Zrobione");
  const now = new Date(2026, 11, 24, 9, 0);
  expect(describeMoment(new Date(2026, 11, 24, 7, 5).toISOString(), now)).toBe("dziś, 07:05");
  expect(describeMoment(new Date(2026, 11, 23, 23, 59).toISOString(), now)).toBe("wczoraj, 23:59");
  expect(describeMoment(new Date(2026, 11, 20, 12, 0).toISOString(), now)).toBe("20.12, 12:00");
  expect([1, 3, 12, 22].map((count) => describeUnsent(count).split(" ").slice(0, 3).join(" "))).toEqual(["1 odhaczenie czeka", "3 odhaczenia czekają", "12 odhaczeń czeka", "22 odhaczenia czekają"]);
});
