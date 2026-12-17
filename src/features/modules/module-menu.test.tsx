import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, test, vi } from "vitest";

const navigation = vi.hoisted(() => ({ pathname: "/dzis", push: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => navigation.pathname, useRouter: () => ({ push: navigation.push }) }));
const setModule = vi.hoisted(() => vi.fn());
vi.mock("./actions", () => ({ setModule }));

import { LIMIT_EVENT } from "@/features/plan/limits";
import { AddModuleMenu, ModuleGate, ModuleMenu } from "./module-menu";

const user = userEvent.setup({ pointerEventsCheck: 0 });

beforeEach(() => {
  vi.clearAllMocks();
  navigation.pathname = "/dzis";
  setModule.mockResolvedValue({ ok: true });
});

test("\"+\" lists only modules that are not on the account and adds the chosen one", async () => {
  render(<AddModuleMenu modules={["nauka"]} plan="free" />);
  await user.click(screen.getByRole("button", { name: "Dodaj moduł" }));
  expect(screen.queryByRole("menuitem", { name: /Nauka/ })).toBeNull();
  await user.click(screen.getByRole("menuitem", { name: /Podróże/ }));
  expect(setModule).toHaveBeenCalledWith("podroze", true);
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/podroze"));
});

test("Free with 3 modules: the fourth opens the limit dialog instead of saving", async () => {
  const limit = vi.fn();
  window.addEventListener(LIMIT_EVENT, limit, { once: true });
  render(<AddModuleMenu modules={["nauka", "projekty", "podroze"]} plan="free" />);
  await user.click(screen.getByRole("button", { name: "Dodaj moduł" }));
  await user.click(screen.getByRole("menuitem", { name: /Pieniądze/ }));
  expect(limit).toHaveBeenCalled();
  expect(setModule).not.toHaveBeenCalled();
});

test("removing asks for confirmation and leaves the screen of the removed module", async () => {
  navigation.pathname = "/projekty/1";
  render(<ModuleMenu moduleKey="projekty" label="Projekty" modules={["projekty"]} plan="free" />);
  await user.click(screen.getByRole("button", { name: "Menu modułu Projekty" }));
  await user.click(screen.getByRole("menuitem", { name: "Usuń z konta…" }));
  expect(setModule).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Usuń z konta" }));
  expect(setModule).toHaveBeenCalledWith("projekty", false);
  await waitFor(() => expect(navigation.push).toHaveBeenCalledWith("/dzis"));
});

test("the address of a module that is not on the account shows \"Dodaj moduł\" instead of the content", () => {
  navigation.pathname = "/podroze/1";
  const { rerender } = render(<ModuleGate modules={["nauka"]}>treść</ModuleGate>);
  expect(screen.queryByText("treść")).toBeNull();
  expect(screen.getByRole("button", { name: "Dodaj moduł" })).toBeInTheDocument();
  rerender(<ModuleGate modules={["podroze"]}>treść</ModuleGate>);
  expect(screen.getByText("treść")).toBeInTheDocument();
});
