"use client";

// „Z szablonu dnia” (spec, Decyzja 6): bloki z tego samego dnia tygodnia sprzed 7 dni, domyślnie wszystkie;
// „Wstaw (N)” tworzy bloki jednorazowe dziś (insertFromTemplate), toast z „Cofnij” usuwa je z powrotem.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { Dialog as DialogPrimitive } from "radix-ui";
import { toast } from "sonner";

import type { IsoDate } from "@/components/controls/calendar-math";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { changeOccurrence } from "@/features/calendar/actions";
import type { CategoryRow } from "@/features/calendar/load-calendar";
import { weekdayOf } from "@/features/calendar/view-range";
import { formatClockTime } from "@/lib/time/timezones";
import { CK } from "./day-flow";
import type { templateBlocks } from "./flow-model";
import { blocksCountLabel } from "./model";
import { insertFromTemplate } from "./status-actions";
import { PASTEL } from "./today-stats";

const BLAD_ZAPISU = "Nie udało się zapisać. Spróbuj ponownie.";
// „jak w zeszły wtorek” (indeks 0 = pn)
const ZESZLY = ["zeszły poniedziałek", "zeszły wtorek", "zeszłą środę", "zeszły czwartek", "zeszły piątek", "zeszłą sobotę", "zeszłą niedzielę"];

export function TemplateDialog({
  items,
  categories,
  clock,
  today,
  weekdayName,
  onClose,
}: {
  items: ReturnType<typeof templateBlocks>;
  categories: CategoryRow[];
  clock: "24" | "12";
  today: IsoDate;
  weekdayName: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [wybrane, setWybrane] = useState<string[]>(() => items.map((i) => i.blockId + i.date));
  const [zajete, setZajete] = useState(false);
  const godz = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const kolor = (categoryId: string | null) => {
    const k = categories.find((c) => c.id === categoryId);
    return k ? (PASTEL[k.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };
  const n = wybrane.length;

  async function wstaw() {
    setZajete(true);
    const w = await insertFromTemplate({
      items: items.filter((i) => wybrane.includes(i.blockId + i.date)).map((i) => ({ blockId: i.blockId, date: i.date })),
    }).catch(() => null);
    setZajete(false);
    if (!w?.ok) {
      toast.error(w?.message ?? BLAD_ZAPISU);
      return;
    }
    onClose();
    toast(`Wstawiono ${blocksCountLabel(w.ids.length)} z szablonu „${weekdayName}”`, {
      duration: 6000,
      action: {
        label: "Cofnij",
        onClick: () =>
          void Promise.all(
            w.ids.map((id) => changeOccurrence({ blockId: id, date: today, scope: "this", delete: true, discard: true }).catch(() => null)),
          ).then((wyniki) => {
            if (wyniki.some((x) => !x?.ok)) toast.error(BLAD_ZAPISU);
            router.refresh();
          }),
      },
    });
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="flex w-[480px] flex-col gap-2.5 p-6 sm:max-w-[480px]">
        <DialogTitle className="text-lg leading-6 font-medium tracking-[-.01em]">{`Szablon „${weekdayName}”`}</DialogTitle>
        <DialogPrimitive.Description className="m-0 mb-1.5 text-sm text-[#6b6b73]">
          {`${blocksCountLabel(items.length)} jak w ${ZESZLY[weekdayOf(today) - 1]}. Wybierz, które wstawić.`}
        </DialogPrimitive.Description>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((i) => {
            const id = i.blockId + i.date;
            const on = wybrane.includes(id);
            return (
              <li key={id} className="flex items-center gap-2.5 text-sm">
                <button
                  type="button"
                  className={CK}
                  aria-pressed={on}
                  aria-label={`${on ? "Odznacz" : "Zaznacz"}: ${i.title}`}
                  onClick={() => setWybrane(on ? wybrane.filter((x) => x !== id) : [...wybrane, id])}
                >
                  <Check size={14} aria-hidden="true" />
                </button>
                <span className="w-[92px] font-mono text-[12.5px] text-[#52525b] tabular-nums">
                  {godz(i.startMin)}–{godz(i.startMin + i.durationMin)}
                </span>
                <i aria-hidden="true" className="size-2 flex-none rounded-[3px]" style={{ background: kolor(i.categoryId) }} />
                <span className="truncate">{i.title}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Anuluj
          </Button>
          <Button onClick={() => void wstaw()} disabled={n === 0 || zajete}>
            {`Wstaw (${n})`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
