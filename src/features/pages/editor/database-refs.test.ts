import { describe, expect, it } from "vitest";

import { refsToClone } from "./database-refs";

const databaseBlock = (id: string, ref: string, from = "") => ({ id, type: "database", props: { ref, from } });

describe("refsToClone", () => {
  it("a database pasted a second time becomes a copy, also when it stands above the original", () => {
    expect(refsToClone([databaseBlock("nowy", "x"), databaseBlock("stary", "x")], new Map([["x", "stary"]]))).toEqual([{ blockId: "nowy", from: "x" }]);
  });
  it("a database cut and pasted stays itself", () => {
    expect(refsToClone([databaseBlock("nowy", "x")], new Map([["x", "stary"]]))).toEqual([]);
  });
  it("a database created a moment ago is not foreign, one from another page is", () => {
    expect(refsToClone([databaseBlock("a", "moja"), databaseBlock("b", "obca")], new Map([["moja", ""]]))).toEqual([{ blockId: "b", from: "obca" }]);
  });
  it("a block with only `from` waits for its copy, and nested databases count too", () => {
    const toggle = { id: "l", type: "toggleListItem", children: [databaseBlock("w", "x")] };
    expect(refsToClone([databaseBlock("a", "", "z"), databaseBlock("s", "x"), toggle], new Map([["x", "s"]]))).toEqual([{ blockId: "a", from: "z" }, { blockId: "w", from: "x" }]);
  });
});
