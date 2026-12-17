import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Dropdown } from "./dropdown";
import { FormDialog } from "./form-dialog";

describe("FormDialog", () => {
  it("the title is the accessible name; Escape calls onOpenChange(false)", async () => {
    const onOpenChange = vi.fn();
    render(
      <FormDialog
        open
        onOpenChange={onOpenChange}
        title="Nowy blok"
        footer={<button>Zapisz</button>}
      >
        <p>Treść</p>
      </FormDialog>,
    );
    expect(
      screen.getByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Treść")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Zapisz" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("the footer has the COSS background and border", () => {
    render(
      <FormDialog
        open
        onOpenChange={() => {}}
        title="X"
        footer={<button>Zapisz</button>}
      >
        <p>Treść</p>
      </FormDialog>,
    );
    const footer = screen.getByRole("button", { name: "Zapisz" })
      .parentElement as HTMLElement;
    expect(footer).toHaveClass("border-t", "bg-panel");
  });

  it("close button from the mockups: 28 px, no border, X icon", () => {
    render(
      <FormDialog open onOpenChange={() => {}} title="X">
        <p>Treść</p>
      </FormDialog>,
    );
    const closeButton = screen.getByRole("button", { name: "Zamknij" });
    expect(closeButton).toHaveClass(
      "h-7",
      "w-7",
      "border-transparent",
      "bg-transparent",
      "hover:bg-accent",
    );
    expect(closeButton.className).not.toContain("border-input");
    expect(closeButton.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(closeButton).not.toHaveTextContent("✕");
  });

  it("the dialog has a 14 px radius", () => {
    render(
      <FormDialog open onOpenChange={() => {}} title="X">
        <p>Treść</p>
      </FormDialog>,
    );
    expect(screen.getByRole("dialog", { name: "X" })).toHaveClass("rounded-[14px]");
  });

  it("renders nothing when closed", () => {
    render(
      <FormDialog open={false} onOpenChange={() => {}} title="X">
        <p>Treść</p>
      </FormDialog>,
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("FormDialog: \"actions\" header (row sheet)", () => {
  it("\"Anuluj\" and the main button in the header are hidden; the close button and the footer are visible", async () => {
    const onCancel = vi.fn();
    render(
      <FormDialog
        open
        onOpenChange={() => {}}
        title="Nowy blok"
        phoneHeader="actions"
        phoneCancel={{ label: "Anuluj", onClick: onCancel }}
        phoneSubmit={<button>Zapisz</button>}
        footer={<button>Utwórz</button>}
      >
        <p>Treść</p>
      </FormDialog>,
    );
    expect(screen.getByRole("button", { name: "Anuluj", hidden: true })).toHaveClass("hidden");
    expect(screen.getByRole("button", { name: "Zapisz", hidden: true }).parentElement).toHaveClass("hidden");
    expect(screen.getByRole("button", { name: "Zamknij" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Utwórz" })).toBeInTheDocument();
  });

  it("dialog and footer classes", () => {
    render(
      <FormDialog open onOpenChange={() => {}} title="X" footer={<button>Zapisz</button>}>
        <p>Treść</p>
      </FormDialog>,
    );
    expect(screen.getByRole("dialog", { name: "X" })).toHaveClass(
      "top-1/2",
      "left-1/2",
      "max-h-[calc(100%-64px)]",
      "w-[min(460px,calc(100%-32px))]",
      "-translate-x-1/2",
      "-translate-y-1/2",
      "border",
      "border-border",
      "shadow-pop",
    );
    expect(screen.getByRole("button", { name: "Zapisz" }).parentElement).toHaveClass("rounded-b-[13px]");
  });
});

describe("FormDialog with a Dropdown inside", () => {
  function TestDialog({
    onChange,
    onOpenChange,
  }: {
    onChange: (v: string) => void;
    onOpenChange: (o: boolean) => void;
  }) {
    return (
      <FormDialog open onOpenChange={onOpenChange} title="Nowy blok">
        <Dropdown
          ariaLabel="Strefa"
          value="cet"
          onChange={onChange}
          options={[
            { value: "cet", label: "Europa/Warszawa" },
            { value: "utc", label: "UTC" },
            { value: "est", label: "Nowy Jork" },
          ]}
        />
      </FormDialog>
    );
  }

  it("clicking an option calls onChange and keeps the dialog open", async () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    render(<TestDialog onChange={onChange} onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Strefa" }));
    await userEvent.click(screen.getByRole("option", { name: "UTC" }));
    expect(onChange).toHaveBeenCalledWith("utc");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
    expect(
      screen.getByRole("dialog", { name: "Nowy blok" }),
    ).toBeInTheDocument();
  });

  it("ArrowDown + Enter works in the dialog, which stays open", async () => {
    const onChange = vi.fn();
    const onOpenChange = vi.fn();
    render(<TestDialog onChange={onChange} onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Strefa" }));
    await userEvent.keyboard("{ArrowDown}{Enter}");
    expect(onChange).toHaveBeenCalledWith("utc");
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("Escape closes only the list, not the dialog", async () => {
    const onOpenChange = vi.fn();
    render(<TestDialog onChange={() => {}} onOpenChange={onOpenChange} />);
    await userEvent.click(screen.getByRole("button", { name: "Strefa" }));
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalledWith(false);
  });

  it("aria-describedby links the description to the dialog", () => {
    render(
      <FormDialog
        open
        onOpenChange={() => {}}
        title="Nowy blok"
        description="Podpowiedź do okna"
      >
        <p>Treść</p>
      </FormDialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Nowy blok" });
    const description = screen.getByText("Podpowiedź do okna");
    expect(dialog).toHaveAttribute("aria-describedby", description.id);
    expect(description.id).not.toBe("");
  });

  it("no aria-describedby and no Radix warning without a description", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {});
    render(
      <FormDialog open onOpenChange={() => {}} title="Nowy blok">
        <p>Treść</p>
      </FormDialog>,
    );
    expect(
      screen.getByRole("dialog", { name: "Nowy blok" }),
    ).not.toHaveAttribute("aria-describedby");
    expect(error).not.toHaveBeenCalled();
    expect(warning).not.toHaveBeenCalled();
    error.mockRestore();
    warning.mockRestore();
  });
});
