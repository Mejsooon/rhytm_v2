import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { confirmStart } = vi.hoisted(() => ({ confirmStart: vi.fn() }));
vi.mock("./actions", () => ({ confirmStart }));

import { StartForm } from "./start-form";

beforeEach(() => {
  confirmStart.mockReset().mockResolvedValue({ ok: false, message: "Nie udało się zapisać." });
});

it("nothing is saved without the age, and nothing is ticked in advance", async () => {
  const user = userEvent.setup();
  render(<StartForm isOnboarded={false} />);
  for (const box of screen.getAllByRole("checkbox")) expect(box).not.toBeChecked();
  await user.click(screen.getByRole("button", { name: /Dalej/ }));
  expect(screen.getByRole("alert")).toHaveTextContent("16 lat");
  expect(confirmStart).not.toHaveBeenCalled();
});

it("the consent is voluntary", async () => {
  const user = userEvent.setup();
  render(<StartForm isOnboarded={false} />);
  await user.click(screen.getByRole("checkbox", { name: /16 lat/ }));
  await user.click(screen.getByRole("button", { name: /Dalej/ }));
  expect(confirmStart).toHaveBeenCalledWith({ isOldEnough: true, healthConsent: false });
  expect(await screen.findByRole("alert")).toHaveTextContent("Nie udało się zapisać.");
});

it("an account in use learns that a refusal deletes its data", () => {
  render(<StartForm isOnboarded />);
  expect(screen.getByText(/po 30 dniach skasujemy je/)).toBeInTheDocument();
});
