import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

const nawigacja = vi.hoisted(() => ({ sciezka: "/dzis", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nawigacja.sciezka, useRouter: () => ({ push: nawigacja.push }) }));
const setModule = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ setModule }));

import { LIMIT_EVENT } from "@/features/plan/limits";
import { AddModuleMenu, ModuleGate, ModuleMenu } from "./module-menu";

const user = userEvent.setup({ pointerEventsCheck: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  nawigacja.sciezka = "/dzis";
  setModule.mockResolvedValue({ ok: true });
});

test("„+” pokazuje tylko moduły spoza konta i dodaje wybrany", async () => {
  render(<AddModuleMenu modules={["nauka"]} plan="free" />);
  await user.click(screen.getByRole("button", { name: "Dodaj moduł" }));
  expect(screen.queryByRole("menuitem", { name: /Nauka/ })).toBeNull();
  await user.click(screen.getByRole("menuitem", { name: /Podróże/ }));
  expect(setModule).toHaveBeenCalledWith("podroze", true);
  await waitFor(() => expect(nawigacja.push).toHaveBeenCalledWith("/podroze"));
});

test("Free z 3 modułami: czwarty otwiera okno limitu zamiast zapisu", async () => {
  const limit = vi.fn();
  window.addEventListener(LIMIT_EVENT, limit, { once: true });
  render(<AddModuleMenu modules={["nauka", "projekty", "podroze"]} plan="free" />);
  await user.click(screen.getByRole("button", { name: "Dodaj moduł" }));
  await user.click(screen.getByRole("menuitem", { name: /Pieniądze/ }));
  expect(limit).toHaveBeenCalled();
  expect(setModule).not.toHaveBeenCalled();
});

test("usunięcie pyta o potwierdzenie i wychodzi z ekranu usuniętego modułu", async () => {
  nawigacja.sciezka = "/projekty/1";
  render(<ModuleMenu moduleKey="projekty" label="Projekty" modules={["projekty"]} plan="free" />);
  await user.click(screen.getByRole("button", { name: "Menu modułu Projekty" }));
  await user.click(screen.getByRole("menuitem", { name: "Usuń z konta…" }));
  expect(setModule).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Usuń z konta" }));
  expect(setModule).toHaveBeenCalledWith("projekty", false);
  await waitFor(() => expect(nawigacja.push).toHaveBeenCalledWith("/dzis"));
});

test("adres modułu spoza konta pokazuje „Dodaj moduł” zamiast treści", () => {
  nawigacja.sciezka = "/podroze/1";
  const { rerender } = render(<ModuleGate modules={["nauka"]}>treść</ModuleGate>);
  expect(screen.queryByText("treść")).toBeNull();
  expect(screen.getByRole("button", { name: "Dodaj moduł" })).toBeInTheDocument();
  rerender(<ModuleGate modules={["podroze"]}>treść</ModuleGate>);
  expect(screen.getByText("treść")).toBeInTheDocument();
});
