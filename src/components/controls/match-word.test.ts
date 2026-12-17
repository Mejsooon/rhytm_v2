import { describe, expect, it } from "vitest";
import { matchesWord } from "./match-word";

describe("matchesWord", () => {
  it("ignores letter case and surrounding whitespace", () => {
    expect(matchesWord("resetuj", "RESETUJ")).toBe(true);
    expect(matchesWord("RESETUJ  ", "RESETUJ")).toBe(true);
    expect(matchesWord("usuń", "USUŃ")).toBe(true);
  });

  it("requires Polish letters and the whole word", () => {
    expect(matchesWord("usun", "USUŃ")).toBe(false);
    expect(matchesWord("RESET", "RESETUJ")).toBe(false);
  });

  it("N + a combining accent (NFD, such as a macOS keyboard) matches the composed letter (NFC)", () => {
    const nfd = "USUŃ".normalize("NFD");
    expect(nfd).not.toBe("USUŃ");
    expect(matchesWord(nfd, "USUŃ")).toBe(true);
    expect(matchesWord("usuń", "USUŃ".normalize("NFD"))).toBe(true);
    expect(matchesWord("USUN", "USUŃ".normalize("NFD"))).toBe(false);
  });
});
