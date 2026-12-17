import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { SidebarStateProvider, useSidebarState } from "./sidebar-state";

function Probe() {
  const { collapsed, toggle } = useSidebarState();
  return (
    <>
      <span data-testid="state">{collapsed ? "collapsed" : "expanded"}</span>
      <button type="button" onClick={toggle}>
        przełącz
      </button>
      <input aria-label="pole" defaultValue="abc" />
    </>
  );
}

afterEach(() => {
  document.cookie = "rhytm_sidebar=; path=/; max-age=0";
});

describe("SidebarStateProvider", () => {
  it("starts with the state from the server", () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <Probe />
      </SidebarStateProvider>,
    );
    expect(screen.getByTestId("state")).toHaveTextContent("collapsed");
  });

  it("toggle switches the state and saves the rhytm_sidebar cookie", async () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <Probe />
      </SidebarStateProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "przełącz" }));
    expect(screen.getByTestId("state")).toHaveTextContent("collapsed");
    expect(document.cookie).toContain("rhytm_sidebar=collapsed");

    await userEvent.click(screen.getByRole("button", { name: "przełącz" }));
    expect(screen.getByTestId("state")).toHaveTextContent("expanded");
    expect(document.cookie).toContain("rhytm_sidebar=open");
  });

  it("Ctrl+\\ in a text field switches the state and keeps the field value", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <Probe />
      </SidebarStateProvider>,
    );
    const field = screen.getByLabelText("pole");
    field.focus();
    const notPrevented = fireEvent.keyDown(field, { key: "\\", ctrlKey: true });
    // fireEvent returns false when someone called preventDefault
    expect(notPrevented).toBe(false);
    expect(screen.getByTestId("state")).toHaveTextContent("collapsed");
    expect(field).toHaveValue("abc");
  });

  it("⌘+\\ (metaKey) switches too, \\ alone does not", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <Probe />
      </SidebarStateProvider>,
    );
    fireEvent.keyDown(window, { key: "\\" });
    expect(screen.getByTestId("state")).toHaveTextContent("expanded");
    fireEvent.keyDown(window, { key: "\\", metaKey: true });
    expect(screen.getByTestId("state")).toHaveTextContent("collapsed");
  });

  it("one source of truth: Ctrl+B (the shadcn shortcut) does nothing, no sidebar_state cookie", async () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <Probe />
      </SidebarStateProvider>,
    );
    expect(fireEvent.keyDown(window, { key: "b", ctrlKey: true })).toBe(true);
    expect(screen.getByTestId("state")).toHaveTextContent("expanded");
    await userEvent.click(screen.getByRole("button", { name: "przełącz" }));
    expect(document.cookie).not.toContain("sidebar_state");
  });

  it("a repeated event (held shortcut) does not switch again", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <Probe />
      </SidebarStateProvider>,
    );
    fireEvent.keyDown(window, { key: "\\", ctrlKey: true });
    fireEvent.keyDown(window, { key: "\\", ctrlKey: true, repeat: true });
    expect(screen.getByTestId("state")).toHaveTextContent("collapsed");
  });
});
