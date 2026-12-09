import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { StatusPill } from "./sport-cards";
import type { SportItem } from "./model";

const plan: SportItem = {
  key: "t:a:2026-12-04",
  kind: "gym",
  sessionId: null,
  templateId: "a",
  date: "2026-12-04",
  startMin: 1020,
  durationMin: 90,
  title: "Push",
  planned: true,
  showInCalendar: true,
  distanceKm: null,
  durationS: null,
  kcal: null,
  difficulty: null,
  runKind: null,
  note: null,
};

describe("StatusPill", () => {
  it("plan z minionym dniem to Pominięty", () => {
    render(<StatusPill item={{ ...plan, date: "2026-11-30" }} today="2026-12-02" />);
    expect(screen.getByText("Pominięty")).toBeInTheDocument();
  });
  it("zaplanowany i w toku", () => {
    const { rerender } = render(<StatusPill item={plan} today="2026-12-02" />);
    expect(screen.getByText("Zaplanowany")).toBeInTheDocument();
    rerender(<StatusPill item={{ ...plan, startedAt: "2026-12-02T07:00:00Z" }} today="2026-12-02" />);
    expect(screen.getByText("W toku")).toBeInTheDocument();
  });
});
