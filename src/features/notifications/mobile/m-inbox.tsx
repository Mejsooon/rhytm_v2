"use client";

// Centrum powiadomień na telefonie (CMNotifications, CMNotificationsEmpty) i dzwonek w nagłówku Dziś (CMToday).
import * as React from "react";
import Link from "next/link";
import { Bell, ChevronLeft, Settings } from "lucide-react";

import { cn } from "@/lib/utils";
import { ikonaRodzaju, useInbox } from "../inbox";

const IKONA_LINK = "grid size-11 flex-none place-items-center rounded-md text-foreground";

export function MInboxBell() {
  const { nieprzeczytane } = useInbox("telefon");
  const ile = nieprzeczytane.length;
  return (
    <Link href="/powiadomienia" aria-label={ile > 0 ? `Powiadomienia, ${ile} nieprzeczytane` : "Powiadomienia"} className={cn(IKONA_LINK, "relative hover:bg-muted")}>
      <Bell size={20} aria-hidden="true" />
      {ile > 0 && <span aria-hidden="true" className="absolute top-2.5 right-2.5 size-2 rounded-full bg-[#c2410c]" />}
    </Link>
  );
}

export function MInbox() {
  const { dane, blad, wszystkie, nieprzeczytane, grupy, kiedy, oznacz, otworz } = useInbox("strona");
  const [tylkoNowe, setTylkoNowe] = React.useState(false);
  const lista = grupy(tylkoNowe);
  const ile = nieprzeczytane.length;

  return (
    <div className="flex flex-1 flex-col">
      <header className="m-head px-2">
        <Link href="/dzis" aria-label="Wstecz" className={IKONA_LINK}>
          <ChevronLeft size={20} aria-hidden="true" />
        </Link>
        <h1 className="m-title flex-1 text-center">Powiadomienia</h1>
        <Link href="/ustawienia/powiadomienia" aria-label="Ustawienia powiadomień" className={IKONA_LINK}>
          <Settings size={20} aria-hidden="true" />
        </Link>
      </header>
      <div className="flex items-center gap-2 px-4 py-2">
        {[false, true].map((nowe) => (
          <button
            key={String(nowe)}
            type="button"
            aria-pressed={tylkoNowe === nowe}
            onClick={() => setTylkoNowe(nowe)}
            className="inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-white px-3.5 text-sm font-medium text-foreground outline-none focus-visible:shadow-focus aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-white"
          >
            {nowe ? `Nieprzeczytane ${ile}` : "Wszystkie"}
          </button>
        ))}
        <button
          type="button"
          disabled={ile === 0}
          onClick={() => void oznacz(nieprzeczytane.map((w) => w.id))}
          className="ml-auto h-11 cursor-pointer border-0 bg-transparent px-2 text-sm text-muted-foreground outline-none focus-visible:shadow-focus disabled:cursor-default disabled:opacity-50"
        >
          Odczytaj
        </button>
      </div>
      {lista.map(([grupa, wpisy]) => (
        <section key={grupa} aria-label={grupa}>
          <div className="border-y border-border bg-panel px-4 pt-3 pb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{grupa}</div>
          {wpisy.map((w) => {
            const { Ikona, klasa } = ikonaRodzaju(w.kind);
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => otworz(w)}
                className="flex w-full cursor-pointer gap-3 border-0 border-b border-solid border-border bg-transparent px-4 py-3 text-left text-sm text-foreground outline-none focus-visible:bg-panel"
              >
                <span aria-hidden="true" className={cn("grid size-9 flex-none place-items-center rounded-md", klasa)}>
                  <Ikona size={18} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={w.read ? "font-medium" : "font-semibold"}>{w.title}</span>
                  <span className="text-xs text-muted-foreground">{w.body}</span>
                </span>
                <span className="flex flex-none flex-col items-end gap-1.5">
                  <span className="text-xs text-muted-foreground tabular-nums">{kiedy(w.createdAt)}</span>
                  {!w.read && <span role="img" aria-label="nieprzeczytane" className="size-2 rounded-full bg-[#c2410c]" />}
                </span>
              </button>
            );
          })}
        </section>
      ))}
      {lista.length === 0 &&
        (dane ? (
          <div className="flex flex-col items-center gap-1 px-6 py-12 text-center">
            <b className="font-medium">{wszystkie.length > 0 ? "Wszystko przeczytane" : "Nie masz jeszcze powiadomień"}</b>
            <span className="text-xs text-muted-foreground">
              {wszystkie.length > 0 ? "Nowe przypomnienia pojawią się tutaj." : "Przypomnienia o blokach, nawykach i odnowieniach pojawią się tutaj."}
            </span>
          </div>
        ) : (
          <p className="m-0 px-4 py-6 text-center text-muted-foreground">{blad ? "Nie udało się wczytać powiadomień." : "Wczytywanie…"}</p>
        ))}
      <p className="m-0 px-4 py-6 text-center text-xs text-muted-foreground">Starsze niż 30 dni znikają same.</p>
    </div>
  );
}
