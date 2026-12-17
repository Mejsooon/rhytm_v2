// Polish letters must match ("usun" ≠ "USUŃ"). Both sides become NFC, because a macOS keyboard can send N + a combining
// accent (NFD).
export function matchesWord(input: string, word: string): boolean {
  return (
    input.normalize("NFC").trim().toLocaleUpperCase("pl") ===
    word.normalize("NFC").trim().toLocaleUpperCase("pl")
  );
}
