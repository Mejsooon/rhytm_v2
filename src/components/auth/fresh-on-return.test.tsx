import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { expect, test } from "vitest";

import { FreshOnReturn } from "./fresh-on-return";

test("po ukryciu i powrocie trasy formularz zaczyna od nowa", async () => {
  const ekran = (mode: "visible" | "hidden") => (
    <Activity mode={mode}>
      <FreshOnReturn>{(wizyta) => <input aria-label="Hasło" data-wizyta={wizyta} />}</FreshOnReturn>
    </Activity>
  );
  const { rerender } = render(ekran("visible"));
  await userEvent.type(screen.getByLabelText("Hasło"), "tajne");
  rerender(ekran("hidden"));
  rerender(ekran("visible"));
  expect(screen.getByLabelText("Hasło")).toHaveValue("");
  expect(screen.getByLabelText("Hasło")).not.toHaveAttribute("data-wizyta", "0");
});
