import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Activity } from "react";
import { expect, test } from "vitest";

import { FreshOnReturn } from "./fresh-on-return";

test("starts the form over after the route was hidden and shown again", async () => {
  const view = (mode: "visible" | "hidden") => (
    <Activity mode={mode}>
      <FreshOnReturn>{(visit) => <input aria-label="Hasło" data-visit={visit} />}</FreshOnReturn>
    </Activity>
  );
  const { rerender } = render(view("visible"));
  await userEvent.type(screen.getByLabelText("Hasło"), "tajne");
  rerender(view("hidden"));
  rerender(view("visible"));
  expect(screen.getByLabelText("Hasło")).toHaveValue("");
  expect(screen.getByLabelText("Hasło")).not.toHaveAttribute("data-visit", "0");
});
