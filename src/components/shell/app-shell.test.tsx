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
      select: (kolumny: string) => {
        select(kolumny);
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
vi.mock("./quick-add-host", () => ({ QuickAddHost: () => null }));
vi.mock("./new-page-host", () => ({ NewPageHost: () => null }));
vi.mock("@/features/plan/limit-dialog", () => ({ LimitDialog: () => null }));

import { AppShell } from "./app-shell";

// Powłoka pod Suspense (async) wywołana bezpośrednio
async function powloka() {
  const korzen = AppShell({ children: "treść" });
  const zawieszona = korzen.props.children.props.children;
  return zawieszona.type(zawieszona.props);
}

describe("AppShell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    loadSidebar.mockResolvedValue({ counts: { kalendarz: 2 }, pinned: [] });
    getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "ala@example.com" } },
    });
  });

  it("konto oznaczone do usunięcia → /konto-usuniete (przekierowanie z akcji omija proxy)", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        display_name: "Ala",
        avatar_path: null,
        deletion_requested_at: "2026-11-24T10:00:00Z",
      },
      error: null,
    });
    await expect(powloka()).rejects.toThrow("REDIRECT:/konto-usuniete");
  });

  it("treść ma jasnoszare tło na webie (#fafafa)", async () => {
    maybeSingle.mockResolvedValue({
      data: { display_name: "Ala", avatar_path: null, deletion_requested_at: null },
      error: null,
    });
    const { container } = render(await powloka());
    expect(container.querySelector("main#tresc")).toHaveClass("bg-[#fafafa]");
  });

  it("konto aktywne → powłoka się renderuje", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        display_name: "Ala",
        avatar_path: null,
        deletion_requested_at: null,
      },
      error: null,
    });
    await expect(powloka()).resolves.toBeTruthy();
    expect(select).toHaveBeenCalledTimes(2); // profil i osobno plan
  });

  it("stara baza (42703) → drugie zapytanie bez kolumny, bez przekierowania", async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: null, error: { code: "42703" } })
      .mockResolvedValueOnce({
        data: { display_name: "Ala", avatar_path: null },
        error: null,
      });
    await expect(powloka()).resolves.toBeTruthy();
    expect(select).toHaveBeenNthCalledWith(2, "display_name, avatar_path");
  });

  it("„Przejdź do treści” prowadzi do <main>, widoczny tylko po fokusie", async () => {
    maybeSingle.mockResolvedValue({
      data: { display_name: "Ala", avatar_path: null, deletion_requested_at: null },
      error: null,
    });
    render(await powloka());
    const link = screen.getByRole("link", { name: "Przejdź do treści" });
    expect(link).toHaveAttribute("href", "#tresc");
    expect(link).toHaveClass("sr-only", "focus:not-sr-only");
    expect(screen.getByRole("main")).toHaveAttribute("id", "tresc");
    expect(screen.getByRole("main")).toHaveAttribute("tabindex", "-1");
  });

  it("pasek dostaje liczniki i plan, bez limitu", async () => {
    maybeSingle
      .mockResolvedValueOnce({ data: { display_name: "Ala", avatar_path: null, deletion_requested_at: null }, error: null })
      .mockResolvedValueOnce({ data: { plan: "free" }, error: null });
    render(await powloka());
    const props = AppSidebar.mock.calls[0][0] as Record<string, unknown>;
    expect(props.counts).toEqual({ kalendarz: 2 });
    expect(props.plan).toBe("free");
    expect(props).not.toHaveProperty("limit");
  });
});
