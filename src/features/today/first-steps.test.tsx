import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { setFirstStep, setFirstStepsHidden, refresh } = vi.hoisted(() => ({
  setFirstStep: vi.fn(),
  setFirstStepsHidden: vi.fn(),
  refresh: vi.fn(),
}));
vi.mock("./actions", () => ({ setFirstStep, setFirstStepsHidden }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { FirstSteps } from "./first-steps";

const done = { blok: true, nawyk: false, sen: false, trening: false, push: false };

describe("FirstSteps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setFirstStep.mockResolvedValue({ ok: true });
    setFirstStepsHidden.mockResolvedValue({ ok: true });
  });

  it("a click on the field checks the step at once and saves it", async () => {
    render(<FirstSteps done={done} onOpen={vi.fn()} />);
    await userEvent.click(screen.getByRole("checkbox", { name: "Oznacz jako zrobione: Utwórz pierwszy nawyk" }));
    expect(setFirstStep).toHaveBeenCalledWith("nawyk", true);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "40");
  });

  it("\"Ukryj listę\" leaves a bar with \"Pokaż\" that brings the list back", async () => {
    render(<FirstSteps done={done} onOpen={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Ukryj" }));
    expect(setFirstStepsHidden).toHaveBeenCalledWith(true);
    expect(screen.getByRole("status")).toHaveTextContent("Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.");
    await userEvent.click(screen.getByRole("button", { name: "Pokaż" }));
    expect(setFirstStepsHidden).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("region", { name: "Pierwsze kroki" })).toBeInTheDocument();
  });

  it("an open step without an address opens a dialog on Today", async () => {
    const onOpen = vi.fn();
    render(<FirstSteps done={done} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole("button", { name: "Zapisz sen" }));
    expect(onOpen).toHaveBeenCalledWith("sen");
  });
});
