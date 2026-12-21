import { describe, expect, it } from "vitest";

import { codeScene, loginScene, registerScene } from "./scenes";

describe("the landscape follows the form", () => {
  it("raises the sun with every filled field", () => {
    const login = [loginScene(), loginScene({ emailOk: true }), loginScene({ emailOk: true, hasPassword: true })];
    const register = [0, 1, 2, 3, 4].map((n) => registerScene([0, 1, 2, 3].map((i) => i < n)));
    const code = ["", "482", "482913"].map((digits) => codeScene({ code: digits }));
    for (const scenes of [login, register, code]) {
      const progress = scenes.map((s) => s.landscape.progress);
      expect(progress).toEqual([...new Set(progress)].sort((a, b) => a - b));
      expect(progress.at(-1)).toBeLessThanOrEqual(1);
    }
  });

  it("raises the sun as the lock counts down", () => {
    const [start, end] = [300, 1].map((left) => loginScene({ left, total: 300 }).landscape);
    expect(start).toMatchObject({ progress: 0, pose: "sleep" });
    expect(end.progress).toBeGreaterThan(start.progress);
  });

  it("marks an error, so that the figure stops following the fields", () => {
    expect(loginScene({ error: true }).landscape).toMatchObject({ wrong: true, pose: "sad" });
    expect(codeScene({ code: "482999", error: "bad" }).landscape).toMatchObject({ wrong: true, pose: "sad" });
    expect(loginScene().landscape.wrong).toBeFalsy();
  });
});
