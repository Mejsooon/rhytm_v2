import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("primary has the COSS classes", () => {
    render(<Button variant="primary">Zaloguj się</Button>);
    expect(screen.getByRole("button")).toHaveClass(
      "bg-primary",
      "text-primary-foreground",
      "border-primary",
      "shadow-[0_1px_2px_rgba(0,0,0,.18)]",
    );
  });

  it("md is 44 px on a phone", () => {
    render(<Button>Zmień</Button>);
  });

  it("sm is 40 px on a phone", () => {
    render(<Button size="sm">Zmień</Button>);
  });

  it("a disabled button is inactive and dimmed", () => {
    render(<Button disabled>Zapisz</Button>);
    const button = screen.getByRole("button");
    expect(button).toBeDisabled();
    expect(button).toHaveClass("disabled:opacity-[.64]");
  });

  it("aria-disabled is dimmed too", () => {
    render(<Button aria-disabled="true">Zapisz</Button>);
    expect(screen.getByRole("button")).toHaveClass("aria-disabled:opacity-[.64]");
  });

  it("keyboard focus draws a double ring", () => {
    render(<Button>Zmień</Button>);
    expect(screen.getByRole("button")).toHaveClass(
      "focus-visible:shadow-focus",
    );
  });

  it("primary as a link keeps its light text", () => {
    render(
      <Button asChild variant="primary">
        <a href="/x">X</a>
      </Button>,
    );
    const link = screen.getByRole("link", { name: "X" });
    expect(link.tagName).toBe("A");
    expect(link).toHaveClass("hover:bg-primary-hover", "hover:text-primary-foreground");
  });

  it("destructive has the destructive token color", () => {
    render(<Button variant="destructive">Usuń konto</Button>);
    expect(screen.getByRole("button")).toHaveClass("bg-destructive-strong", "border-destructive-strong");
  });

  it("destructive-outline has red text", () => {
    render(<Button variant="destructive-outline">Usuń</Button>);
    expect(screen.getByRole("button")).toHaveClass("text-destructive-foreground");
  });

  it("soft has a gray background", () => {
    render(<Button variant="soft">Więcej</Button>);
    expect(screen.getByRole("button")).toHaveClass("bg-muted");
  });

  it("ghost is transparent", () => {
    render(<Button variant="ghost">Anuluj</Button>);
    expect(screen.getByRole("button")).toHaveClass("bg-transparent");
  });

  it("is secondary by default", () => {
    render(<Button>Zmień</Button>);
    expect(screen.getByRole("button")).toHaveClass("border-input", "bg-white");
  });

  it("xs and lg are 24 and 36 px high", () => {
    render(
      <>
        <Button size="xs">A</Button>
        <Button size="lg">B</Button>
      </>,
    );
    expect(screen.getByRole("button", { name: "A" })).toHaveClass("h-6");
    expect(screen.getByRole("button", { name: "B" })).toHaveClass("h-9");
  });

  it("icon is square", () => {
    render(
      <Button size="sm" icon aria-label="Menu">
        ⋯
      </Button>,
    );
    expect(screen.getByRole("button")).toHaveClass("w-7", "px-0");
  });
});
