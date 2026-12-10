import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { DeleteHabitDialog } from "./delete-habit-dialog";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("./actions", () => ({ deleteHabit: vi.fn() }));

describe("DeleteHabitDialog", () => {
  it("opis 14 px", () => {
    render(<DeleteHabitDialog habitId="h" name="Bieg" open onOpenChange={() => {}} />);
    expect(screen.getByText("Historia odhaczeń i notatki zostaną usunięte.")).toHaveClass(
      "text-sm",
    );
  });
});
