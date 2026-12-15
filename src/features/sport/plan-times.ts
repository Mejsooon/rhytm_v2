// Terminy w oknie „Zaplanuj trening”: wolne miejsca dnia i kolizje z Kalendarzem.
import type { IsoDate } from "./model";

export type BusyItem = { day: IsoDate; startMin: number; endMin: number; title: string };
export type FreeTime = { label: "rano" | "po południu" | "wieczorem"; startMin: number; until: number | null };

const KONIEC_DNIA = 22.5 * 60;
const co30 = (od: number, doMin: number) => Array.from({ length: (doMin - od) / 30 }, (_, i) => od + i * 30);
// Wieczorem najpierw 17:30, jak w makiecie
const PORY: [FreeTime["label"], number[]][] = [
  ["rano", co30(420, 720)],
  ["po południu", co30(720, 1020)],
  ["wieczorem", [1050, ...co30(1020, 1320)]],
];

// Blok z sąsiedniego dnia (np. po północy) liczony od północy wybranego dnia
function wDniu(busy: BusyItem[], day: IsoDate): BusyItem[] {
  return busy
    .map((b) => {
      const przesuniecie = (Date.parse(b.day) - Date.parse(day)) / 60000;
      return { ...b, startMin: b.startMin + przesuniecie, endMin: b.endMin + przesuniecie };
    })
    .sort((a, b) => a.startMin - b.startMin);
}

// Długość od „Od” do „Do”. Koniec po północy przechodzi do 6 godzin, dalszy to pomyłka i zostaje ujemny.
export function minutesTo(startMin: number, endMin: number): number {
  const min = endMin - startMin;
  return min < 0 && min + 1440 <= 360 ? min + 1440 : min;
}

// Po jednym wolnym terminie rano, po południu i wieczorem
export function freeTimes(busy: BusyItem[], day: IsoDate, durationMin: number, now: { today: IsoDate; nowMin: number }): FreeTime[] {
  const zajete = wDniu(busy, day);
  const od = day === now.today ? now.nowMin + 15 : 0;
  return PORY.flatMap(([label, starty]) => {
    const startMin = starty.find((s) => s >= od && s + durationMin <= KONIEC_DNIA && !zajete.some((b) => b.startMin < s + durationMin && b.endMin > s));
    if (startMin === undefined) return [];
    const nastepny = zajete.find((b) => b.startMin >= startMin + durationMin && b.startMin < 1440);
    return [{ label, startMin, until: nastepny?.startMin ?? null }];
  });
}

export function findClash(busy: BusyItem[], day: IsoDate, startMin: number, durationMin: number): BusyItem | undefined {
  const i = wDniu(busy, day).find((b) => b.startMin < startMin + durationMin && b.endMin > startMin);
  return i && { ...i, startMin: (i.startMin + 1440) % 1440, endMin: (i.endMin + 1440) % 1440 };
}
