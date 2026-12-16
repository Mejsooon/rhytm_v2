"use client";

// Dzwonek i centrum powiadomień wg S2Notifications (w górnym pasku ekranu).
import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, Bell, CalendarDays, CreditCard, Folder, ListChecks, Moon, Plane, Sun, Trophy, Utensils, Wallet } from "lucide-react";
import { toast } from "sonner";

import { ActionPopover, Button } from "@/components/controls";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { todayIso } from "@/components/controls/calendar-math";
import { useInShell } from "@/components/shell/sidebar-state";
import { cn } from "@/lib/utils";
import { markRead } from "./inbox-actions";

export type InboxItem = {
  id: string;
  kind: keyof typeof IKONY;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  read: boolean;
};

export type Inbox = { items: InboxItem[]; timeZone: string };

// null = nie udało się wczytać (także przekierowanie do logowania zamiast JSON)
const loadInbox = (): Promise<Inbox | null> =>
  fetch("/api/powiadomienia")
    .then((r) => (r.ok ? (r.json() as Promise<Inbox>) : null))
    .catch(() => null);

// Kolory ikon wg CMPanelNotif (tło + znak); seria to wpis typu habit
const NIEBIESKI = "bg-[#eef2fd] text-[#2643a8]";
const FIOLETOWY = "bg-[#f3effe] text-[#5b21b6]";
const POMARANCZOWY = "bg-[#fff1e8] text-[#9a3412]";
const ZIELONY = "bg-[#ecf5ee] text-[#2f5239]";
const ZOLTY = "bg-[#fdf4d7] text-[#7a5a06]";
export const IKONY = {
  block: { Ikona: CalendarDays, klasa: NIEBIESKI },
  habit: { Ikona: ListChecks, klasa: ZIELONY },
  renewal: { Ikona: CreditCard, klasa: FIOLETOWY },
  sport: { Ikona: Activity, klasa: POMARANCZOWY },
  renewed: { Ikona: CreditCard, klasa: FIOLETOWY },
  record: { Ikona: Trophy, klasa: ZOLTY },
  streak: { Ikona: ListChecks, klasa: ZIELONY },
  today: { Ikona: Sun, klasa: ZOLTY },
  summary: { Ikona: Moon, klasa: NIEBIESKI },
  ask: { Ikona: CalendarDays, klasa: NIEBIESKI },
  week: { Ikona: Activity, klasa: POMARANCZOWY },
  limit: { Ikona: Wallet, klasa: ZOLTY },
  risk: { Ikona: Folder, klasa: POMARANCZOWY },
  meal: { Ikona: Utensils, klasa: POMARANCZOWY },
  flight: { Ikona: Plane, klasa: FIOLETOWY },
  checkin: { Ikona: Plane, klasa: FIOLETOWY },
  payment: { Ikona: CreditCard, klasa: FIOLETOWY },
  bedtime: { Ikona: Moon, klasa: ZIELONY },
};
// Rodzaj spoza listy (przyszły) dostaje dzwonek zamiast wyjątku
const ikonaRodzaju = (kind: string) =>
  Object.hasOwn(IKONY, kind) ? IKONY[kind as InboxItem["kind"]] : { Ikona: Bell, klasa: "bg-black/[.04] text-foreground" };

// Dane centrum powiadomień dla dzwonka
function useInbox() {
  const router = useRouter();
  const [dane, setDane] = React.useState<Inbox | null>(null);
  const [blad, setBlad] = React.useState(false);
  const wczytaj = React.useCallback(async () => {
    const wynik = await loadInbox();
    setBlad(!wynik);
    if (wynik) setDane(wynik);
  }, []);

  // Przy wejściu i po powrocie do karty przeglądarki (kropka na dzwonku)
  React.useEffect(() => {
    const odswiez = () => {
      if (document.visibilityState === "visible") void wczytaj();
    };
    odswiez();
    document.addEventListener("visibilitychange", odswiez);
    return () => document.removeEventListener("visibilitychange", odswiez);
  }, [wczytaj]);

  const wszystkie = dane?.items ?? [];
  const nieprzeczytane = wszystkie.filter((w) => !w.read);
  const strefa = dane?.timeZone ?? "Europe/Warsaw";

  const dzien = (iso: string) =>
    new Intl.DateTimeFormat("en-CA", { timeZone: strefa, year: "numeric", month: "2-digit", day: "2-digit" }).format(
      new Date(iso),
    );
  const dzis = todayIso(strefa);
  const kiedy = (iso: string) => {
    const dni = Math.round((Date.parse(dzis) - Date.parse(dzien(iso))) / 86_400_000);
    const format: Intl.DateTimeFormatOptions =
      dni === 0 ? { hour: "2-digit", minute: "2-digit" } : dni < 7 ? { weekday: "short" } : { day: "2-digit", month: "2-digit" };
    return new Intl.DateTimeFormat("pl-PL", { timeZone: strefa, ...format }).format(new Date(iso));
  };
  const grupy = (tylkoNowe: boolean) => {
    const widoczne = tylkoNowe ? nieprzeczytane : wszystkie;
    return [
      ["Dziś", widoczne.filter((w) => dzien(w.createdAt) === dzis)] as const,
      ["Wcześniej", widoczne.filter((w) => dzien(w.createdAt) !== dzis)] as const,
    ].filter(([, lista]) => lista.length > 0);
  };

  // Od razu na ekranie; przy błędzie wracamy do stanu z serwera
  async function oznacz(ids: string[]) {
    if (ids.length === 0) return;
    setDane((d) => d && { ...d, items: d.items.map((w) => (ids.includes(w.id) ? { ...w, read: true } : w)) });
    const wynik = await markRead(ids).catch(() => null);
    if (wynik?.ok) return;
    toast.error("Nie udało się zapisać. Spróbuj ponownie.");
    await wczytaj();
  }

  function otworz(w: InboxItem) {
    if (!w.read) void oznacz([w.id]);
    // Tylko adresy wewnętrzne aplikacji
    if (w.url.startsWith("/") && !w.url.startsWith("//")) router.push(w.url);
  }

  return { dane, blad, wczytaj, wszystkie, nieprzeczytane, grupy, kiedy, oznacz, otworz };
}

// Poza powłoką aplikacji (gość na 404) nie ma sesji, więc dzwonek się nie pokazuje i nie pyta serwera
export function NotificationBell() {
  return useInShell() ? <DzwonekPowloki /> : null;
}

function DzwonekPowloki() {
  const { dane, blad, wczytaj, wszystkie, nieprzeczytane, grupy: pogrupuj, kiedy, oznacz, otworz: idz } = useInbox();
  const [otwarte, setOtwarte] = React.useState(false);
  const [tylkoNowe, setTylkoNowe] = React.useState(false);
  const grupy = pogrupuj(tylkoNowe);

  function otworz(w: InboxItem) {
    setOtwarte(false);
    idz(w);
  }

  const ile = nieprzeczytane.length;
  const nazwa = ile > 0 ? `Powiadomienia, ${ile} nieprzeczytane` : "Powiadomienia";

  return (
    <ActionPopover
      open={otwarte}
      onOpenChange={(o) => {
        setOtwarte(o);
        if (o) void wczytaj();
      }}
      width={410}
      ariaLabel="Powiadomienia"
      className="flex max-h-[min(560px,80vh)] flex-col overflow-hidden p-0"
      trigger={
        <button
          type="button"
          aria-label={nazwa}
          title="Powiadomienia"
          className={cn(
            "relative grid size-[34px] flex-none cursor-pointer place-items-center rounded-[8px] border-0 p-0 outline-none focus-visible:shadow-focus",
            otwarte
              ? "bg-black/[.06] text-foreground"
              : "bg-transparent text-muted-foreground hover:bg-black/[.04] hover:text-foreground",
          )}
        >
          <Bell size={16} aria-hidden="true" />
          {ile > 0 && (
            <span
              aria-hidden="true"
              className="absolute top-[7px] right-[8px] size-[7px] rounded-full bg-[#c2410c] shadow-[0_0_0_2px_#fff]"
            />
          )}
        </button>
      }
    >
      <header className="flex flex-none items-center justify-between gap-2 px-4 pt-3.5 pb-2">
        <h2 className="m-0 text-[15px] font-medium">Powiadomienia</h2>
        {ile > 0 && (
          <button
            type="button"
            onClick={() => void oznacz(nieprzeczytane.map((w) => w.id))}
            className="cursor-pointer border-0 bg-transparent p-0 text-[12.5px] font-medium text-muted-foreground underline decoration-[#d4d4d8] underline-offset-[3px] outline-none hover:text-foreground focus-visible:shadow-focus"
          >
            Oznacz wszystkie jako przeczytane
          </button>
        )}
      </header>
      <Tabs value={tylkoNowe ? "nowe" : "wszystkie"} onValueChange={(v) => setTylkoNowe(v === "nowe")} className="flex-none gap-0">
        <TabsList aria-label="Filtr powiadomień" className="mx-4 h-8 w-auto gap-0 overflow-hidden rounded-[6px] border border-input bg-white p-0 shadow-xs group-data-[orientation=horizontal]/tabs:h-8">
          {[
            ["wszystkie", "Wszystkie"],
            ["nowe", "Nieprzeczytane"],
          ].map(([wartosc, etykieta]) => (
            <TabsTrigger
              key={wartosc}
              value={wartosc}
              className="h-8 rounded-none border-0 border-l border-input px-3 text-sm text-muted-foreground first:border-l-0 data-[state=active]:bg-black/[.06] data-[state=active]:text-foreground data-[state=active]:shadow-none dark:data-[state=active]:bg-black/[.06]"
            >
              {etykieta}
              {wartosc === "nowe" && ile > 0 && (
                <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-[4px] bg-foreground px-1.5 font-mono text-[11px] font-medium text-white tabular-nums">
                  {ile}
                </span>
              )}
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>
      <div className="min-h-0 flex-1 overflow-y-auto px-2 pt-1.5 pb-2">
        {grupy.map(([grupa, lista]) => (
          <React.Fragment key={grupa}>
            <div className="px-2 pt-2.5 pb-1 font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase">{grupa}</div>
            {lista.map((w) => {
              const { Ikona, klasa } = ikonaRodzaju(w.kind);
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => otworz(w)}
                  className={cn(
                    "flex w-full cursor-pointer items-center gap-3 rounded-[6px] border-0 py-2.5 pr-2.5 pl-2 text-left text-sm text-foreground outline-none hover:bg-black/[.04] focus-visible:bg-black/[.04]",
                    w.read ? "bg-transparent" : "bg-[rgba(208,104,42,.04)]",
                  )}
                >
                  <span aria-hidden="true" className={cn("grid size-8 flex-none place-items-center rounded-[6px]", klasa)}>
                    <Ikona size={16} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn("block", w.read ? "font-medium text-[#3f3f46]" : "font-semibold")}>{w.title}</span>
                    <span className="mt-px block text-xs leading-4 text-muted-foreground">{w.body}</span>
                  </span>
                  <span className="flex flex-none items-center gap-2">
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">{kiedy(w.createdAt)}</span>
                    {/* Kropka zajmuje miejsce także po przeczytaniu, żeby godziny się nie przesuwały */}
                    {w.read ? (
                      <span aria-hidden="true" className="size-2" />
                    ) : (
                      <span role="img" aria-label="nieprzeczytane" className="size-2 rounded-[2px] bg-[#d0682a]" />
                    )}
                  </span>
                </button>
              );
            })}
          </React.Fragment>
        ))}
        {grupy.length === 0 &&
          (dane ? (
            <div className="flex flex-col items-center gap-1 px-7 pt-10 pb-11 text-center">
              <span aria-hidden="true" className="grid size-11 place-items-center rounded-[8px] bg-black/[.04] text-muted-foreground">
                <Bell size={20} />
              </span>
              <b className="mt-2 text-[15px] font-semibold">
                {wszystkie.length > 0 ? "Wszystko przeczytane" : "Nie masz jeszcze powiadomień"}
              </b>
              <span className="text-[13px] leading-[18px] text-muted-foreground">
                {wszystkie.length > 0
                  ? "Nowe przypomnienia o blokach, nawykach i odnowieniach pojawią się tutaj."
                  : "Tu zobaczysz przypomnienia o blokach, nawykach, odnowieniach subskrypcji i nowe rekordy."}
              </span>
            </div>
          ) : (
            <p className="m-0 px-4 py-6 text-center text-muted-foreground">
              {blad ? "Nie udało się wczytać powiadomień." : "Wczytywanie…"}
            </p>
          ))}
      </div>
      <footer className="flex flex-none items-center justify-between gap-2 border-t border-border bg-black/[.02] py-2 pr-2 pl-4">
        <span className="text-xs text-muted-foreground">Starsze niż 30 dni znikają same.</span>
        <Button asChild variant="ghost" size="xs">
          <Link href="/ustawienia/powiadomienia" onClick={() => setOtwarte(false)}>
            Ustawienia powiadomień
          </Link>
        </Button>
      </footer>
    </ActionPopover>
  );
}
