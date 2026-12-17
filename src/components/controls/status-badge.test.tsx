import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatusBadge } from "./status-badge";

describe("StatusBadge", () => {
  it("tone green: green background and text", () => {
    render(<StatusBadge tone="green">OK</StatusBadge>);
    expect(screen.getByText("OK")).toHaveClass(
      "bg-success-soft",
      "text-success",
    );
  });

  it("tone outline: white with a border", () => {
    render(<StatusBadge tone="outline">Out</StatusBadge>);
    expect(screen.getByText("Out")).toHaveClass("border-input", "bg-white");
  });

  it("tone dark: dark background", () => {
    render(<StatusBadge tone="dark">Dark</StatusBadge>);
    expect(screen.getByText("Dark")).toHaveClass(
      "bg-primary",
      "text-primary-foreground",
    );
  });

  it("colored tones have a dot, neutral ones do not", () => {
    const tones = ["green", "blue", "orange", "red", "gray", "outline", "dark"] as const;
    render(
      <>
        {tones.map((t) => (
          <StatusBadge key={t} tone={t}>
            {t}
          </StatusBadge>
        ))}
      </>,
    );
    for (const t of tones.slice(0, 4)) expect(screen.getByText(t)).toHaveClass("before:size-1.5");
    for (const t of tones.slice(4)) expect(screen.getByText(t)).not.toHaveClass("before:size-1.5");
    expect(screen.getByText("gray")).toHaveClass("bg-subtle", "px-[7px]");
  });

  it("size lg is 22 px, the default 20 px", () => {
    render(
      <>
        <StatusBadge tone="gray" size="lg">
          Duża
        </StatusBadge>
        <StatusBadge tone="gray">Mała</StatusBadge>
      </>,
    );
    expect(screen.getByText("Duża")).toHaveClass("h-[22px]");
    expect(screen.getByText("Mała")).toHaveClass("h-5");
  });
});
