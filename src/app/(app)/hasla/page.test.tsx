import type { ReactElement } from "react";
import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

const { loadPasswords } = vi.hoisted(() => ({ loadPasswords: vi.fn() }));
vi.mock("next/server", () => ({ connection: vi.fn(async () => {}) }));
vi.mock("@/components/shell/module-header", () => ({ ModuleHeader: () => null, EmptyModule: "p" }));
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

it("/hasla: bez danych (błąd albo brak stałej kolumny) komunikat zamiast ekranu", async () => {
  loadPasswords.mockResolvedValue(null);
  render(await wyrenderujWewnetrzny());
  expect(screen.getByText("Nie udało się wczytać haseł. Odśwież stronę.")).toBeInTheDocument();
});
