import { describe, expect, it } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadUsage } from "./load-plan";

describe("loadUsage", () => {
  it("liczy żywe bazy danych na żywych stronach, bez modułów (is_system) i dawnych stron z katalogu", async () => {
    const bloki = fakeTable({ data: [], count: 2 });
    const pusta = fakeTable({ data: [], single: null });
    const supabase = { from: (t: string) => (t === "page_blocks" ? bloki : pusta) };
    expect((await loadUsage(supabase as never, "u1")).pages).toBe(2);
    expect(bloki.eq).toHaveBeenCalledWith("type", "table");
    expect(bloki.eq).toHaveBeenCalledWith("pages.is_system", false);
    expect(bloki.is).toHaveBeenCalledWith("deleted_at", null);
    expect(bloki.is).toHaveBeenCalledWith("pages.deleted_at", null);
    // Dawne strony z katalogu nie zajmują miejsca, jak w check_plan_limit
    expect(bloki.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects,websites)", { referencedTable: "pages" });
  });
});
