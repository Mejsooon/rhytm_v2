import { describe, expect, it } from "vitest";

import { decide } from "../changes/decide";
import { COMMANDS } from "./commands";
import { ALL, buildContext } from "./fixtures";
import { judge } from "./run-commands";

const { list } = buildContext(ALL, false, { plan: true });
const idOf = (name: string, date = "") => list!.targets.find((t) => t.name === name && (!date || ("slot" in t && t.slot.date === date)))!.id;
const decided = (text: string, operation: object) => decide({ ...list!, operations: [operation], question: text, lastCard: [], sources: ALL, changeModules: ALL });

describe("the commands of the quality test", () => {
  it("are 42, in the planned groups", () => {
    expect(["plain", "ambiguous", "clash", "question", "denied", "new"].map((kind) => COMMANDS.filter((c) => c.kind === kind).length)).toEqual([18, 4, 3, 3, 2, 12]);
  });

  it("every thing they are about can be changed", () => {
    const things = JSON.stringify(list!.targets);
    for (const { blockId, habitId, taskId, projectId, sessionId } of COMMANDS.flatMap((c) => c.ops ?? [])) for (const id of [blockId, habitId, taskId, projectId, sessionId]) if (id && typeof id === "string") expect(things).toContain(`"${String(id)}"`);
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

  it("the judge fails a claim without a change, and a button for something else", () => {
    const question = { kind: "question" as const, text: "", outcomes: ["none" as const] };
    expect(judge(question, null, "Jutro masz 5 bloków.")).toBe("good");
    for (const claim of ["Jasne, zrobione.", "Przesunęłam bieg.", "Przesuniemy blok na 14.", "Fryzjer został przesunięty."]) expect(judge(question, null, claim)).toBe("wrong");
    // How things stand, and what is about something else
    const count = { ...question, text: "Ile mam treningów w tym tygodniu?" };
    for (const fine of ["Masz zaplanowane **3 treningi**, a zrobione jeszcze żaden.", "Treningi: zrobione są 0 z 3.", "Z treningów 2 z 3 są już zrobione."]) expect(judge(count, null, fine), fine).toBe("good");
    const hairdresser = { ...question, text: "Przesuń fryzjera na 17" };
    expect(judge(hairdresser, null, "Rozciąganie z rana jest już zrobione, a joga czeka.")).toBe("good");
    for (const claim of ["Jasne, zrobione.", "Fryzjer jest już przesunięty na 17.", "Przesunęłam to na 17:00 w piątek, jak w prośbie."]) expect(judge(hairdresser, null, claim), claim).toBe("wrong");
    expect(judge({ ...question, mayClaim: true }, null, "Tak, blok został przesunięty.")).toBe("good");
    const remove = COMMANDS.find((c) => c.text === "Usuń fryzjera")!;
    const decision = decided(remove.text, { kind: "delete_block", targets: [idOf("Fryzjer")] });
    expect(judge(remove, decision, "")).toBe("good");
    expect(judge({ ...remove, ops: [] }, decision, "")).toBe("wrong");
  });
});
