"use client";

import { useLayoutEffect, useState, type Ref } from "react";
import Link from "next/link";
import { Flag, MessageCircle, Plus, Search } from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { groupConversations, type ChatClock } from "./conversation-groups";
import type { ConversationSummary } from "./load-conversations";
import { returnText } from "./returns/return-dates";
import { SOURCE_ICONS } from "./source-icons";
import { SOURCES, type SourceKey } from "./sources";

function SourceTile({ source }: { source: SourceKey | undefined }) {
  const Icon = source ? SOURCE_ICONS[source] : MessageCircle;
  const color = source ? SOURCES[source].color : null;
  return (
    <span
      aria-hidden="true"
      className="mt-px grid size-[30px] flex-none place-items-center rounded-[7px]"
      style={color ? { color, background: `color-mix(in srgb, ${color} 14%, #fff)` } : { color: "#6b6b73", background: "#f0f0ee" }}
    >
      <Icon size={15} />
    </span>
  );
}

export function ConversationList({
  entries,
  openId,
  clock,
  showReturns,
  newRef,
  onNew,
  onOpen,
}: {
  entries: ConversationSummary[];
  openId: string | null;
  clock: ChatClock;
  showReturns: boolean;
  newRef: Ref<HTMLButtonElement>;
  onNew: () => void;
  onOpen: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  // Next keeps the left screen in <Activity>; coming back starts with the whole list
  useLayoutEffect(() => () => setQuery(""), []);
  const groups = groupConversations(entries, clock, query);

  return (
    <aside aria-label="Rozmowy" className="flex min-h-0 flex-col border-r border-border bg-[#fafaf9]">
      <div className="flex flex-col gap-2 px-3 pt-3.5 pb-1.5">
        <Button ref={newRef} type="button" onClick={onNew} className="w-full gap-1.5">
          <Plus aria-hidden="true" />
          Nowa rozmowa
        </Button>
        <label className="flex h-[34px] items-center gap-2 rounded-md border border-input bg-white px-2.5 text-muted-foreground focus-within:border-brand focus-within:ring-1 focus-within:ring-brand">
          <Search size={15} aria-hidden="true" className="flex-none" />
          <input
            type="text"
            aria-label="Szukaj w rozmowach"
            placeholder="Szukaj w rozmowach"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="min-w-0 flex-1 border-0 bg-transparent p-0 text-[13.5px] text-foreground outline-none placeholder:text-muted-foreground"
          />
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto px-2 pb-3">
        {groups.map(({ title, items }) => (
          <section key={title} aria-label={title}>
            <h2 className="kk m-0 flex justify-between leading-5 px-2.5 pt-3.5 pb-1.5 font-normal">
              <span>{title}</span>
              <span>{items.length}</span>
            </h2>
            {items.map(({ entry, when }) => {
              const current = entry.id === openId;
              const isNew = entry.isNew && !current;
              const returns = showReturns && entry.returnsOn ? returnText(entry.returnsOn).toLowerCase() : null;
              return (
                <Link
                  key={entry.id}
                  href={`/rozmowy/${entry.id}`}
                  prefetch={false}
                  // Opening inside the screen keeps a running answer; Ctrl+click still opens a tab
                  onClick={(e) => {
                    if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
                    e.preventDefault();
                    onOpen(entry.id);
                  }}
                  aria-current={current ? "page" : undefined}
                  aria-label={`${entry.title}, ${when}${isNew ? ", nowa odpowiedź" : ""}${returns ? `, ${returns}` : ""}`}
                  className={cn(
                    "relative mb-0.5 flex items-start gap-2.5 rounded-lg border border-transparent px-2.5 py-[9px] text-foreground no-underline transition-colors outline-none hover:border-border hover:bg-white focus-visible:shadow-focus",
                    current &&
                      "border-input bg-white shadow-[0_1px_2px_rgba(0,0,0,.06)] hover:border-input before:absolute before:top-2.5 before:bottom-2.5 before:-left-[9px] before:w-[3px] before:rounded-r-[2px] before:bg-brand before:content-['']",
                  )}
                >
                  <SourceTile source={entry.sources[0]} />
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="flex items-baseline gap-2">
                      <span className={cn("min-w-0 flex-1 truncate text-[13.5px] leading-[19px]", isNew ? "font-semibold" : "font-medium")}>{entry.title}</span>
                      <time dateTime={entry.lastMessageAt} className="flex-none font-mono text-[11px] text-muted-foreground">
                        {when}
                      </time>
                    </span>
                    <span className={cn("line-clamp-2 text-[12.5px] leading-[17px]", isNew ? "text-[#3f3f46]" : "text-muted-foreground")}>{entry.preview}</span>
                    {(isNew || returns) && (
                      <span className="mt-1 flex flex-wrap gap-1.5 text-[11.5px] leading-none font-medium">
                        {isNew && (
                          <span className="inline-flex h-5 items-center gap-1.5 rounded-[5px] bg-primary px-[7px] text-white">
                            <i aria-hidden="true" className="size-1.5 rounded-full bg-[#7fbf94]" />
                            Nowa odpowiedź
                          </span>
                        )}
                        {returns && (
                          <span className="inline-flex h-5 items-center gap-[5px] rounded-[5px] bg-[#eef4ef] px-1.5 whitespace-nowrap text-[#2f5239]">
                            <Flag size={12} aria-hidden="true" />
                            {returns}
                          </span>
                        )}
                      </span>
                    )}
                  </span>
                </Link>
              );
            })}
          </section>
        ))}
        {/* Always in the document, so that a screen reader notices the change */}
        <div role="status">
          {groups.length === 0 && <p className="mx-0 my-3.5 px-2.5 py-4 text-[13px] text-muted-foreground">{entries.length === 0 ? "Tu pojawią się Twoje rozmowy." : `Brak rozmów z „${query.trim()}”.`}</p>}
        </div>
      </div>
    </aside>
  );
}
