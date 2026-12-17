import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { createCategory, updateCategory } = vi.hoisted(() => ({
  createCategory: vi.fn(),
  updateCategory: vi.fn(),
}));
vi.mock("./actions", () => ({ createCategory, updateCategory }));

import { CategoryDialog } from "./category-dialog";

beforeEach(() => vi.clearAllMocks());

describe("CategoryDialog", () => {
  it("an empty name disables \"Dodaj kategorię\"", () => {
    render(<CategoryDialog onSaved={vi.fn()} onCancel={vi.fn()} />);
    expect(
      screen.getByRole("button", { name: "Dodaj kategorię" }),
    ).toBeDisabled();
  });

  it("saves the name with the chosen color and returns the category", async () => {
    createCategory.mockResolvedValue({ ok: true, id: "k9" });
    const onSaved = vi.fn();
    render(
      <CategoryDialog
        usedColors={["#1d4ed8"]}
        onSaved={onSaved}
        onCancel={vi.fn()}
      />,
    );
    await userEvent.type(screen.getByLabelText("Nazwa"), "Języki");
    await userEvent.click(screen.getByRole("button", { name: "Fioletowy" }));
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj kategorię" }),
    );
    expect(createCategory).toHaveBeenCalledWith({
      name: "Języki",
      color: "#7c3aed",
    });
    expect(onSaved).toHaveBeenCalledWith({
      id: "k9",
      name: "Języki",
      color: "#7c3aed",
    });
  });

  it("selects the first free color by default; a taken one can still be chosen", async () => {
    render(
      <CategoryDialog
        usedColors={["#1d4ed8"]}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByRole("button", { name: "Zielony" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(screen.getByRole("button", { name: "Niebieski" }));
    expect(screen.getByRole("button", { name: "Niebieski" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("a taken, unselected color fades only its fill, not the opacity (full focus outline)", () => {
    render(
      <CategoryDialog
        usedColors={["#0e7490"]}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const taken = screen.getByRole("button", { name: "Morski" });
    expect(taken.style.opacity).toBe("");
    expect(taken.className).toContain("color-mix");
    expect(taken).toHaveClass("focus-visible:outline-ring");
    const free = screen.getByRole("button", { name: "Niebieski" });
    expect(free.className).not.toContain("color-mix");
  });

  it("a failed action shows the message and keeps the dialog open", async () => {
    createCategory.mockResolvedValue({ ok: false, message: "Nazwa zajęta." });
    const onSaved = vi.fn();
    render(<CategoryDialog onSaved={onSaved} onCancel={vi.fn()} />);
    await userEvent.type(screen.getByLabelText("Nazwa"), "Dom");
    await userEvent.click(
      screen.getByRole("button", { name: "Dodaj kategorię" }),
    );
    expect(await screen.findByText("Nazwa zajęta.")).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("\"Anuluj\" and the close button call onCancel", async () => {
    const onCancel = vi.fn();
    render(<CategoryDialog onSaved={vi.fn()} onCancel={onCancel} />);
    expect(screen.getByRole("button", { name: "Anuluj" })).toHaveClass("border-transparent", "bg-transparent", "hover:bg-accent");
    expect(screen.getByRole("button", { name: "Anuluj" }).className).not.toContain("border-input");
    await userEvent.click(screen.getByRole("button", { name: "Anuluj" }));
    await userEvent.click(screen.getByRole("button", { name: "Zamknij" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("edit mode: its own title, the category's values and saving through updateCategory", async () => {
    updateCategory.mockResolvedValue({ ok: true });
    const onSaved = vi.fn();
    render(
      <CategoryDialog
        category={{ id: "k1", name: "Nauka", color: "#0070f3" }}
        onSaved={onSaved}
        onCancel={vi.fn()}
      />,
    );
    expect(screen.getByText("Edytuj kategorię")).toBeInTheDocument();
    expect(screen.getByLabelText("Nazwa")).toHaveValue("Nauka");
    await userEvent.click(screen.getByRole("button", { name: "Fioletowy" }));
    await userEvent.click(screen.getByRole("button", { name: "Zapisz" }));
    expect(updateCategory).toHaveBeenCalledWith({
      id: "k1",
      name: "Nauka",
      color: "#7c3aed",
    });
    expect(createCategory).not.toHaveBeenCalled();
    expect(onSaved).toHaveBeenCalledWith({
      id: "k1",
      name: "Nauka",
      color: "#7c3aed",
    });
  });

  it("color swatches and the block preview use the design sizes", () => {
    render(
      <CategoryDialog
        category={{ id: "k1", name: "Języki", color: "#0e7490" }}
        onSaved={vi.fn()}
        onCancel={vi.fn()}
      />,
    );
    const selected = screen.getByRole("button", { name: "Morski" });
    expect(selected).toHaveClass("size-9", "rounded-md", "border-2", "border-white");
    expect(selected).toHaveClass(
      "shadow-[0_0_0_2px_var(--swatch)]",
      "focus-visible:outline-ring",
    );
    const block = screen.getByText("Angielski").parentElement as HTMLElement;
    expect(block.style.background).toBe("rgba(14, 116, 144, 0.07)");
    expect(block.style.border).toBe("1px solid rgba(14, 116, 144, 0.3)");
    expect(block.style.borderLeft).not.toContain("3px");
    expect(block).toHaveClass("rounded-md", "px-3", "py-[7px]", "text-sm");
    expect(block.parentElement).toHaveClass("rounded-lg", "border-[1.5px]", "p-3");
    expect(screen.getByText("0")).toHaveClass("bg-muted", "rounded-sm", "h-4");
  });
});
