// „Ostatnio” na Dziś (NWToday): do 5 ostatnich wpisów (bloki, treningi, sen) z ikoną w tonie wpisu,
// tytułem, szczegółem i czasem, który minął. Wpisy liczy `recentFeed` (model.ts).
import Link from "next/link";
import { Activity, Check, Moon, X } from "lucide-react";

import type { FeedItem } from "./model";

const TON = {
  ok: "bg-success-soft text-[#15803d]",
  bad: "bg-destructive-soft text-[#b91c1c]",
  info: "bg-info-soft text-[#1d4ed8]",
  sleep: "bg-brand-soft text-brand",
};

function ikona(i: FeedItem) {
  if (i.kind === "sleep") return { ton: TON.sleep, el: <Moon size={12} strokeWidth={2.5} aria-hidden="true" /> };
  if (i.kind !== "block" || i.status === "running") return { ton: TON.info, el: <Activity size={12} strokeWidth={2.5} aria-hidden="true" /> };
  if (i.status === "skipped") return { ton: TON.bad, el: <X size={12} strokeWidth={3} aria-hidden="true" /> };
  return { ton: TON.ok, el: <Check size={12} strokeWidth={3} aria-hidden="true" /> };
}

export function RecentCard({ items }: { items: FeedItem[] }) {
  return (
    <section aria-labelledby="ostatnio" className="min-w-0 rounded-lg border border-border bg-white">
      <div className="flex items-center justify-between gap-3 px-5 pt-4">
        <h2 id="ostatnio" className="m-0 text-[15px] font-semibold">Ostatnio</h2>
        <Link href="/powiadomienia" className="text-sm text-[#52525b] no-underline hover:text-foreground hover:underline">
          Wszystko
        </Link>
      </div>
      {items.length === 0 ? (
        <div className="px-5 pt-4 pb-5">
          <b className="font-medium">Nic się jeszcze nie wydarzyło</b>
          <p className="m-0 mt-1 text-muted-foreground">Tu zobaczysz zakończone bloki, treningi i wpisy snu.</p>
        </div>
      ) : (
        <ul className="m-0 list-none px-5 pt-2 pb-3">
          {items.map((i) => {
            const { ton, el } = ikona(i);
            return (
              <li key={i.key} className="flex gap-3 border-b border-black/[.06] py-2.5 last:border-b-0">
                <span className={`mt-px grid size-5 flex-none place-items-center rounded-full ${ton}`}>{el}</span>
                <div className="min-w-0 flex-1">
                  <div className="flex justify-between gap-2">
                    <b className="truncate font-medium">{i.title}</b>
                    <span className="flex-none text-xs text-muted-foreground tabular-nums">{i.when}</span>
                  </div>
                  <div className="text-[13px] text-muted-foreground">{i.detail}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
