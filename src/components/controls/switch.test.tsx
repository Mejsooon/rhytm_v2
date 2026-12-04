import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Switch } from "./switch";

describe("Switch", () => {
  it("klik i Spacja przełączają; aria-checked odzwierciedla stan", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Switch checked={false} onChange={onChange} ariaLabel="Powiadomienia" />,
    );
    const sw = screen.getByRole("switch", { name: "Powiadomienia" });
    expect(sw).toHaveAttribute("aria-checked", "false");
    await userEvent.click(sw);
    expect(onChange).toHaveBeenLastCalledWith(true);
    sw.focus();
    await userEvent.keyboard(" ");
    expect(onChange).toHaveBeenCalledTimes(2);
    rerender(<Switch checked onChange={onChange} ariaLabel="Powiadomienia" />);
    expect(screen.getByRole("switch")).toHaveAttribute("aria-checked", "true");
  });

  it("checked: ciemny tor z limonkową gałką, wyłączony tor 3:1, rozmiar h-5 w-9", () => {
    const { rerender } = render(
      <Switch checked onChange={() => {}} ariaLabel="X" />,
    );
    const sw = screen.getByRole("switch");
    expect(sw).toHaveClass("bg-primary", "h-5", "w-9");
    rerender(<Switch checked={false} onChange={() => {}} ariaLabel="X" />);
    expect(screen.getByRole("switch")).not.toHaveClass("bg-primary");
    expect(screen.getByRole("switch")).toHaveClass("bg-field-border");
    expect(screen.getByRole("switch").firstElementChild).toHaveClass("bg-white");
    rerender(<Switch checked disabled onChange={() => {}} ariaLabel="X" />);
    expect(screen.getByRole("switch").firstElementChild).toHaveClass("bg-lime");
    expect(screen.getByRole("switch")).toHaveClass("opacity-[.64]");
  });

  it("web: włączony na zielono (brand) z białą gałką, telefon bez zmian", () => {
    render(<Switch checked onChange={() => {}} ariaLabel="X" />);
    const sw = screen.getByRole("switch");
    expect(sw).toHaveClass("bg-primary", "min-[800px]:bg-brand");
    expect(sw.firstElementChild).toHaveClass("bg-lime", "min-[800px]:bg-white");
  });

  it("disabled nie woła onChange", async () => {
    const onChange = vi.fn();
    render(
      <Switch checked={false} disabled onChange={onChange} ariaLabel="X" />,
    );
    await userEvent.click(screen.getByRole("switch"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
