import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Checkbox } from "./checkbox";

describe("Checkbox", () => {
  it("niezaznaczony ma obrys 3:1, zaznaczony ciemne wypełnienie", () => {
    const { rerender } = render(<Checkbox checked={false} onChange={() => {}} ariaLabel="X" />);
    expect(screen.getByRole("checkbox")).toHaveClass("border-field-border");
    rerender(<Checkbox checked onChange={() => {}} ariaLabel="X" />);
    expect(screen.getByRole("checkbox")).toHaveClass("border-primary", "bg-primary");
  });

  it("klik woła onChange(!checked); aria-checked odzwierciedla stan", async () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <Checkbox
        checked={false}
        onChange={onChange}
        label="Akceptuję regulamin"
      />,
    );
    const cb = screen.getByRole("checkbox", { name: "Akceptuję regulamin" });
    expect(cb).toHaveAttribute("aria-checked", "false");
    await userEvent.click(cb);
    expect(onChange).toHaveBeenLastCalledWith(true);
    rerender(
      <Checkbox checked onChange={onChange} label="Akceptuję regulamin" />,
    );
    expect(screen.getByRole("checkbox")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await userEvent.click(screen.getByRole("checkbox"));
    expect(onChange).toHaveBeenLastCalledWith(false);
  });

  it("działa z samym ariaLabel", () => {
    render(
      <Checkbox checked={false} onChange={() => {}} ariaLabel="Zaznacz" />,
    );
    expect(
      screen.getByRole("checkbox", { name: "Zaznacz" }),
    ).toBeInTheDocument();
  });

  it("disabled: kwadrat i etykieta nie wołają onChange", async () => {
    const onChange = vi.fn();
    render(
      <Checkbox checked={false} onChange={onChange} label="Zgoda" disabled />,
    );
    expect(screen.getByRole("checkbox", { name: "Zgoda" })).toBeDisabled();
    await userEvent.click(screen.getByRole("checkbox"));
    await userEvent.click(screen.getByText("Zgoda"));
    expect(onChange).not.toHaveBeenCalled();
  });
});
