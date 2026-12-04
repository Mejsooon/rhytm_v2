import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { getUser, cookieGet, pasuje } = vi.hoisted(() => ({
  getUser: vi.fn(),
  cookieGet: vi.fn(),
  pasuje: vi.fn(),
}));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: cookieGet }),
}));
vi.mock("next/server", () => ({ connection: async () => {} }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth: { getUser } }),
}));
vi.mock("@/lib/auth/recovery", () => ({
  RECOVERY_COOKIE: "rhytm_recovery",
  znacznikResetuPasuje: pasuje,
}));
vi.mock("@/features/auth/new-password-form", () => ({
  NewPasswordForm: () => <form aria-label="nowe hasło" />,
}));
vi.mock("@/features/auth/link-expired", () => ({
  LinkExpired: () => <p>Link wygasł</p>,
}));

import NoweHasloPage from "./page";

async function ekran() {
  const Ekran = NoweHasloPage().props.children.type as () => Promise<
    React.ReactElement
  >;
  return Ekran();
}

describe("/nowe-haslo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    cookieGet.mockReturnValue({ value: "znacznik" });
    getUser.mockResolvedValue({ data: { user: { id: "u1" } } });
  });

  it("krok 3 z poprawnym znacznikiem: panel „Wybierz nowe hasło.” z listą urządzeń", async () => {
    pasuje.mockReturnValue(true);
    render(await ekran());
    expect(
      screen.getByRole("heading", { level: 2, name: "Wybierz nowe hasło." }),
    ).toBeInTheDocument();
    expect(screen.getByText("Sejf z hasłami bez zmian")).toBeInTheDocument();
    expect(screen.getByRole("form", { name: "nowe hasło" })).toBeInTheDocument();
  });

  it("bez znacznika: „Link wygasł” bez panelu", async () => {
    cookieGet.mockReturnValue(undefined);
    pasuje.mockReturnValue(false);
    render(await ekran());
    expect(screen.getByText("Link wygasł")).toBeInTheDocument();
    expect(screen.queryByRole("complementary")).toBeNull();
  });
});
