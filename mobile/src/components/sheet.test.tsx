import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";

import { Sheet } from "./sheet";
import { Txt } from "./text";

test("X and the background close the sheet once", async () => {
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
  await render(<Screen />);
  expect(screen.getByText("Treść")).toBeTruthy();
  await fireEvent.press(screen.getByLabelText("Zamknij"));
  const background = screen.queryByLabelText("Zamknij tło");
  if (background) await fireEvent.press(background);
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
