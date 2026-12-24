import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import { Sheet } from "./sheet";
import { Txt } from "./text";

const onClose = jest.fn();

function Screen() {
  const [open, setOpen] = useState(true);
  return (
    <Sheet
      open={open}
      title="Bieg"
      onClose={() => {
        onClose();
        setOpen(false);
      }}
    >
      <Txt>Treść</Txt>
    </Sheet>
  );
}

beforeEach(() => jest.clearAllMocks());

test.each(["Zamknij", "Zamknij tło"])("%s closes the sheet once", async (label) => {
  await render(<Screen />);
  await fireEvent.press(screen.getByLabelText(label, { includeHiddenElements: true }));
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("Android's back closes the sheet once", async () => {
  await render(<Screen />);
  await fireEvent(screen.getByText("Treść"), "requestClose");
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("a closed sheet is not on the screen", async () => {
  await render(
    <Sheet open={false} title="Bieg" onClose={() => {}}>
      <Txt>Treść</Txt>
    </Sheet>,
  );
  expect(screen.queryByText("Treść")).toBeNull();
});
