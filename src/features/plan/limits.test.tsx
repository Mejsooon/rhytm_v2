import { act, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { LimitDialog } from "./limit-dialog";
import { isUnlimited, limitResult, showLimit } from "./limits";

describe("Free plan limits", () => {
  it("recognizes a limit error from the database and ignores other errors", () => {
    expect(limitResult({ message: "limit_free:habits" })).toEqual({
      ok: false,
      message: "Masz już 10 z 10 nawyków",
      limit: "habits",
    });
    expect(limitResult({ message: "duplicate key value" })).toBeNull();
    expect(limitResult({ message: "limit_free:trips" })?.limit).toBe("trips");
    expect(limitResult({ message: "limit_free:constructor" })).toBeNull();
    expect(limitResult(null)).toBeNull();
  });

  it("treats Pro and Ultra as unlimited, Free and an unknown plan not", () => {
    expect(["free", "pro", "ultra", undefined].map(isUnlimited)).toEqual([false, true, true, false]);
  });

  it("showLimit opens the dialog with a title and a link to the plan", () => {
    render(<LimitDialog />);
    expect(showLimit({ ok: true })).toBe(false);
    act(() => {
      showLimit(limitResult({ message: "limit_free:pages" }));
    });
    expect(screen.getByRole("dialog", { name: "Masz już 3 z 3 baz danych" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Porównaj plany · 19 zł / mies." }).getAttribute("href")).toBe("/ustawienia/plan");
    expect(screen.getByRole("button", { name: "Nie teraz" })).toBeTruthy();
  });
});
