import { describe, expect, it } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadUsage } from "./load-plan";

describe("loadUsage", () => {
  it("counts live databases on live pages, without modules (is_system) and former catalogue pages", async () => {
    const blocks = fakeTable({ data: [], count: 2 });
    const empty = fakeTable({ data: [], single: null });
    const supabase = { from: (t: string) => (t === "page_blocks" ? blocks : empty) };
    expect((await loadUsage(supabase as never, "u1")).pages).toBe(2);
    expect(blocks.eq).toHaveBeenCalledWith("type", "table");
    expect(blocks.eq).toHaveBeenCalledWith("pages.is_system", false);
    expect(blocks.is).toHaveBeenCalledWith("deleted_at", null);
    expect(blocks.is).toHaveBeenCalledWith("pages.deleted_at", null);
    // Former catalogue pages take no space, as in check_plan_limit
    expect(blocks.or).toHaveBeenCalledWith("template_key.is.null,template_key.not.in.(books,projects,websites)", { referencedTable: "pages" });
  });
});
