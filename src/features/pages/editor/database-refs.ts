// Każda baza danych może stać w dokumencie tylko raz (r. 13): drugi blok z tym samym id dostaje kopię.
import { eachBlock, type DocBlock } from "../doc-model";

// Bloki, dla których trzeba zrobić kopię bazy `from`.
// `owners`: id bazy → id bloku, który pokazywał ją ostatnio; baza spoza listy jest obca (wklejona z innej strony).
export function refsToClone(doc: DocBlock[], owners: ReadonlyMap<string, string>): { blockId: string; from: string }[] {
  const wystapienia = new Map<string, string[]>();
  const wynik: { blockId: string; from: string }[] = [];
  for (const b of eachBlock(doc)) {
    if (b.type !== "database") continue;
    const ref = String(b.props?.ref ?? "");
    const from = String(b.props?.from ?? "");
    if (ref) wystapienia.set(ref, [...(wystapienia.get(ref) ?? []), b.id]);
    else if (from) wynik.push({ blockId: b.id, from });
  }
  for (const [ref, bloki] of wystapienia) {
    const wlasciciel = owners.get(ref);
    // Bazę zachowuje dawny blok; gdy zniknął (wytnij i wklej), pierwszy z nowych
    const zostaje = wlasciciel === undefined ? null : bloki.includes(wlasciciel) ? wlasciciel : bloki[0];
    for (const blockId of bloki) if (blockId !== zostaje) wynik.push({ blockId, from: ref });
  }
  return wynik;
}
