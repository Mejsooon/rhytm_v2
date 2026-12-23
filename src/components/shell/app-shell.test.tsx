import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, maybeSingle, select, AppSidebar, loadSidebar } = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
  select: vi.fn(),
  AppSidebar: vi.fn((props: unknown) => (void props, null)),
  loadSidebar: vi.fn(),
}));

vi.mock("@/features/modules/load-modules", () => ({ loadModules: async () => ["pieniadze", "nauka", "projekty", "podroze", "odzywianie"] }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({
      select: (columns: string) => {
        select(columns);
        return { eq: () => ({ maybeSingle }) };
      },
    }),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/dzis", redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));
vi.mock("@/features/pages/load-pages", () => ({ loadPages: async () => [] }));
vi.mock("@/features/profile/avatar-url", () => ({
  getAvatarUrl: async () => null,
}));
vi.mock("@/features/vault/vault-provider", () => ({
  VaultProvider: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock("./app-sidebar", () => ({ AppSidebar }));
vi.mock("./load-sidebar", () => ({ loadSidebar }));
vi.mock("./sidebar-state", () => ({
  SidebarStateProvider: ({ children }: { children: React.ReactNode }) =>
    children,
}));
vi.mock("@/features/search/command-menu", () => ({ CommandMenu: () => null }));
vi.mock("./desktop-commands", () => ({ DesktopCommands: () => null }));
vi.mock("@/features/notifications/desktop-notifications", () => ({ DesktopNotifications: () => null }));
vi.mock("./quick-add-host", () => ({ QuickAddHost: () => null }));
vi.mock("./new-page-host", () => ({ NewPageHost: () => null }));
vi.mock("@/features/plan/limit-dialog", () => ({ LimitDialog: () => null }));

import { AppShell } from "./app-shell";

// The async shell under Suspense, called directly
async function shell() {
  const root = AppShell({ children: "treść" });
  const suspended = root.props.children.props.children;
  return suspended.type(suspended.props);
}

describe("AppShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadSidebar.mockResolvedValue({ counts: { kalendarz: 2 }, pinned: [] });
    getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "ala@example.com" } },
    });
  });

  it("an account marked for deletion goes to /konto-usuniete (a redirect from an action skips the proxy)", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        display_name: "Ala",
        avatar_path: null,
        deletion_requested_at: "2026-11-24T10:00:00Z",
      },
      error: null,
    });
    await expect(shell()).rejects.toThrow("REDIRECT:/konto-usuniete");
  });

  it("the content has a light gray background on the web (#fafafa)", async () => {
    maybeSingle.mockResolvedValue({
      data: { display_name: "Ala", avatar_path: null, deletion_requested_at: null },
      error: null,
    });
    const { container } = render(await shell());
    expect(container.querySelector("main#tresc")).toHaveClass("bg-[#fafafa]");
  });

  it("an active account renders the shell", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        display_name: "Ala",
        avatar_path: null,
        deletion_requested_at: null,
      },
      error: null,
    });
    await expect(shell()).resolves.toBeTruthy();
    expect(select).toHaveBeenCalledTimes(2); // the profile and, separately, the plan
  });

  it("old database (42703): a second query without the column, no redirect", async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: null, error: { code: "42703" } })
      .mockResolvedValueOnce({
        data: { display_name: "Ala", avatar_path: null },
        error: null,
      });
    await expect(shell()).resolves.toBeTruthy();
    expect(select).toHaveBeenNthCalledWith(2, "display_name, avatar_path");
  });

  it("\"Przejdź do treści\" leads to <main> and is visible only with focus", async () => {
    maybeSingle.mockResolvedValue({
      data: { display_name: "Ala", avatar_path: null, deletion_requested_at: null },
      error: null,
    });
    render(await shell());
    const link = screen.getByRole("link", { name: "Przejdź do treści" });
    expect(link).toHaveAttribute("href", "#tresc");
    expect(link).toHaveClass("sr-only", "focus:not-sr-only");
    expect(screen.getByRole("main")).toHaveAttribute("id", "tresc");
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
  });

  it("the sidebar gets the counts and the plan, without a limit", async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: { display_name: "Ala", avatar_path: null, deletion_requested_at: null }, error: null })
      .mockResolvedValueOnce({ data: { plan: "free" }, error: null });
    render(await shell());
    const props = AppSidebar.mock.calls[0][0] as Record<string, unknown>;
    expect(props.counts).toEqual({ kalendarz: 2 });
    expect(props.plan).toBe("free");
    expect(props).not.toHaveProperty("limit");
  });
});
