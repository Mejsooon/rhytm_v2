import { render, screen, within } from "@testing-library/react";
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

const done = { profil: true, blok: false, nawyk: false, trening: false, push: false, strona: false };

describe("FirstSteps", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setFirstStep.mockResolvedValue({ ok: true });
    setFirstStepsHidden.mockResolvedValue({ ok: true });
  });

  it("pierścień z postępem, plakietka „nowe konto” i notatka ile kroków zostało", () => {
    render(<FirstSteps done={done} onOpen={vi.fn()} />);
    expect(screen.getByText("nowe konto")).toBeInTheDocument();
    expect(screen.getByText("Zajmie to około 5 minut")).toBeInTheDocument();
    const pierscien = screen.getByRole("progressbar", { name: "Postęp pierwszych kroków" });
    expect(pierscien).toHaveAttribute("aria-valuenow", "1");
    expect(pierscien).toHaveAttribute("aria-valuemax", "6");
    expect(screen.getByText(/Jeszcze 5 kroków i „Dziś” pokaże Twój tydzień\./)).toBeInTheDocument();
    expect(screen.getByText(/1 z 6 zrobione/)).toBeInTheDocument();
  });

  it("zrobiony krok ma plakietkę „Zrobione”, niezrobione przyciski akcji z makiety", () => {
    render(<FirstSteps done={done} onOpen={vi.fn()} />);
    const profil = screen.getByRole("button", { name: "Odznacz: Uzupełnij profil" }).closest("li")!;
    expect(within(profil).getByText("Zrobione")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz bieg" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dodaj nawyk" })).toBeInTheDocument();
  });

  it("klik w pole odhacza krok od razu i zapisuje", async () => {
    render(<FirstSteps done={done} onOpen={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Oznacz jako zrobione: Utwórz pierwszy nawyk" }));
    expect(setFirstStep).toHaveBeenCalledWith("nawyk", true);
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "2");
  });

  it("„Ukryj listę” zostawia pasek z „Pokaż”, który przywraca listę", async () => {
    render(<FirstSteps done={done} onOpen={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Ukryj listę" }));
    expect(setFirstStepsHidden).toHaveBeenCalledWith(true);
    expect(screen.getByRole("status")).toHaveTextContent("Lista „Pierwsze kroki” jest ukryta. Wrócisz do niej z menu Pomoc i opinie.");
    await userEvent.click(screen.getByRole("button", { name: "Pokaż" }));
    expect(setFirstStepsHidden).toHaveBeenLastCalledWith(false);
    expect(screen.getByRole("heading", { name: "Pierwsze kroki" })).toBeInTheDocument();
  });

  it("wszystkie kroki zrobione: lista znika", () => {
    const { container } = render(
      <FirstSteps done={{ profil: true, blok: true, nawyk: true, trening: true, push: true, strona: true }} onOpen={vi.fn()} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("niezrobiony krok bez adresu otwiera okno na Dziś", async () => {
    const onOpen = vi.fn();
    render(<FirstSteps done={done} onOpen={onOpen} />);
    await userEvent.click(screen.getByRole("button", { name: "Dodaj blok" }));
    expect(onOpen).toHaveBeenCalledWith("blok");
  });
});
