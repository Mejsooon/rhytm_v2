import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

// The bell in the header uses the router and server actions
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));

import { ModuleHeader } from "./module-header";
import { SidebarStateProvider } from "./sidebar-state";

describe("ModuleHeader", () => {
  it("h1 with the module title in the breadcrumbs", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ModuleHeader title="Kalendarz" />
      </SidebarStateProvider>,
    );
    const web = screen.getByRole("heading", { level: 1, name: "Kalendarz" });
    expect(web).toHaveClass("text-sm", "font-medium", "text-foreground");
    const header = web!.closest("header")!;
    expect(header).toHaveClass("min-h-14", "border-b", "border-border", "px-8", "py-2", "bg-white");
    expect(header).toHaveTextContent("Humaday/Kalendarz");
    expect(header).not.toHaveTextContent("Moduły");

    const breadcrumbs = within(header).getByRole("navigation", { name: "Okruszki" });
    expect(breadcrumbs).toHaveClass("gap-2", "text-sm", "text-muted-foreground");
    expect(breadcrumbs.firstElementChild).toBe(within(breadcrumbs).getByRole("button", { name: "Schowaj pasek boczny" }));
    expect(within(breadcrumbs).getByRole("link", { name: "Humaday" })).toHaveAttribute("href", "/dzis");
  });

  it("webParent is between the app name and the title", () => {
    render(<ModuleHeader title="Books" webParent="Moduły" />);
    const web = screen.getByRole("heading", { level: 1, name: "Books" });
    expect(web).toHaveClass("text-sm", "font-medium", "text-foreground");
    expect(web!.closest("header")).toHaveTextContent("Humaday/Moduły/Books");
  });

  it("webMeta is right after the title, webAction on the right", () => {
    render(
      <ModuleHeader
        title="Dziś"
        webMeta={<span>wtorek · 17.11.2026</span>}
        webAction={<button type="button">Nowy blok</button>}
      />,
    );
    const meta = screen.getByText("wtorek · 17.11.2026");
    const h1 = screen.getByRole("heading", { level: 1, name: "Dziś" });
    expect(meta.parentElement).toBe(h1.closest("nav")!.parentElement);
    expect(meta.parentElement).not.toContainElement(
      screen.getByRole("button", { name: "Nowy blok" }),
    );
  });

  it("with a collapsed sidebar the same button is named \"Pokaż pasek boczny\" and expands it", async () => {
    render(
      <SidebarStateProvider initialCollapsed>
        <ModuleHeader title="Dziś" />
      </SidebarStateProvider>,
    );
    expect(screen.queryByRole("button", { name: "Schowaj pasek boczny" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Pokaż pasek boczny" }));
    expect(screen.getByRole("button", { name: "Schowaj pasek boczny" })).toBeInTheDocument();
  });

  it("the bell is before webAction and webBefore before the bell; the toggle is first on the left", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <ModuleHeader
          title="Dziś"
          webBefore={<span>zegar</span>}
          webAction={<button type="button">Dodaj blok</button>}
        />
      </SidebarStateProvider>,
    );
    const header = screen.getByRole("heading", { level: 1, name: "Dziś" }).closest("header")!;
    const toggle = within(header).getByRole("button", { name: "Schowaj pasek boczny" });
    const home = within(header).getByRole("link", { name: "Humaday" });
    const clock = within(header).getByText("zegar");
    const bell = within(header).getByRole("button", { name: /Powiadomienia/ });
    const action = within(header).getByRole("button", { name: "Dodaj blok" });
    const before = (a: Node, b: Node) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    expect(before(toggle, home)).toBe(true);
    expect(before(home, clock)).toBe(true);
    expect(before(clock, bell)).toBe(true);
    expect(before(bell, action)).toBe(true);
  });

  it("outside the shell (without the sidebar provider) the header has neither the bell nor the toggle", () => {
    render(<ModuleHeader title="Dziś" webAction={<button type="button">Dodaj blok</button>} />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Dodaj blok" })).toBeInTheDocument();
  });
});
