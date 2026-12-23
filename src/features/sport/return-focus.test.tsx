import { useState } from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";

vi.mock("sonner", () => ({ toast: vi.fn() }));

import { SportDialog } from "./sport-dialog";

// Like "Zapisz bieg" → "Zaplanuj ten bieg": the second dialog takes the place of the first
function TestScreen() {
  const [dialog, setDialog] = useState<"a" | "b" | null>(null);
  return (
    <>
      <button onClick={() => setDialog("a")}>Otwórz</button>
      <button>Inny</button>
      {dialog === "a" && (
        <SportDialog title="Pierwsze" pending={false} actions={null} onClose={() => setDialog(null)}>
          <button onClick={() => setDialog("b")}>Zamień</button>
        </SportDialog>
      )}
      {dialog === "b" && (
        <SportDialog title="Drugie" pending={false} actions={null} onClose={() => setDialog(null)}>
          <input aria-label="Pole" />
        </SportDialog>
      )}
    </>
  );
}

it("a dialog opened in place of another keeps focus, and gives it back to the screen button when closed", async () => {
  const user = userEvent.setup();
  render(<TestScreen />);
  for (let i = 0; i < 2; i++) {
    await user.click(screen.getByRole("button", { name: "Otwórz" }));
    await user.click(screen.getByRole("button", { name: "Zamień" }));
    const second = await screen.findByRole("dialog", { name: "Drugie" });
    await new Promise((r) => setTimeout(r, 30));
    expect(second.contains(document.activeElement)).toBe(true);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.getByRole("button", { name: "Otwórz" })).toHaveFocus());
  }
});

// Like saving a project that ends with a question: a button disabled while saving leaves focus on the page
function Question() {
  const [dialogs, setDialogs] = useState(0);
  return (
    <>
      <button onClick={() => setDialogs(1)}>Otwórz</button>
      {dialogs > 0 && (
        <SportDialog title="Pod spodem" pending={false} actions={null} onClose={() => setDialogs(0)}>
          <button
            onClick={(e) => {
              e.currentTarget.blur();
              setTimeout(() => setDialogs(2), 10);
            }}
          >
            Zapisz
          </button>
        </SportDialog>
      )}
      {dialogs > 1 && (
        <SportDialog title="Pytanie" pending={false} actions={null} onClose={() => setDialogs(1)}>
          <input aria-label="Pole" />
        </SportDialog>
      )}
    </>
  );
}

it("after closing a dialog above a dialog the focus stays in the one below, and returns to the screen at the end", async () => {
  const user = userEvent.setup();
  render(<Question />);
  await user.click(screen.getByRole("button", { name: "Otwórz" }));
  await user.click(screen.getByRole("button", { name: "Zapisz" }));
  // Radix moves Escape to the new dialog in effects, after it appears; act waits for them
  await act(() => new Promise((r) => setTimeout(r, 30)));
  expect(screen.getByRole("dialog", { name: "Pytanie" })).toBeInTheDocument();
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("dialog", { name: "Pytanie" })).toBeNull());
  await waitFor(() => expect(screen.getByRole("dialog", { name: "Pod spodem" }).contains(document.activeElement)).toBe(true));
  await user.keyboard("{Escape}");
  await waitFor(() => expect(screen.getByRole("button", { name: "Otwórz" })).toHaveFocus());
});
