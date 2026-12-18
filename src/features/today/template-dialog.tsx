"use client";

// Blocks from the same weekday 7 days earlier, all selected by default. Inserting creates one-off blocks today
// (insertFromTemplate), and "Cofnij" in the toast deletes them.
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

const SAVE_ERROR = "Nie udało się zapisać. Spróbuj ponownie.";
const LAST_WEEKDAYS = ["zeszły poniedziałek", "zeszły wtorek", "zeszłą środę", "zeszły czwartek", "zeszły piątek", "zeszłą sobotę", "zeszłą niedzielę"];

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
  const [selected, setSelected] = useState<string[]>(() => items.map((i) => i.blockId + i.date));
  const [submitting, setSubmitting] = useState(false);
  const time = (min: number) => formatClockTime(Math.floor(min / 60) % 24, min % 60, clock);
  const colorOf = (categoryId: string | null) => {
    const category = categories.find((c) => c.id === categoryId);
    return category ? (PASTEL[category.color.toLowerCase()] ?? "#c4c4cc") : "#c4c4cc";
  };
  const n = selected.length;

  async function insert() {
    setSubmitting(true);
    const result = await insertFromTemplate({
      items: items.filter((i) => selected.includes(i.blockId + i.date)).map((i) => ({ blockId: i.blockId, date: i.date })),
    }).catch(() => null);
    setSubmitting(false);
    if (!result?.ok) {
      toast.error(result?.message ?? SAVE_ERROR);
      return;
    }
    onClose();
    toast(`Wstawiono ${blocksCountLabel(result.ids.length)} z szablonu „${weekdayName}”`, {
      duration: 6000,
      action: {
        label: "Cofnij",
        onClick: () =>
          void Promise.all(
            result.ids.map((id) => changeOccurrence({ blockId: id, date: today, scope: "this", delete: true, discard: true }).catch(() => null)),
          ).then((results) => {
            if (results.some((x) => !x?.ok)) toast.error(SAVE_ERROR);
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
          {`${blocksCountLabel(items.length)} jak w ${LAST_WEEKDAYS[weekdayOf(today) - 1]}. Wybierz, które wstawić.`}
        </DialogPrimitive.Description>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {items.map((i) => {
            const id = i.blockId + i.date;
            const on = selected.includes(id);
            return (
              <li key={id} className="flex items-center gap-2.5 text-sm">
                <button
                  type="button"
                  className={CK}
                  aria-pressed={on}
                  aria-label={`${on ? "Odznacz" : "Zaznacz"}: ${i.title}`}
                  onClick={() => setSelected(on ? selected.filter((x) => x !== id) : [...selected, id])}
                >
                  <Check size={14} aria-hidden="true" />
                </button>
                <span className="w-[92px] font-mono text-[12.5px] text-[#52525b] tabular-nums">
                  {time(i.startMin)}–{time(i.startMin + i.durationMin)}
                </span>
                <i aria-hidden="true" className="size-2 flex-none rounded-[3px]" style={{ background: colorOf(i.categoryId) }} />
                <span className="truncate">{i.title}</span>
              </li>
            );
          })}
        </ul>
        <div className="mt-2 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>
            Anuluj
          </Button>
          <Button onClick={() => void insert()} disabled={n === 0 || submitting}>
            {`Wstaw (${n})`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
