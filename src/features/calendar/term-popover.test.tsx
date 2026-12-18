import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { TermItem } from "./load-calendar";
import { TermPopover } from "./term-popover";

const TERM: TermItem = {
  key: "term:t1",
  id: "t1",
  courseId: "c1",
  courseTitle: "Sieci komputerowe — CCNA 1",
  name: "Test modułu 7",
  date: "2026-11-19",
  startMin: 17 * 60,
  done: false,
};

function makeAnchor() {
  const el = document.createElement("button");
  document.body.appendChild(el);
  return el;
}

describe("TermPopover", () => {
  it("shows the course, the time in the profile clock and a link to the course panel", () => {
    render(<TermPopover item={TERM} anchor={makeAnchor()} today="2026-11-17" clock="12" onClose={() => {}} />);
    const popover = screen.getByRole("dialog", { name: "Termin kursu Test modułu 7" });
    expect(popover).toHaveTextContent("Kurs");
    expect(popover).toHaveTextContent("Sieci komputerowe — CCNA 1");
    expect(popover).toHaveTextContent("Godzina5:00 PM");
    expect(popover).toHaveTextContent(
      "Terminy pochodzą z kursów w Nauce — w kalendarzu tylko je widać i nie zajmują czasu.",
    );
    expect(screen.getByRole("link", { name: "Otwórz kurs" })).toHaveAttribute("href", "/nauka/kursy?kurs=c1");
  });

  it("a term without a time is \"cały dzień\"", () => {
    render(<TermPopover item={{ ...TERM, startMin: null }} anchor={makeAnchor()} today="2026-11-17" clock="24" onClose={() => {}} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Godzinacały dzień");
  });

  it("tomorrow's term has \"jutro\" by the day", () => {
    render(<TermPopover item={TERM} anchor={makeAnchor()} today="2026-11-18" clock="24" onClose={() => {}} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("jutro, czw. 19 listopada");
  });
});
