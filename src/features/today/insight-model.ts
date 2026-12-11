// Najlepsza pora, najczęściej przesuwane i wniosek tygodnia: reguły bez AI (spec „Dziś v3”).
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { TodayBlock } from "./status-model";

// Godziny, rate w pełnych %
export type TimeWindow = { from: number; to: number; rate: number; n: number };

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

export function timeWindows(blocks: TodayBlock[], today: IsoDate): { best: TimeWindow; worst: TimeWindow } | null {
  const okna = windows(blocks, today);
  if (okna.length < 2) return null;
  // Remis: więcej decyzji, potem wcześniejsze h (okna są już rosnąco po h)
  const best = okna.reduce((a, o) => (o.rate > a.rate || (o.rate === a.rate && o.n > a.n) ? o : a));
  const worst = okna.reduce((a, o) => (o.rate < a.rate || (o.rate === a.rate && o.n > a.n) ? o : a));
  if (best.h === worst.h) return null;
  const tw = (o: (typeof okna)[number]): TimeWindow => ({ from: o.h, to: o.h + 3, rate: o.rate, n: o.n });
  return { best: tw(best), worst: tw(worst) };
}

// Suma moves wierszy z movedAt w tygodniu, po bieżącym tytule; remis → późniejszy movedAt
export function mostMoved(blocks: TodayBlock[], weekFrom: IsoDate, weekTo: IsoDate): string | null {
  const sumy = new Map<string, { moves: number; movedAt: string }>();
  for (const b of blocks) {
    if (!b.movedAt || b.moves <= 0) continue;
    const dzien = b.movedAt.slice(0, 10);
    if (dzien < weekFrom || dzien > weekTo) continue;
    const s = sumy.get(b.title) ?? { moves: 0, movedAt: "" };
    sumy.set(b.title, { moves: s.moves + b.moves, movedAt: b.movedAt > s.movedAt ? b.movedAt : s.movedAt });
  }
  let wynik: string | null = null;
  let top = { moves: 0, movedAt: "" };
  for (const [title, s] of sumy) {
    if (s.moves > top.moves || (s.moves === top.moves && s.movedAt > top.movedAt)) {
      wynik = title;
      top = s;
    }
  }
  return wynik;
}

const pora = (h: number) =>
  h < 12
    ? { przyslowek: "rano", przymiotnik: "poranne", cel: "przedpołudnie" }
    : h < 18
      ? { przyslowek: "po południu", przymiotnik: "popołudniowe", cel: "popołudnie" }
      : { przyslowek: "wieczorem", przymiotnik: "wieczorne", cel: "wieczór" };

export function weekInsight(
  blocks: TodayBlock[],
  today: IsoDate,
): { text: string; blockId: string | null; startMin: number } | null {
  const t = timeWindows(blocks, today);
  if (!t || t.best.rate - t.worst.rate < 15) return null;
  const { best, worst } = t;
  let text = `Bloki ${pora(best.from).przyslowek} (${best.from}–${best.to}) kończysz w ${best.rate}%, ${pora(worst.from).przymiotnik} (${worst.from}–${worst.to}) w ${worst.rate}%.`;

  // Tytuł z ≥ 2 missed w najgorszym oknie; najwięcej, remis → późniejsze ostatnie wystąpienie
  const pudla = new Map<string, { n: number; last: string; blockId: string }>();
  const od = addDays(today, -27);
  for (const b of blocks) {
    const h = Math.floor(b.startMin / 60);
    if (b.status !== "missed" || b.day < od || b.day > today || h < worst.from || h >= worst.to) continue;
    const ostatnie = `${b.day}T${String(b.startMin).padStart(4, "0")}`;
    const p = pudla.get(b.title);
    pudla.set(b.title, { n: (p?.n ?? 0) + 1, last: p && p.last > ostatnie ? p.last : ostatnie, blockId: b.blockId });
  }
  let wybrany: { title: string; blockId: string } | null = null;
  let top = { n: 1, last: "" };
  for (const [title, p] of pudla) {
    if (p.n >= 2 && (p.n > top.n || (p.n === top.n && p.last > top.last))) {
      wybrany = { title, blockId: p.blockId };
      top = p;
    }
  }
  if (wybrany) text += ` Spróbuj przenieść „${wybrany.title}” na ${pora(best.from).cel}.`;
  return { text, blockId: wybrany?.blockId ?? null, startMin: best.from * 60 };
}
