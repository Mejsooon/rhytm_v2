import { describe, expect, it } from "vitest";

import { fakeTable } from "@/test-utils/fake-supabase";
import { loadAssistantEnabled, loadPlan, loadUsage } from "./load-plan";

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

describe("loadPlan and loadAssistantEnabled", () => {
  const client = (single: unknown, error: unknown = null) => ({ from: () => fakeTable({ single, error }) }) as never;

  it("reads all three plans and treats anything else as unknown", async () => {
    for (const plan of ["free", "pro", "ultra"]) expect(await loadPlan(client({ plan }), "u1")).toBe(plan);
    expect(await loadPlan(client({ plan: "gold" }), "u1")).toBeUndefined();
  });

  it("assistant is off on a missing column or an error", async () => {
    expect(await loadAssistantEnabled(client({ assistant_enabled: true }), "u1")).toBe(true);
    expect(await loadAssistantEnabled(client({ assistant_enabled: false }), "u1")).toBe(false);
    expect(await loadAssistantEnabled(client(null, { message: 'column "assistant_enabled" does not exist' }), "u1")).toBe(false);
  });
});
