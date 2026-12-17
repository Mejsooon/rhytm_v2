"use client";

// Okno szukania wg CMPanelCmd: nad bieżącym ekranem, Ctrl K / ⌘K, strzałki i Enter.
// Puste pole = dzisiejszy kontekst (loadSearchContext), fraza 2+ znaków = searchAll; „Szybkie akcje” zawsze.
import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Dialog } from "radix-ui";

import { Kbd } from "@/components/controls";
import { hrefAllowed, MODULE_KEYS, type AccountModule } from "@/features/modules/model";
import { quickHref, type QuickAction } from "@/features/today/quick-request";
import { cn } from "@/lib/utils";
import { searchAll, type SearchGroup } from "./actions";
import { loadSearchContext, type ContextGroup } from "./context-actions";
import { OPEN_SEARCH_EVENT } from "./open-search";

const MIN_ZNAKOW = 2;
const OPOZNIENIE_MS = 250;
const KBD = "h-4 rounded-[4px] px-[5px] font-mono text-[11px] font-normal";

type Zakres = "act" | ContextGroup["scope"];
type Pozycja = {
  zakres: Zakres;
  title: string;
  meta: string;
  href?: string;
  // Okno na Dziś (quickHref) albo zdarzenie okna (np. rhytm:new-page)
  akcja?: QuickAction;
  zdarzenie?: string;
};

const ZAKRESY: [string, string][] = [
  ["all", "Wszystko"],
  ["cal", "Kalendarz"],
  ["sport", "Sport"],
  ["hab", "Nawyki"],
  ["learn", "Nauka"],
  ["proj", "Projekty"],
  ["travel", "Podróże"],
  ["food", "Odżywianie"],
  ["mod", "Moduły"],
  ["page", "Strony"],
];
// Zakres modułu, którego nie ma na koncie, znika z okna
const MODUL_ZAKRESU: Record<string, AccountModule> = { learn: "nauka", proj: "projekty", travel: "podroze", food: "odzywianie" };
// Nazwa grupy, znak i kolory ikony wg CMPanelCmd
const GRUPY: Record<Zakres, [string, string, string]> = {
  act: ["Szybkie akcje", "+", "bg-[#f6e7a6] text-[#3d3206]"],
  cal: ["Kalendarz", "▦", "bg-[#eef2fd] text-[#2643a8]"],
  sport: ["Sport", "S", "bg-[#fff1e8] text-[#9a3412]"],
  hab: ["Nawyki", "✓", "bg-[#ecf5ee] text-[#2f5239]"],
  learn: ["Nauka", "N", "bg-[#fdf6dc] text-[#7a5a06]"],
  proj: ["Projekty", "P", "bg-[#f4f4f5] text-[#3f3f46]"],
  travel: ["Podróże", "✈", "bg-[#fdf2f8] text-[#be185d]"],
  food: ["Odżywianie", "O", "bg-[#fff1e8] text-[#9a3412]"],
  mod: ["Moduły", "", "bg-[#f3effe] text-[#5b21b6]"],
  page: ["Strony", "", "bg-[#f3effe] text-[#5b21b6]"],
};
// Grupy searchAll → zakresy okna
const ZAKRES_WYNIKU: Record<SearchGroup["title"], Zakres> = {
  Kalendarz: "cal",
  Sport: "sport",
  "Nawyki i sen": "hab",
  Nauka: "learn",
  Projekty: "proj",
  Podróże: "travel",
  Odżywianie: "food",
  Moduły: "mod",
  Strony: "page",
  "Wiersze stron": "page",
};

function akcje(): Pozycja[] {
  const dzis = new Date();
  const wczoraj = new Date(dzis.getTime() - 86_400_000);
  return [
    { zakres: "act", title: "Dodaj blok", meta: "w kalendarzu, dziś albo na wybrany dzień", akcja: "blok" },
    { zakres: "act", title: "Zapisz bieg", meta: "dystans, czas, tempo", href: "/sport?nowy=bieg" },
    { zakres: "act", title: "Zapisz trening na siłowni", meta: "z szablonu albo od zera", akcja: "trening" },
    {
      zakres: "act",
      title: "Zapisz sen",
      meta: `noc z ${wczoraj.getDate()} na ${dzis.getDate()}.${String(dzis.getMonth() + 1).padStart(2, "0")}`,
      href: "/nawyki?nowy=sen",
    },
    { zakres: "act", title: "Dodaj posiłek", meta: "przepis albo produkt na dziś", href: "/odzywianie?dodaj=1" },
    { zakres: "act", title: "Nowy wyjazd", meta: "termin, budżet i lista do spakowania", href: "/podroze?nowy=1" },
    { zakres: "act", title: "Szybkie dodawanie", meta: "bieg, blok, sen… jednym zdaniem", zdarzenie: "rhytm:quick-add" },
    { zakres: "act", title: "Nowy nawyk", meta: "harmonogram i przypomnienie", akcja: "nawyk" },
    { zakres: "act", title: "Nowa strona", meta: "pusta kartka z tekstem, listami i bazami danych", zdarzenie: "rhytm:new-page" },
  ];
}

// `modules`: moduły na koncie; akcji z pozostałych nie pokazujemy
export function CommandMenu({ modules = MODULE_KEYS }: { modules?: AccountModule[] }) {
  const [otwarte, setOtwarte] = React.useState(false);
  // Zakres przy otwarciu: openSearch("cal") z „Szukaj w kalendarzu”, Ctrl K zawsze „Wszystko”
  const [zakresStartowy, setZakresStartowy] = React.useState("all");
  const sciezka = usePathname();

  React.useEffect(() => {
    function klawisz(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setZakresStartowy("all");
        setOtwarte((o) => !o);
      }
    }
    const otworz = (e: Event) => {
      e.preventDefault();
      const zakres: unknown = (e as CustomEvent<{ zakres?: unknown } | null>).detail?.zakres;
      setZakresStartowy(typeof zakres === "string" && ZAKRESY.some(([k]) => k === zakres) ? zakres : "all");
      setOtwarte(true);
    };
    window.addEventListener("keydown", klawisz);
    window.addEventListener(OPEN_SEARCH_EVENT, otworz);
    return () => {
      window.removeEventListener("keydown", klawisz);
      window.removeEventListener(OPEN_SEARCH_EVENT, otworz);
    };
  }, []);

  // Zmiana ekranu (np. „wstecz”) zamyka okno
  const [dla, setDla] = React.useState(sciezka);
  if (dla !== sciezka) {
    setDla(sciezka);
    setOtwarte(false);
  }

  return (
    <Dialog.Root open={otwarte} onOpenChange={setOtwarte}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          className="fixed top-[110px] left-1/2 z-50 flex max-h-[calc(100vh-140px)] w-[min(640px,calc(100%-32px))] -translate-x-1/2 flex-col overflow-hidden rounded-[10px] border border-black/[.07] bg-white bg-clip-padding text-sm text-foreground shadow-lg outline-none"
        >
          <Dialog.Title className="sr-only">Szukaj</Dialog.Title>
          {/* Zawartość montuje się przy otwarciu: każde otwarcie zaczyna od pustego pola i świeżego kontekstu */}
          <Wyniki modules={modules} zakresStartowy={zakresStartowy} zamknij={() => setOtwarte(false)} />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

function Wyniki({ modules, zakresStartowy, zamknij }: { modules: AccountModule[]; zakresStartowy: string; zamknij: () => void }) {
  const router = useRouter();
  const listaId = React.useId();
  const [fraza, setFraza] = React.useState("");
  // Wynik razem z frazą, dla której powstał (stary wynik nie udaje nowego)
  const [wynik, setWynik] = React.useState<{ fraza: string; grupy: SearchGroup[]; blad?: boolean } | null>(null);
  // Błąd kontekstu = brak kontekstu; akcje działają dalej
  const [kontekst, setKontekst] = React.useState<ContextGroup[]>([]);
  const [wybrany, setWybrany] = React.useState(0);
  const [zakres, setZakres] = React.useState(zakresStartowy);
  const [stale] = React.useState(() => akcje().filter((a) => !a.href || hrefAllowed(a.href, modules)));
  const ostatniaFraza = React.useRef("");

  const przyciete = fraza.trim();
  const male = przyciete.toLowerCase();
  const aktualny = wynik?.fraza === przyciete ? wynik : null;

  React.useEffect(() => {
    let zywy = true;
    loadSearchContext()
      .then((o) => zywy && o.ok && setKontekst(o.groups))
      .catch(() => {});
    return () => {
      zywy = false;
    };
  }, []);

  React.useEffect(() => {
    ostatniaFraza.current = przyciete;
    if (przyciete.length < MIN_ZNAKOW) return;
    const timer = window.setTimeout(async () => {
      const odpowiedz = await searchAll(przyciete).catch(() => null);
      // Odpowiedź na nieaktualną frazę wyrzucamy
      if (ostatniaFraza.current !== przyciete) return;
      setWynik({ fraza: przyciete, grupy: odpowiedz?.ok ? odpowiedz.groups : [], blad: !odpowiedz?.ok });
    }, OPOZNIENIE_MS);
    return () => window.clearTimeout(timer);
  }, [przyciete]);

  const pasuje = (p: Pozycja) => `${p.title} ${p.meta}`.toLowerCase().includes(male);
  // Fraza 2+ znaków: wyniki serwera; krótsza: kontekst dnia zawężony frazą
  const dane: Pozycja[] =
    przyciete.length >= MIN_ZNAKOW
      ? (aktualny?.grupy ?? []).flatMap((g) => g.items.map((it) => ({ ...it, zakres: ZAKRES_WYNIKU[g.title] })))
      : kontekst.flatMap((g) => g.items.map((it) => ({ ...it, zakres: g.scope }))).filter(pasuje);
  // Kolejność grup jak w makiecie: akcje, Kalendarz, Sport, Nawyki, Nauka, Projekty, Podróże, Odżywianie, Moduły, Strony
  const wszystkie: Pozycja[] = [
    ...stale.filter(pasuje),
    ...(["cal", "sport", "hab", "learn", "proj", "travel", "food", "mod", "page"] as const).flatMap((z) => dane.filter((p) => p.zakres === z)),
  ];
  const wZakresie = (klucz: string) =>
    wszystkie.filter((p) => klucz === "all" || p.zakres === klucz || p.zakres === "act");
  const pozycje = wZakresie(zakres);
  const sel = Math.min(wybrany, Math.max(pozycje.length - 1, 0));
  // Czekamy na serwer: Enter nie może otworzyć akcji, zanim przyjdą wyniki
  const czeka = przyciete.length >= MIN_ZNAKOW && !aktualny;
  const pusto = przyciete !== "" && !czeka && pozycje.length === 0;

  function otworz(p: Pozycja) {
    zamknij();
    if (p.akcja) router.push(quickHref(p.akcja));
    else if (p.zdarzenie) window.dispatchEvent(new CustomEvent(p.zdarzenie, { detail: {} }));
    else if (p.href) router.push(p.href);
  }

  function naKlawisz(e: React.KeyboardEvent) {
    const n = pozycje.length;
    // Brak wyników: Enter jak przycisk „Szybkiego dodawania” (z wpisaną frazą)
    if (n === 0 && e.key === "Enter" && pusto) {
      e.preventDefault();
      zamknij();
      window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: przyciete } }));
    }
    if (n === 0) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const nowy = (sel + (e.key === "ArrowDown" ? 1 : n - 1)) % n;
      setWybrany(nowy);
      document.getElementById(`${listaId}-${nowy}`)?.scrollIntoView?.({ block: "nearest" });
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!czeka) otworz(pozycje[sel]);
    }
  }

  const liczbyGrup = new Map<Zakres, number>();
  for (const p of pozycje) liczbyGrup.set(p.zakres, (liczbyGrup.get(p.zakres) ?? 0) + 1);

  return (
    <>
      <div className="flex flex-none items-center gap-2.5 border-b border-black/[.07] px-4 py-3.5">
        <Search size={18} aria-hidden="true" className="flex-none text-[#52525b]" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listaId}
          aria-activedescendant={pozycje.length > 0 ? `${listaId}-${sel}` : undefined}
          aria-label="Szukaj w Rhytm"
          value={fraza}
          maxLength={80}
          onChange={(e) => {
            setFraza(e.target.value);
            setWybrany(0);
          }}
          onKeyDown={naKlawisz}
          placeholder="Szukaj bloków, treningów, modułów albo wpisz akcję…"
          className="min-w-0 flex-1 border-0 bg-transparent p-0 text-base leading-6 text-foreground outline-none placeholder:text-faint-foreground"
        />
        <Kbd className={KBD}>esc</Kbd>
      </div>
      <div role="group" aria-label="Zakres" className="flex flex-none flex-wrap gap-1.5 px-3 pt-2.5 pb-1">
        {ZAKRESY.filter(([klucz]) => !MODUL_ZAKRESU[klucz] || modules.includes(MODUL_ZAKRESU[klucz])).map(([klucz, nazwa]) => {
          // Licznik jak w makiecie: pozycje samego zakresu („Wszystko” razem z akcjami)
          const licznik = klucz === "all" ? wszystkie.length : wszystkie.filter((p) => p.zakres === klucz).length;
          const wlaczony = klucz === zakres;
          return (
            <button
              key={klucz}
              type="button"
              aria-pressed={wlaczony}
              // Pole zostaje aktywne, żeby strzałki i Enter działały po zmianie zakresu
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setZakres(klucz);
                setWybrany(0);
              }}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium",
                wlaczony ? "border-[#18181b] bg-[#18181b] text-white" : "border-black/10 bg-white text-[#3f3f46]",
              )}
            >
              {nazwa}
              <span className={cn("tabular-nums", wlaczony ? "text-[#d4d4d8]" : "text-muted-foreground")}>{licznik}</span>
            </button>
          );
        })}
      </div>
      {/* Komunikaty poza listą: listbox zawiera tylko opcje */}
      {aktualny?.blad && <p className="m-0 px-2 py-3 text-center text-muted-foreground">Nie udało się wyszukać</p>}
      {pusto && !aktualny?.blad && (
        <div className="flex flex-col items-center gap-1 px-5 py-9 text-center">
          <b className="font-medium">Brak wyników dla „{przyciete}”</b>
          <span className="text-[13px] leading-[18px] text-[#52525b]">
            Spróbuj krótszej nazwy albo użyj{" "}
            <button
              type="button"
              onClick={() => {
                zamknij();
                window.dispatchEvent(new CustomEvent("rhytm:quick-add", { detail: { text: przyciete } }));
              }}
              className="cursor-pointer underline decoration-[#d4d4d8] underline-offset-2"
            >
              Szybkiego dodawania
            </button>{" "}
            (Ctrl ⇧ K).
          </span>
        </div>
      )}
      <div id={listaId} role="listbox" aria-label="Wyniki" aria-busy={czeka} className="max-h-[440px] min-h-0 flex-1 overflow-y-auto px-2 pt-1 pb-2">
        {pozycje.map((p, i) => {
          const [grupa, znak, kolor] = GRUPY[p.zakres];
          return (
            <React.Fragment key={`${i}|${p.zakres}|${p.title}`}>
              {pozycje[i - 1]?.zakres !== p.zakres && (
                <div role="presentation" className="flex items-center gap-1.5 px-2 pt-2.5 pb-1 font-mono text-[11px] tracking-[.07em] text-muted-foreground uppercase">
                  {grupa}
                  <span className="text-muted-foreground tabular-nums">{liczbyGrup.get(p.zakres)}</span>
                </div>
              )}
              <div
                id={`${listaId}-${i}`}
                role="option"
                aria-selected={i === sel}
                onMouseMove={() => setWybrany(i)}
                onClick={() => otworz(p)}
                className={cn("flex cursor-pointer items-center gap-3 rounded-md p-2 hover:bg-black/[.04]", i === sel && "bg-black/[.04]")}
              >
                <span aria-hidden="true" className={cn("grid size-[30px] flex-none place-items-center rounded-md text-[13px] font-bold", kolor)}>
                  {znak || Array.from(p.title)[0]?.toLocaleUpperCase("pl")}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{p.title}</span>
                  {p.meta && <span className="block truncate text-xs text-muted-foreground tabular-nums">{p.meta}</span>}
                </span>
                {i === sel && <Kbd className={KBD}>↵</Kbd>}
              </div>
            </React.Fragment>
          );
        })}
      </div>
      <div className="flex flex-none items-center gap-3.5 border-t border-black/[.07] bg-black/[.02] px-3.5 py-2.5 font-mono text-[11px] text-muted-foreground">
        <span>
          <Kbd className={cn(KBD, "mr-[3px]")}>↑</Kbd>
          <Kbd className={cn(KBD, "mr-[3px]")}>↓</Kbd> wybierz
        </span>
        <span>
          <Kbd className={cn(KBD, "mr-[3px]")}>↵</Kbd> otwórz
        </span>
        <span className="ml-auto">hasła nie są przeszukiwane</span>
      </div>
    </>
  );
}
