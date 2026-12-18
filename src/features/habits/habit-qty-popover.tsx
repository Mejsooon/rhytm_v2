"use client";

import { useState } from "react";

import { ActionPopover, Button } from "@/components/controls";

// 0.5 → "0,5"
export const formatQty = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");

export function HabitQtyPopover({
  habit,
  qty,
  done,
  trigger,
  align = "end",
  onSave,
}: {
  habit: { name: string; goalQty: number; goalUnit: string };
  // 0 on a checked day = just the goal
  qty: number;
  done: boolean;
  trigger: React.ReactNode;
  align?: "start" | "end";
  // The screen saves (the result shows at once), the popover only returns the amount
  onSave: (qty: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const start = formatQty(done && qty === 0 ? habit.goalQty : qty);
  // A quarter of the goal (2 l → 0.5; 20 min → 5)
  const step = Math.max(0.01, Math.round((habit.goalQty / 4) * 100) / 100);
  const amount = Number(text.replace(",", "."));
  const valid = text.trim() !== "" && Number.isFinite(amount) && amount >= 0;

  function save(value: number) {
    onSave(value);
    setOpen(false);
  }

  const changeBy = (delta: number) =>
    setText(formatQty(Math.max(0, (valid ? amount : 0) + delta)));

  return (
    <ActionPopover
      open={open}
      onOpenChange={(open) => {
        setOpen(open);
        if (open) setText(start);
      }}
      align={align}
      width={220}
      ariaLabel={`Ilość: ${habit.name}`}
      trigger={trigger}
    >
      <form
        className="flex flex-col gap-2.5"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          if (done && formatQty(amount) === start) setOpen(false);
          else save(amount);
        }}
      >
        <span className="text-xs text-muted-foreground">
          {`Cel: ${formatQty(habit.goalQty)} ${habit.goalUnit}`}
        </span>
        <div className="flex items-center gap-1.5">
          <Button type="button" icon aria-label="Mniej" onClick={() => changeBy(-step)}>
            −
          </Button>
          <input
            inputMode="decimal"
            aria-label="Zrobiona ilość"
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="h-8 min-w-0 flex-1 rounded-md border border-field-border bg-white px-2 text-center text-sm tabular-nums outline-none focus-visible:shadow-focus"
          />
          <Button type="button" icon aria-label="Więcej" onClick={() => changeBy(step)}>
            +
          </Button>
        </div>
        <div className="flex justify-between gap-2">
          <Button type="button" size="sm" onClick={() => save(habit.goalQty)}>
            Cały cel
          </Button>
          <Button type="submit" size="sm" variant="primary" disabled={!valid}>
            Zapisz
          </Button>
        </div>
      </form>
    </ActionPopover>
  );
}
