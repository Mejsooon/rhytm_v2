import { act, render, screen } from "@testing-library/react";
import { forwardRef, startTransition, useImperativeHandle, useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

const reset = vi.fn();
let options: unknown;
let solve: () => void;
let fail: () => void;

vi.mock("@marsidev/react-turnstile", () => ({
  Turnstile: forwardRef<
    { reset: () => void },
    { options?: unknown; onSuccess: () => void; onError: () => void }
  >(
    function Turnstile(props, ref) {
      options = props.options;
      solve = props.onSuccess;
      fail = props.onError;
      useImperativeHandle(ref, () => ({ reset }));
      return <div />;
    },
  ),
}));

import { TurnstileWidget } from "./turnstile-widget";

describe("TurnstileWidget", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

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

  it("is busy until the token arrives, and again after resetKey changes", () => {
    const onBusyChange = vi.fn();
    const { rerender } = render(<TurnstileWidget resetKey={1} onBusyChange={onBusyChange} />);
    expect(onBusyChange).toHaveBeenLastCalledWith(true);
    act(() => solve());
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    rerender(<TurnstileWidget resetKey={2} onBusyChange={onBusyChange} />);
    expect(onBusyChange).toHaveBeenLastCalledWith(true);
  });

  it("stops being busy after an error or when Cloudflare does not answer", () => {
    vi.useFakeTimers();
    const onBusyChange = vi.fn();
    const { rerender } = render(<TurnstileWidget resetKey={1} onBusyChange={onBusyChange} />);
    act(() => fail());
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
    rerender(<TurnstileWidget resetKey={2} onBusyChange={onBusyChange} />);
    expect(onBusyChange).toHaveBeenLastCalledWith(true);
    act(() => vi.advanceTimersByTime(5000));
    expect(onBusyChange).toHaveBeenLastCalledWith(false);
  });

  it("never shows a new result next to the finished verification of the used token", async () => {
    let finishAttempt = () => {};
    function Form() {
      const [attempt, setAttempt] = useState(1);
      finishAttempt = () => startTransition(() => setAttempt(2));
      return (
        <>
          <p>Attempt {attempt}</p>
          <TurnstileWidget status resetKey={attempt} />
        </>
      );
    }
    const { container } = render(<Form />);
    act(() => solve());
    expect(screen.getByRole("status")).toHaveTextContent("Weryfikacja zakończona");

    // `act` would also flush passive effects and hide the gap that the browser paints
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", false);
    const firstPaint = new Promise<string | null>((resolve) => {
      new MutationObserver((_, observer) => {
        observer.disconnect();
        resolve(container.textContent);
      }).observe(container, { characterData: true, childList: true, subtree: true });
    });
    finishAttempt();

    const text = await firstPaint;
    expect(text).toContain("Attempt 2");
    expect(text).toContain("Weryfikacja w toku");
  });
});
