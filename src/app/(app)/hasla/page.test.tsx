import type { ReactElement } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { loadPasswords, router } = vi.hoisted(() => ({ loadPasswords: vi.fn(), router: { refresh: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: () => null }));
vi.mock("@/features/passwords/load-passwords", () => ({ loadPasswords }));
vi.mock("@/features/passwords/passwords-view", () => ({ PasswordsView: () => null }));

import { PasswordsView } from "@/features/passwords/passwords-view";
import HaslaPage from "./page";

// Strona opakowuje dane w Suspense; wywołujemy wewnętrzny komponent serwerowy wprost
async function wyrenderujWewnetrzny() {
  const suspense = HaslaPage() as ReactElement<{ children: ReactElement }>;
  const wewnetrzny = suspense.props.children as ReactElement & { type: () => Promise<ReactElement> };
  return wewnetrzny.type();
}

it("/hasla: ekran dostaje dane sejfu", async () => {
  const dane = { entries: [] };
  loadPasswords.mockResolvedValue(dane);
  const el = await wyrenderujWewnetrzny();
  expect(el.type).toBe(PasswordsView);
  expect(el.props).toEqual({ data: dane });
});

it("/hasla: bez danych (błąd albo brak stałej kolumny) komunikat i ponowienie bez przeładowania strony", async () => {
  loadPasswords.mockResolvedValue(null);
  render(await wyrenderujWewnetrzny());
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać haseł.");
  expect(screen.queryByText(/odśwież/i)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
  expect(router.refresh).toHaveBeenCalledOnce();
});
