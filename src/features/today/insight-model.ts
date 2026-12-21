// "05 · Wniosek": the best start time against blocks after 18:00, rules without AI.
import type { IsoDate } from "@/components/controls/calendar-math";
import { addDays } from "@/features/calendar/view-range";
import type { TodayBlock } from "./status-model";

// Done blocks a conclusion needs
export const MIN_DONE_BLOCKS = 20;

// Partial counts as done
export const isDone = (b: TodayBlock) => b.status === "done" || b.status === "partial";

function decisions(blocks: TodayBlock[], today: IsoDate) {
  const from = addDays(today, -27);
  return blocks.filter((b) => (isDone(b) || b.status === "missed") && b.day >= from && b.day <= today);
}

// 3 h spans by start hour from the decisions of 28 days; a span counts from 3 decisions
function windows(blocks: TodayBlock[], today: IsoDate) {
  const decided = decisions(blocks, today);
  const hours = [...new Set(decided.map((b) => Math.floor(b.startMin / 60)))].filter((h) => h <= 21).sort((a, b) => a - b);
  const spans = hours
    .map((h) => {
      const inSpan = decided.filter((b) => Math.floor(b.startMin / 60) >= h && Math.floor(b.startMin / 60) < h + 3);
      const done = inSpan.filter(isDone).length;
      return { h, inSpan, n: inSpan.length, done, rate: Math.round((100 * done) / inSpan.length) };
    })
    .filter((o) => o.n >= 3);
  return spans;
}

export type StartInsight = {
  // Decisions of 4 weeks; ready = at least 20 done
  n: number;
  doneCount: number;
  ready: boolean;
  // The best start span that ends by 18:00, and the blocks that start from 18:00
  best: { from: number; to: number; done: number; n: number; rate: number } | null;
  evening: { done: number; n: number; rate: number } | null;
  candidate: { blockId: string; origDate: IsoDate; title: string; startMin: number; durationMin: number } | null;
};

export function startInsight(blocks: TodayBlock[], today: IsoDate): StartInsight {
  const decided = decisions(blocks, today);
  const doneCount = decided.filter(isDone).length;
  const spans = windows(blocks, today).filter((o) => o.h + 3 <= 18);
  // On a tie: more decisions, then the earlier span
  const best = spans.length
    ? spans.reduce((a, o) => (o.rate > a.rate || (o.rate === a.rate && o.n > a.n) ? o : a))
    : null;
  const eveningBlocks = decided.filter((b) => b.startMin >= 1080);
  const eveningDone = eveningBlocks.filter(isDone).length;
  const candidate = blocks
    .filter((b) => b.day === today && b.status === "planned" && b.startMin >= 1080)
    .sort((a, b) => a.startMin - b.startMin)[0];
  return {
    n: decided.length,
    doneCount,
    ready: doneCount >= MIN_DONE_BLOCKS,
    best: best ? { from: best.h, to: best.h + 3, done: best.done, n: best.n, rate: best.rate } : null,
    evening: eveningBlocks.length
      ? { done: eveningDone, n: eveningBlocks.length, rate: Math.round((100 * eveningDone) / eveningBlocks.length) }
      : null,
    candidate: candidate
      ? {
          blockId: candidate.blockId,
          origDate: candidate.origDate,
          title: candidate.title,
          startMin: candidate.startMin,
          durationMin: candidate.durationMin,
        }
      : null,
  };
}
