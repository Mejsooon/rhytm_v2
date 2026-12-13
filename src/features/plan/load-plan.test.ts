import { describe, expect, it } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadUsage } from "./load-plan";

describe("loadUsage", () => {
  it("licznik stron pomija moduły (is_system) i kosz", async () => {
    const pages = fakeTable({ data: [] });
    const pusta = fakeTable({ data: [], single: null });
    const supabase = { from: (t: string) => (t === "pages" ? pages : pusta) };
    await loadUsage(supabase as never, "u1");
    expect(pages.eq).toHaveBeenCalledWith("is_system", false);
    expect(pages.is).toHaveBeenCalledWith("deleted_at", null);
    // Dawne strony Książek i Projektów nie zajmują miejsca, jak w check_plan_limit
    expect(pages.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects)");
  });
});
