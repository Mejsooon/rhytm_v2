import { act, fireEvent, render, screen } from "@testing-library/react-native";

import { Button } from "./button";
import { ToastProvider, useToast } from "./toast";

function Buttons({ undoFirst, undoSecond }: { undoFirst: () => void; undoSecond: () => void }) {
  const toast = useToast();
  return (
    <>
      <Button label="A" onPress={() => toast("Pierwsza", undoFirst)} />
      <Button label="B" onPress={() => toast("Druga", undoSecond)} />
    </>
  );
}

const undoFirst = jest.fn();
const undoSecond = jest.fn();

beforeEach(async () => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  await render(
    <ToastProvider>
      <Buttons undoFirst={undoFirst} undoSecond={undoSecond} />
    </ToastProvider>,
  );
});
afterEach(() => jest.useRealTimers());

const wait = (ms: number) => act(async () => jest.advanceTimersByTime(ms));

test("disappears after 6 seconds", async () => {
  await fireEvent.press(screen.getByText("A"));
  await wait(5900);
  expect(screen.getByText("Pierwsza")).toBeTruthy();
  await wait(200);
  expect(screen.queryByText("Pierwsza")).toBeNull();
});

test("a second change counts from zero, and undo takes back the new one", async () => {
  await fireEvent.press(screen.getByText("A"));
  await wait(5000);
  await fireEvent.press(screen.getByText("B"));
  await wait(5000);
  await fireEvent.press(screen.getByText("Cofnij"));
  expect(undoSecond).toHaveBeenCalledTimes(1);
  expect(undoFirst).not.toHaveBeenCalled();
  expect(screen.queryByText("Druga")).toBeNull();
});
