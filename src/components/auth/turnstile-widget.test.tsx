import { render } from "@testing-library/react";
import { forwardRef, useImperativeHandle } from "react";
import { describe, expect, it, vi } from "vitest";

const reset = vi.fn();
let options: unknown;

vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: forwardRef<
    { reset: () => void },
    { options?: unknown }
  >(
    function Turnstile(props, ref) {
      options = props.options;
      useImperativeHandle(ref, () => ({ reset }));
      return <div />;
    },
  ),
}));

import { TurnstileWidget } from "./turnstile-widget";

describe("TurnstileWidget", () => {
  it("uses the interaction-only / flexible / light mode", () => {
    render(<TurnstileWidget />);
    expect(options).toMatchObject({
      appearance: "interaction-only",
      size: "flexible",
      theme: "light",
    });
  });

  it("resets the widget when resetKey changes, but not on the first render", () => {
    reset.mockClear();
    const { rerender } = render(<TurnstileWidget resetKey={1} />);
    expect(reset).not.toHaveBeenCalled();
    rerender(<TurnstileWidget resetKey={1} />);
    expect(reset).not.toHaveBeenCalled();
    rerender(<TurnstileWidget resetKey={2} />);
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
