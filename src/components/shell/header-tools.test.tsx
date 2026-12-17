import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { HeaderSidebarToggle } from "./header-tools";
import { SidebarStateProvider, useSidebarState } from "./sidebar-state";

function State() {
  const { collapsed } = useSidebarState();
  return <output>{collapsed ? "zwinięty" : "rozwinięty"}</output>;
}

describe("HeaderSidebarToggle", () => {
  it("renders nothing outside the shell (without the sidebar provider)", () => {
    const { container } = render(<HeaderSidebarToggle />);
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    expect(container).toBeEmptyDOMElement();
  });

  it("expanded sidebar: the title has the shortcut, a click collapses it", async () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <HeaderSidebarToggle />
        <State />
      </SidebarStateProvider>,
    );
    const button = screen.getByRole("button", { name: "Schowaj pasek boczny" });
    expect(button.getAttribute("title")).toMatch(/Schowaj pasek boczny · (Ctrl|⌘)\+\\/);
    expect(button).toHaveClass("size-7");
    expect(button).toHaveAttribute("data-sidebar", "trigger");
    expect(screen.queryByText("Toggle Sidebar")).toBeNull();
    await userEvent.click(button);
    expect(screen.getByText("zwinięty")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pokaż pasek boczny" })).toBeInTheDocument();
  });

  it("collapsed sidebar: \"Pokaż pasek boczny\", a click expands it", async () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <HeaderSidebarToggle />
        <State />
      </SidebarStateProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Pokaż pasek boczny" }));
    expect(screen.getByText("rozwinięty")).toBeInTheDocument();
  });
});
