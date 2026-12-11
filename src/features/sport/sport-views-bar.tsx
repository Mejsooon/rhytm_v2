"use client";

// Stopka tabeli treningów (NWSport): zakładki widoków wbudowanych i „1–16 z 16”

export type ViewTab = { id: string; name: string; count: number };

const ZAKLADKA =
  "inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border-0 bg-transparent px-2.5 text-sm font-medium whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:shadow-focus aria-pressed:bg-subtle aria-pressed:text-foreground";

export function SportViewsBar({
  tabs,
  activeId,
  visible,
  total,
  onSelect,
}: {
  tabs: ViewTab[];
  activeId: string;
  visible: number;
  total: number;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1 border-t border-border px-3 py-2">
      <div role="group" aria-label="Widoki treningów" className="flex flex-wrap items-center gap-1">
        {tabs.map((t) => (
          <button key={t.id} type="button" aria-pressed={t.id === activeId} className={ZAKLADKA} onClick={() => onSelect(t.id)}>
            {t.name}
            <span className="text-xs font-normal tabular-nums opacity-70">{t.count}</span>
          </button>
        ))}
      </div>
      <span className="ml-auto text-xs text-muted-foreground tabular-nums">{total === 0 ? "0 z 0" : `1–${visible} z ${total}`}</span>
    </div>
  );
}
