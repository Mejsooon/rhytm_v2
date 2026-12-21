import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ usePathname: () => "/rozmowy", useRouter: () => ({ refresh: vi.fn() }) }));

import type { Access } from "./access";
import { PlanMenu } from "./plan-menu";
import type { AssistantChat } from "./use-assistant-chat";

const ACCESS: Access = {
  enabled: true, hasSettings: true, plan: "pro", consentedAt: "2026-12-01T00:00:00Z", consentVersion: 5, readModules: [], accountModules: ["projekty", "odzywianie"],
  sources: ["calendar", "projects", "sport", "food"], changeModules: ["calendar", "sport", "food"], webSearch: false, addressForm: "neutral", returnsOn: false, habitReviewOn: false, memoryOn: false, lastCardOn: null,
};
const startPlan = vi.fn();
const focusField = vi.fn();
async function open({ used = 3, disabled = false, ...access }: Partial<Access> & { used?: number; disabled?: boolean } = {}) {
  const chat = { startPlan, usage: { question: 1, plan: used, spent: 0, resetsOn: "2026-12-01" } } as unknown as AssistantChat;
  render(<PlanMenu chat={chat} access={{ ...ACCESS, ...access }} disabled={disabled} focusField={focusField} />);
  await userEvent.click(screen.getByRole("button", { name: "Ułóż plan" }));
}
const item = (name: RegExp) => screen.getByRole("menuitem", { name });
beforeEach(() => vi.clearAllMocks());

describe("the menu of plans", () => {
  it("tells how many are left and asks with the sources that may be read", async () => {
    await open({ sources: ["calendar", "food"] });
    expect(screen.getByRole("menu")).toHaveTextContent("Zostało 5 z 8 w tym miesiącu");
    await userEvent.click(item(/^Tydzień/));
    expect(startPlan).toHaveBeenCalledExactlyOnceWith("Ułóż mi następny tydzień", ["calendar"]);
    expect(focusField).toHaveBeenCalled();
  });

  it("at the limit starts nothing and says when it returns", async () => {
    await open({ used: 8 });
    expect(screen.getByRole("menu")).toHaveTextContent("Limit na ten miesiąc wykorzystany, od nowa we wtorek 1.12");
    for (const name of [/^Tydzień/, /^Trening/, /^Jadłospis/]) expect(item(name)).toHaveAttribute("aria-disabled", "true");
  });

  it("leads to the settings where changes are off, and leaves out a module that the account does not have", async () => {
    await open({ changeModules: ["calendar"], accountModules: ["projekty"] });
    expect(item(/^Trening.*Włącz zmiany w Ustawieniach/)).toHaveAttribute("href", "/ustawienia/asystent");
    expect(screen.queryByRole("menuitem", { name: /^Jadłospis/ })).toBeNull();
  });

  it("does not open while it is disabled", async () => {
    await open({ disabled: true });
    expect(screen.queryByRole("menu")).toBeNull();
  });
});
