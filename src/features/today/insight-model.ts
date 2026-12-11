// „05 · Wniosek”: najlepsza pora startu kontra bloki po 18:00, reguły bez AI.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { TodayBlock } from "./status-model";

// Częściowo liczy się jako zrobione
const zrobiony = (b: TodayBlock) => b.status === "done" || b.status === "partial";

// Decyzje (zrobione, częściowo, niezrobione) z 28 dni
function decisions(blocks: TodayBlock[], today: IsoDate) {
  const od = addDays(today, -27);
  return blocks.filter((b) => (zrobiony(b) || b.status === "missed") && b.day >= od && b.day <= today);
}

// Okna 3 h po godzinie startu z decyzji z 28 dni; okno liczy się od 3 decyzji
function windows(blocks: TodayBlock[], today: IsoDate) {
  const decyzje = decisions(blocks, today);
  const godziny = [...new Set(decyzje.map((b) => Math.floor(b.startMin / 60)))].filter((h) => h <= 21).sort((a, b) => a - b);
  const okna = godziny
    .map((h) => {
      const w = decyzje.filter((b) => Math.floor(b.startMin / 60) >= h && Math.floor(b.startMin / 60) < h + 3);
      const done = w.filter(zrobiony).length;
      return { h, w, n: w.length, done, rate: Math.round((100 * done) / w.length) };
    })
    .filter((o) => o.n >= 3);
  return okna;
}

export type StartInsight = {
  // Decyzje z 4 tygodni („n = 38”) i zrobione („bloki 0/20”); ready = co najmniej 20 zrobionych
  n: number;
  doneCount: number;
  ready: boolean;
  // Najlepsze okno startu kończące się najpóźniej o 18:00 („start 10–13”) i bloki startujące od 18:00
  best: { from: number; to: number; done: number; n: number; rate: number } | null;
  evening: { done: number; n: number; rate: number } | null;
  // Dzisiejszy blok w planie startujący od 18:00 — kandydat do „Przenieś … na {best.from}:00”
  candidate: { blockId: string; origDate: IsoDate; title: string; startMin: number; durationMin: number } | null;
};

// „05 · Wniosek” (spec Dziś wg Data Design): najlepsze okno startu kontra po 18:00, od 20 zrobionych
export function startInsight(blocks: TodayBlock[], today: IsoDate): StartInsight {
  const decyzje = decisions(blocks, today);
  const doneCount = decyzje.filter(zrobiony).length;
  const okna = windows(blocks, today).filter((o) => o.h + 3 <= 18);
  // Remis: więcej decyzji, potem wcześniejsze okno
  const best = okna.length
    ? okna.reduce((a, o) => (o.rate > a.rate || (o.rate === a.rate && o.n > a.n) ? o : a))
    : null;
  const wieczor = decyzje.filter((b) => b.startMin >= 1080);
  const wieczorDone = wieczor.filter(zrobiony).length;
  const kandydat = blocks
    .filter((b) => b.day === today && b.status === "planned" && b.startMin >= 1080)
    .sort((a, b) => a.startMin - b.startMin)[0];
  return {
    n: decyzje.length,
    doneCount,
    ready: doneCount >= 20,
    best: best ? { from: best.h, to: best.h + 3, done: best.done, n: best.n, rate: best.rate } : null,
    evening: wieczor.length
      ? { done: wieczorDone, n: wieczor.length, rate: Math.round((100 * wieczorDone) / wieczor.length) }
      : null,
    candidate: kandydat
      ? {
          blockId: kandydat.blockId,
          origDate: kandydat.origDate,
          title: kandydat.title,
          startMin: kandydat.startMin,
          durationMin: kandydat.durationMin,
        }
      : null,
  };
}
