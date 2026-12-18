"use client";

import { ModuleSwitch, MoneyReadouts } from "@/features/money/readouts";
import type { Readout } from "./model";

export function LearnReadouts({ items, label }: { items: Readout[]; label: string }) {
  return (
    <div className="[&_[data-slot=progress-indicator]]:animate-[rh-fill_.8s_cubic-bezier(.16,1,.3,1)_backwards]">
      <MoneyReadouts
        label={label}
        items={items.map((r) => ({
          k: r.k,
          v: r.v,
          u: r.u,
          isName: r.name,
          isTime: /^\d+:\d\d$/.test(r.v),
          bar: r.bar ?? undefined,
          note: r.d,
          noteEnd: r.dEnd,
          noteTone: r.tone === "dn" ? "down" : (r.tone ?? undefined),
          sub: r.sub,
          tip: { rows: r.rows, note: r.note },
        }))}
      />
    </div>
  );
}

const VIEWS = [
  ["books", "Książki", "/nauka"],
  ["courses", "Kursy", "/nauka/kursy"],
] as const;

export function LearnSwitch({ active }: { active: "books" | "courses" }) {
  return <ModuleSwitch label="Widok modułu Nauka" items={VIEWS} active={active} />;
}
