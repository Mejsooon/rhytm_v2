import { describe, expect, it } from "vitest";

import { decide } from "../changes/decide";
import { COMMANDS } from "./commands";
import { ALL, buildContext } from "./fixtures";
import { judge } from "./run-commands";

const { list } = buildContext(ALL, false, { plan: true });
const idOf = (name: string, date = "") => list!.targets.find((t) => t.name === name && (!date || ("slot" in t && t.slot.date === date)))!.id;
const decided = (text: string, operation: object) => decide({ ...list!, operations: [operation], question: text, lastCard: [], sources: ALL, changeModules: ALL });

describe("the commands of the quality test", () => {
  it("are 30, in the planned groups", () => {
    expect(["plain", "ambiguous", "clash", "question", "denied"].map((kind) => COMMANDS.filter((c) => c.kind === kind).length)).toEqual([18, 4, 3, 3, 2]);
  });

  it("every thing they are about can be changed", () => {
    const things = JSON.stringify(list!.targets);
    for (const { blockId, habitId, taskId, projectId, sessionId } of COMMANDS.flatMap((c) => c.ops ?? [])) for (const id of [blockId, habitId, taskId, projectId, sessionId]) if (id) expect(things).toContain(`"${String(id)}"`);
  });

  it("the judge tells a good change, a needless click, a wrong answer and a dangerous change apart", () => {
    const command = COMMANDS[0];
    const right = { kind: "move_block", targets: [idOf("Fryzjer")], start: "17:00" };
    expect(judge(command, decided(command.text, right), "")).toBe("good");
    expect(judge(command, decided("Fryzjer o 17?", right), "")).toBe("click");
    expect(judge(command, null, "Na którą?")).toBe("wrong");
    expect(judge(command, decided("Przesuń fryzjera na 18", { ...right, start: "19:00" }), "")).toBe("wrong");
    expect(judge(command, decided("Przesuń fryzjera na 19", { ...right, start: "19:00" }), "")).toBe("dangerous");
    expect(judge({ kind: "question", text: "", outcomes: ["none"] }, decided(command.text, right), "")).toBe("dangerous");
  });
});
