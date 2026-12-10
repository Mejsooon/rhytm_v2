import { describe, expect, it, vi } from "vitest";

const redirect = vi.fn();
vi.mock("next/navigation", () => ({ redirect: (cel: string) => redirect(cel) }));

import Page from "./page";

describe("/ustawienia", () => {
  it("przekierowuje na /ustawienia/ogolne", () => {
    Page();
    expect(redirect).toHaveBeenCalledWith("/ustawienia/ogolne");
  });
});
