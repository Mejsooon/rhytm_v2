import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { TermItem } from "./load-calendar";
import { TermPopover } from "./term-popover";

const TERMIN: TermItem = {
  key: "term:t1",
  id: "t1",
  courseId: "c1",
  courseTitle: "Sieci komputerowe — CCNA 1",
  name: "Test modułu 7",
  date: "2026-11-19",
  startMin: 17 * 60,
  done: false,
};

function kotwica() {
  const el = document.createElement("button");
  document.body.appendChild(el);
  return el;
}

describe("TermPopover", () => {
  it("pokazuje kurs, godzinę w zegarze profilu i link do panelu kursu", () => {
    render(<TermPopover item={TERMIN} anchor={kotwica()} today="2026-11-17" clock="12" onClose={() => {}} />);
    const dymek = screen.getByRole("dialog", { name: "Termin kursu Test modułu 7" });
    expect(dymek).toHaveTextContent("Kurs");
    expect(dymek).toHaveTextContent("Sieci komputerowe — CCNA 1");
    expect(dymek).toHaveTextContent("Godzina5:00 PM");
    expect(dymek).toHaveTextContent(
      "Terminy pochodzą z kursów w Nauce — w kalendarzu tylko je widać i nie zajmują czasu.",
    );
    expect(screen.getByRole("link", { name: "Otwórz kurs" })).toHaveAttribute("href", "/nauka/kursy?kurs=c1");
  });

  it("termin bez godziny to „cały dzień”", () => {
    render(<TermPopover item={{ ...TERMIN, startMin: null }} anchor={kotwica()} today="2026-11-17" clock="24" onClose={() => {}} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Godzinacały dzień");
  });

  it("jutrzejszy termin ma „jutro” przy dniu", () => {
    render(<TermPopover item={TERMIN} anchor={kotwica()} today="2026-11-18" clock="24" onClose={() => {}} />);
    expect(screen.getByRole("dialog")).toHaveTextContent("jutro, czw. 19 listopada");
  });
});
