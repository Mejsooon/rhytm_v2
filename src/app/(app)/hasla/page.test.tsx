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
import PasswordsPage from "./page";

// The page wraps its data in Suspense; call the inner server component directly
async function renderInner() {
  const suspense = PasswordsPage() as ReactElement<{ children: ReactElement }>;
  const inner = suspense.props.children as ReactElement & { type: () => Promise<ReactElement> };
  return inner.type();
}

it("/hasla: the screen gets the vault data", async () => {
  const data = { entries: [] };
  loadPasswords.mockResolvedValue(data);
  const el = await renderInner();
  expect(el.type).toBe(PasswordsView);
  expect(el.props).toEqual({ data });
});

it("/hasla: without data (an error or a missing fixed column) a message and a retry without reloading the page", async () => {
  loadPasswords.mockResolvedValue(null);
  render(await renderInner());
  expect(screen.getByRole("alert")).toHaveTextContent("Nie udało się wczytać haseł.");
  expect(screen.queryByText(/odśwież/i)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Spróbuj ponownie" }));
  expect(router.refresh).toHaveBeenCalledOnce();
});
