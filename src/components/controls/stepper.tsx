import { cn } from "@/lib/utils";
import { Button } from "./button";

// Licznik „−  wartość  +”: przyciski jak .btn.sm.ic (28 px) i osobne pole wartości.

export function Stepper({
  value,
  onDec,
  onInc,
  decDisabled,
  incDisabled,
  ariaLabel,
  wide = false,
  mono = !wide,
}: {
  value: string;
  onDec: () => void;
  onInc: () => void;
  decDisabled?: boolean;
  incDisabled?: boolean;
  ariaLabel: string;
  // Szeroki wariant (.igroup z CSettings): jedna ramka na pełną szerokość kolumny, 32 px, przyciski po bokach z linią.
  wide?: boolean;
  // Wartość czcionką mono (domyślnie tylko zwykły wariant)
  mono?: boolean;
}) {
  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={cn(
        "flex items-center gap-1.5",
        wide === true &&
          "h-8 w-full gap-0 overflow-hidden rounded-md border border-field-border bg-white shadow-xs",
      )}
    >
      <Button
        variant="secondary"
        size="sm"
        icon
        aria-label={`Zmniejsz ${ariaLabel}`}
        disabled={decDisabled}
        onClick={onDec}
        className={cn(
          wide === true &&
            "h-[30px] rounded-none border-0 border-r border-border shadow-none focus-visible:shadow-focus-inset",
        )}
      >
        −
      </Button>
      <span
        className={cn(
          // Czcionka mono tylko dla zwykłego wariantu (szeroki ma font-sans)
          `inline-flex h-7 min-w-16 items-center justify-center rounded-md border border-field-border bg-white px-3 ${mono ? "font-mono " : ""}text-sm text-foreground shadow-xs`,
          wide === true &&
            "h-full min-w-0 flex-1 rounded-none border-0 px-2 font-sans tabular-nums shadow-none",
        )}
      >
        {value}
      </span>
      <Button
        variant="secondary"
        size="sm"
        icon
        aria-label={`Zwiększ ${ariaLabel}`}
        disabled={incDisabled}
        onClick={onInc}
        className={cn(
          wide === true &&
            "h-[30px] rounded-none border-0 border-l border-border shadow-none focus-visible:shadow-focus-inset",
        )}
      >
        +
      </Button>
    </div>
  );
}
