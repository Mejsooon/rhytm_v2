import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { HeaderSidebarToggle } from "./header-tools";
import { SidebarStateProvider, useSidebarState } from "./sidebar-state";

function Stan() {
  const { collapsed } = useSidebarState();
  return <output>{collapsed ? "zwinięty" : "rozwinięty"}</output>;
}

describe("HeaderSidebarToggle", () => {
  it("rozwinięty pasek: „Schowaj pasek boczny” ze skrótem w title, klik zwija", async () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <HeaderSidebarToggle />
        <Stan />
      </SidebarStateProvider>,
    );
    const przycisk = screen.getByRole("button", { name: "Schowaj pasek boczny" });
    expect(przycisk.getAttribute("title")).toMatch(/Schowaj pasek boczny · (Ctrl|⌘)\+\\/);
    expect(przycisk).toHaveClass("size-7");
    await userEvent.click(przycisk);
    expect(screen.getByText("zwinięty")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Pokaż pasek boczny" })).toBeInTheDocument();
  });

  it("zwinięty pasek: „Pokaż pasek boczny”, klik rozwija", async () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <HeaderSidebarToggle />
        <Stan />
      </SidebarStateProvider>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Pokaż pasek boczny" }));
    expect(screen.getByText("rozwinięty")).toBeInTheDocument();
  });
});
