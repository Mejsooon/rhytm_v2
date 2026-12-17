import { render, screen } from "@testing-library/react";
import * as React from "react";
import { describe, expect, it, vi } from "vitest";

const captured = vi.hoisted(() => ({ props: null as Record<string, unknown> | null }));
vi.mock("radix-ui", async (importOriginal) => {
  const original = await importOriginal<typeof import("radix-ui")>();
  const Content = (props: Record<string, unknown>) => {
    captured.props = props;
    return <original.Popover.Content {...(props as object)} />;
  };
  return { ...original, Popover: { ...original.Popover, Content } };
});

import { ActionPopover } from "./action-popover";

describe("ActionPopover", () => {
  it("passes avoidCollisions and collisionPadding 8 to Radix", () => {
    render(
      <ActionPopover open onOpenChange={() => {}} trigger={<button>Otwórz</button>}>
        <div>Treść</div>
      </ActionPopover>,
    );
    expect(screen.getByText("Treść")).toBeInTheDocument();
    expect(captured.props?.avoidCollisions).toBe(true);
    expect(captured.props?.collisionPadding).toBe(8);
  });

  it("passes onEscapeKeyDown to Radix", () => {
    const f = vi.fn();
    render(
      <ActionPopover open onOpenChange={() => {}} onEscapeKeyDown={f} trigger={<button>Otwórz</button>}>
        <div>Treść</div>
      </ActionPopover>,
    );
    expect(captured.props?.onEscapeKeyDown).toBe(f);
  });
});
