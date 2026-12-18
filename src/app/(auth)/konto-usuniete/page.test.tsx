import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, maybeSingle } = vi.hoisted(() => ({
  getUser: vi.fn(),
  maybeSingle: vi.fn(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle }) }) }),
  }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
  unstable_rethrow: () => {},
}));
vi.mock("@/features/settings/account-actions", () => ({
  restoreAccount: async () => ({ ok: true }),
}));

import AccountDeletedPage from "./page";

// The component under Suspense (async Screen) called directly
async function renderScreen() {
  const Screen = AccountDeletedPage().props.children.type as () => Promise<
    React.ReactElement
  >;
  return Screen();
}

describe("/konto-usuniete", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getUser.mockResolvedValue({
      data: { user: { id: "u1", email: "ala@example.com" } },
    });
  });

  it("deletion date (the first purge after 30 days) and buttons", async () => {
    maybeSingle.mockResolvedValue({
      data: {
        deletion_requested_at: "2026-11-24T10:00:00Z",
        timezone: "Europe/Warsaw",
      },
      error: null,
    });
    render(await renderScreen());
    expect(
      screen.getByRole("heading", { name: "Konto zaplanowane do usunięcia" }),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/zostanie usunięte na stałe/).textContent,
    ).toBe(
      "Konto ala@example.com zostanie usunięte na stałe 25.12.2026. Do tego czasu nic nie znika i możesz je przywrócić jednym kliknięciem.",
    );
    expect(
      screen.getByRole("button", { name: "Przywróć konto" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Eksportuj dane/ }),
    ).toHaveAttribute("href", "/api/eksport");
    // Restoring stays on the screen, and only from here leads to the app
    fireEvent.click(screen.getByRole("button", { name: "Przywróć konto" }));
    expect(await screen.findByRole("link", { name: "Przejdź do aplikacji" })).toHaveAttribute("href", "/dzis");
  });

  it("without a deletion request → /dzis", async () => {
    maybeSingle.mockResolvedValue({
      data: { deletion_requested_at: null, timezone: "Europe/Warsaw" },
      error: null,
    });
    await expect(renderScreen()).rejects.toThrow("REDIRECT:/dzis");
  });

  it("without a session → /logowanie", async () => {
    getUser.mockResolvedValue({ data: { user: null } });
    await expect(renderScreen()).rejects.toThrow("REDIRECT:/logowanie");
  });
});
