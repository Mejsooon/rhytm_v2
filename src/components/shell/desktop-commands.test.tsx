import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const { push } = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

import type { DesktopCommand } from "@/lib/desktop";
import { DesktopCommands } from "./desktop-commands";

let send: ((command: DesktopCommand) => void) | null = null;
const stop = vi.fn();

beforeEach(() => {
  vi.clearAllMocks();
  // Missing in jsdom
  Element.prototype.checkVisibility = function () {
    return this.closest("[hidden]") === null;
  };
  vi.stubGlobal("rhytmDesktop", { onCommand: (listener: typeof send) => ((send = listener), stop) });
});
afterEach(() => vi.unstubAllGlobals());

it("opens the block and the run from the icon and from the keyboard", () => {
  const { unmount } = render(<DesktopCommands />);
  act(() => send!("add-block"));
  act(() => send!("log-run"));
  fireEvent.keyDown(document.body, { key: "B", ctrlKey: true, shiftKey: true });
  fireEvent.keyDown(document.body, { key: "R", metaKey: true, shiftKey: true });
  expect(push.mock.calls.flat()).toEqual(["/dzis?szybko=blok", "/sport?nowy=bieg", "/dzis?szybko=blok", "/sport?nowy=bieg"]);
  unmount();
  expect(stop).toHaveBeenCalled();
});

it("ignores a held key, other keys and the vault command", () => {
  render(<DesktopCommands />);
  fireEvent.keyDown(document.body, { key: "B", ctrlKey: true, shiftKey: true, repeat: true });
  fireEvent.keyDown(document.body, { key: "b", ctrlKey: true });
  act(() => send!("lock-vault"));
  expect(push).not.toHaveBeenCalled();
});

it("does not leave an open form", () => {
  render(
    <>
      <DesktopCommands />
      <div role="dialog">form</div>
    </>,
  );
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  act(() => send!("add-block"));
  expect(push).not.toHaveBeenCalled();
});

it("works on the locked vault and with a dialog on a screen that was left", () => {
  render(
    <>
      <DesktopCommands />
      <form role="dialog">locked vault</form>
      <div hidden>
        <div role="dialog">left screen</div>
      </div>
    </>,
  );
  act(() => send!("add-block"));
  expect(push).toHaveBeenCalledOnce();
});

it("leaves the keys to the browser outside the desktop app", () => {
  vi.stubGlobal("rhytmDesktop", undefined);
  render(<DesktopCommands />);
  expect(fireEvent.keyDown(document.body, { key: "R", ctrlKey: true, shiftKey: true })).toBe(true);
  expect(push).not.toHaveBeenCalled();
});
