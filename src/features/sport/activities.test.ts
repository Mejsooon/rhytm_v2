import { describe, expect, it } from "vitest";

import { activityKinds, parseActivityTime } from "./activities";

describe("activityKinds", () => {
  it("nadpisuje kolor podstawowego i dokleja własne", () => {
    const rodzaje = activityKinds([
      { name: "tenis", color: "#dc2626", has_distance: false },
      { name: "Curling", color: "#0891b2", has_distance: true },
    ]);
    expect(rodzaje).toHaveLength(17);
    expect(rodzaje[0]).toEqual({ name: "Tenis", met: 7.3, hasDistance: false, color: "#dc2626" });
    expect(rodzaje.at(-1)).toEqual({ name: "Curling", met: 5, hasDistance: true, color: "#0891b2" });
  });
});

describe("parseActivityTime", () => {
  it("g:mm albo minuty", () => {
    expect(parseActivityTime("1:15")).toBe(4500);
    expect(parseActivityTime("45")).toBe(2700);
    expect(parseActivityTime("1:75")).toBeNull();
    expect(parseActivityTime("abc")).toBeNull();
  });
});
