import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/features/notifications/inbox-actions", () => ({ markRead: vi.fn() }));

// The shell calls Supabase, so the test replaces it with a wrapper
vi.mock("@/components/shell/app-shell", () => ({
  AppShell: ({
    children,
    requireUser,
  }: {
    children: React.ReactNode;
    requireUser?: boolean;
  }) => (
    <div data-testid="shell" data-require-user={String(requireUser)}>
      {children}
    </div>
  ),
}));

import { SidebarStateProvider } from "@/components/shell/sidebar-state";
import NotFound from "./not-found";

describe("404", () => {
  it("guest (without the shell): breadcrumbs without the bell and the sidebar toggle", () => {
    render(<NotFound />);
    expect(screen.queryByRole("button", { name: /Powiadomienia/ })).toBeNull();
    expect(screen.queryByRole("button", { name: /pasek boczny/ })).toBeNull();
  });

  it("signed in (inside the shell): toggle in the breadcrumbs and the bell", () => {
    render(
      <SidebarStateProvider initialCollapsed={false}>
        <NotFound />
      </SidebarStateProvider>,
    );
    const header = screen.getByRole("navigation", { name: "Okruszki" }).closest("header")!;
    expect(within(header).getByRole("button", { name: "Schowaj pasek boczny" })).toBeInTheDocument();
    expect(within(header).getByRole("button", { name: /Powiadomienia/ })).toBeInTheDocument();
  });

  it("breadcrumbs without font-mono, like topbar/crumb in the mockup", () => {
    const { container } = render(<NotFound />);
    const nav = screen.getByRole("navigation", { name: "Okruszki" });
    expect(nav).toHaveClass("text-sm", "text-muted-foreground");
    expect(nav).not.toHaveClass("font-mono");
    expect(screen.getByText("404", { selector: "nav b" })).toHaveClass(
      "font-medium",
      "text-foreground",
    );
    expect(nav.closest("header")).toHaveClass("border-b", "px-6", "py-2.5");
    expect(container.querySelector(".font-mono")).toBeNull();
  });

  it("exactly one h1, and the current breadcrumb has aria-current", () => {
    render(<NotFound />);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByText("404", { selector: "nav b" })).toHaveAttribute(
      "aria-current",
      "page",
    );
  });

  it("404 number without font-mono, size from the mockup", () => {
    render(<NotFound />);
    const number = screen.getByText("404", { selector: "span" });
    expect(number).toHaveClass(
      "text-[96px]",
      "font-semibold",
      "tabular-nums",
      "leading-none",
    );
    expect(number).not.toHaveClass("font-mono");
    expect(screen.getByRole("heading", { level: 1 })).toHaveClass(
      "text-[26px]",
      "font-semibold",
    );
  });

  it("\"Wróć do Dziś\" button (primary) in the mockup size", () => {
    render(<NotFound />);
    const back = screen.getByRole("link", { name: "Wróć do Dziś" });
    expect(back).toHaveAttribute("href", "/dzis");
    expect(back).toHaveClass("bg-primary", "h-8");
  });

  it("the trash link stays (/ustawienia/kosz)", () => {
    render(<NotFound />);
    expect(screen.getByRole("link", { name: "kosza" })).toHaveAttribute(
      "href",
      "/ustawienia/kosz",
    );
  });

  it("\"Otwórz kosz\" button and \"Czego szukasz?\" card", () => {
    render(<NotFound />);
    expect(screen.getByRole("link", { name: "Otwórz kosz" })).toHaveAttribute("href", "/ustawienia/kosz");
    expect(screen.getByRole("heading", { name: "Czego szukasz?" })).toBeInTheDocument();
  });

  it("guest: content without the shell (requireUser=false)", () => {
    render(<NotFound />);
    expect(screen.getByTestId("shell")).toHaveAttribute(
      "data-require-user",
      "false",
    );
    expect(screen.getByText("Tej strony nie ma")).toBeInTheDocument();
  });
});
