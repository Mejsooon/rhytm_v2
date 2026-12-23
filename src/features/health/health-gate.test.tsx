import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";

const { setHealthConsent, path } = vi.hoisted(() => ({ setHealthConsent: vi.fn(), path: { value: "/sport" } }));
vi.mock("./actions", () => ({ setHealthConsent }));
vi.mock("next/navigation", async (original) => ({ ...(await original<object>()), usePathname: () => path.value }));

import { isHealthHref } from "./consent";
import { HealthCard } from "./health-card";
import { HealthGate, HealthProvider } from "./health-gate";

const gate = (value: boolean) =>
  render(
    <HealthProvider value={value}>
      <HealthGate>ekran</HealthGate>
    </HealthProvider>,
  );

beforeEach(() => {
  setHealthConsent.mockReset().mockResolvedValue({ ok: true });
  path.value = "/sport";
});

it("health addresses", () => {
  for (const href of ["/sport", "/sport/trening/1", "/sport?nowy=bieg", "/odzywianie/przepisy", "/nawyki?nowy=sen"]) expect(isHealthHref(href)).toBe(true);
  for (const href of ["/nawyki", "/dzis", "/sportowe"]) expect(isHealthHref(href)).toBe(false);
});

it("Sport is closed without the consent and one click gives it", async () => {
  gate(false);
  expect(screen.queryByText("ekran")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Włącz" }));
  expect(setHealthConsent).toHaveBeenCalledWith(true);
});

it("the consent opens Sport, and other screens never close", () => {
  gate(true).unmount();
  path.value = "/nawyki";
  gate(false);
  expect(screen.getByText("ekran")).toBeInTheDocument();
});

it("withdrawal needs a confirmation", async () => {
  render(<HealthCard consent decidedAt="2026-12-23T10:00:00Z" waiting={false} timeZone="Europe/Warsaw" />);
  await userEvent.click(screen.getByRole("button", { name: "Cofnij zgodę…" }));
  expect(setHealthConsent).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Cofnij zgodę" }));
  expect(setHealthConsent).toHaveBeenCalledWith(false);
});

it("after a withdrawal the card shows the day of deletion and gives the consent back", async () => {
  render(<HealthCard consent={false} decidedAt="2026-12-23T10:00:00Z" waiting timeZone="Europe/Warsaw" />);
  expect(screen.getByText(/23\.01\.2027/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Włącz" }));
  expect(setHealthConsent).toHaveBeenCalledWith(true);
});
