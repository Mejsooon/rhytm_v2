"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Check, Flame, Plus, Search, Settings, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import type { IsoDate } from "@/components/controls/calendar-math";
import { Button, FIELD, Kbd } from "@/components/controls";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuCheckboxItem, DropdownMenuContent, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { setHabitCheck, setHabitPinned, setHabitProgress } from "@/features/habits/actions";
import type { PageSummary } from "@/features/pages/load-pages";
import { PageIcon } from "@/features/pages/page-icon";
import { PageMenu } from "@/features/pages/page-menu";
import { HelpMenu } from "@/features/help/help-menu";
import { AddModuleMenu, ModuleMenu } from "@/features/modules/module-menu";
import { MODULE_KEYS, type AccountModule } from "@/features/modules/model";
import { openSearch } from "@/features/search/open-search";
import { usePagesStore } from "@/features/pages/use-pages-store";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarSeparator,
  useSidebar,
} from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { AccountPopover, type SidebarUser } from "./account-popover";
import type { SidebarData } from "./load-sidebar";
import { NAV_MODULES } from "./nav-items";
import { SECTIONS_COOKIE, SectionList, SectionToggle } from "./sidebar-section";

// Pozycja z NWSidebar: 32 px, odstęp 10 px, promień 8 px, 14 px / 500 (nadpisuje wygląd SidebarMenuButton;
// fokus to nasz cień zamiast pierścienia shadcn)
const POZYCJA =
  "relative flex h-8 items-center gap-2.5 rounded-[6px] px-2 text-sm font-medium no-underline transition-colors outline-none focus-visible:shadow-focus focus-visible:ring-0";
// Aktywna pozycja .sb-i (Rhytm Data Design): szare tło bez ramki i zielona kreska 3 px przy krawędzi paska
// (left -8 px = wcięcie listy), ikona w kolorze brand; hover/active shadcn nie zmienia tła.
// overflow-visible: SidebarMenuButton ma overflow-hidden, które ucinało kreskę wysuniętą poza pozycję
const TLO_AKTYWNE =
  "overflow-visible bg-black/5 hover:bg-black/5 active:bg-black/5 before:absolute before:top-[7px] before:bottom-[7px] before:-left-2 before:w-[3px] before:rounded-r-[2px] before:bg-[#3f7350] before:content-['']";
const POZYCJA_AKTYWNA = `${TLO_AKTYWNE} text-foreground [&>svg]:text-[#2f5239]`;
// Nieaktywna: tekst #3f3f46, ikona #71717a, najechanie tło rgba(0,0,0,.04)
const POZYCJA_ZWYKLA = "text-[#3f3f46] hover:bg-black/[.04] hover:text-foreground [&>svg]:text-muted-foreground";
// Nagłówek grupy .sb-g z odstępem 16 px
const GRUPA = "text-xs font-medium text-muted-foreground";
// SidebarGroupLabel: bez stałej wysokości 32 px i bez chowania w trybie ikon (szyna ma osobny układ)
const GRUPA_SHADCN = "h-auto rounded-none";
// Licznik .sb-c
const LICZNIK = "ml-auto text-xs text-muted-foreground tabular-nums";

// Szyna schowanego paska (.rail z NWTable): przyciski i linki 36 px, promień 8 px
// (tryb ikon shadcn wymusza 32 px z !, więc nadpisujemy tym samym wariantem)
const POZYCJA_SZYNY =
  "grid size-9 flex-none place-items-center rounded-[8px] no-underline outline-none transition-colors focus-visible:shadow-focus focus-visible:ring-0 group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-0!";
// Kreska między grupami szyny: 24 × 1 px, 6 px odstępu
// (Separator ma data-[orientation=horizontal]:w-full, więc szerokość nadpisujemy tym samym wariantem)
const KRESKA_SZYNY = "mx-0 my-1.5 h-px w-6 flex-none bg-black/[.08] data-[orientation=horizontal]:w-6";

// Stała pusta lista: nowa [] przy każdym renderze resetowałaby magazyn stron w pętli
const BEZ_STRON: PageSummary[] = [];
const BEZ_PRZYPIETYCH: SidebarData["pinned"] = [];
const BEZ_NAWYKOW: NonNullable<SidebarData["habits"]> = [];
const BEZ_ZWINIETYCH: string[] = [];

// Pasek boczny web (CMToday.dc.html, .sb-*) na shadcn Sidebar (wzór sidebar-07, collapsible="icon"): 240 px,
// przyklejony do góry (fixed + odstęp shadcn), poniżej 800 px ukryty. Wymaga SidebarStateProvider.
// Kolejność: logo, „Szukaj”, Dziś…Nawyki i sen z licznikami,
// Przypięte nawyki (z „+”: lista wszystkich aktywnych z ptaszkami; bez nawyków „Dodaj pierwszy nawyk”), Ulubione (gdy są), Moduły (Pieniądze…Odżywianie), Strony z „+” (od razu zakłada pustą stronę), Pomoc, Ustawienia, Kosz, konto z planem.
// Schowany (Ctrl+\) zamienia się w szynę 56 px z ikonami (NWSidebarCollapsed).
// Strony: kolejność z `position`; ulubione są tylko w sekcji „Ulubione”. Przeciąganie w obrębie sekcji zmienia kolejność, upuszczenie w drugiej sekcji
// przełącza ulubione. F2 zmienia nazwę aktywnej, „⋯” otwiera menu strony (PageMenu). Pusty tytuł → „Nowa strona”.
// Podstron nie ma na liście: na podstronie podświetlona jest jej strona główna.
export function AppSidebar({
  user,
  pages = BEZ_STRON,
  plan,
  counts = {},
  pinned = BEZ_PRZYPIETYCH,
  habits = BEZ_NAWYKOW,
  today = new Date().toISOString().slice(0, 10) as IsoDate,
  closedSections = BEZ_ZWINIETYCH,
  modules = MODULE_KEYS,
}: {
  user: SidebarUser;
  pages?: PageSummary[];
  plan?: "free" | "pro";
  counts?: SidebarData["counts"];
  pinned?: SidebarData["pinned"];
  // null = nie udało się wczytać nawyków (grupa „Przypięte nawyki” znika); [] = nie ma żadnych
  habits?: SidebarData["habits"];
  today?: IsoDate;
  // Zwinięte sekcje z ciasteczka („moduly”, „strony”)
  closedSections?: string[];
  // Moduły na koncie (Pieniądze…Odżywianie); reszta pozycji jest zawsze
  modules?: AccountModule[];
}) {
  const sciezka = usePathname();
  const router = useRouter();
  const [zwiniete, setZwiniete] = React.useState(closedSections);
  function przelaczSekcje(klucz: "moduly" | "strony") {
    const nowe = zwiniete.includes(klucz) ? zwiniete.filter((k) => k !== klucz) : [...zwiniete, klucz];
    document.cookie = `${SECTIONS_COOKIE}=${nowe.join(".")}; path=/; max-age=31536000; samesite=lax`;
    setZwiniete(nowe);
  }
  // Odhaczenie od razu na ekranie; po świeżych danych z serwera (nowy `pinned`) nadpisania znikają
  const [nadpisane, setNadpisane] = React.useState<Record<string, boolean>>({});
  const [poprzednie, setPoprzednie] = React.useState(pinned);
  if (poprzednie !== pinned) {
    setPoprzednie(pinned);
    setNadpisane({});
  }
  const zrobiony = (h: { id: string; doneToday: boolean }) => nadpisane[h.id] ?? h.doneToday;
  // `cofniecie`: wynik „Cofnij” z toastu — bez drugiego toastu; `qty` i `minuty`:
  // częściowa ilość albo minuty odhaczonego dnia, które „Cofnij” przywraca
  async function odhacz(h: { id: string; name: string }, done: boolean, cofniecie = false, qty?: number, minuty?: number) {
    setNadpisane((n) => ({ ...n, [h.id]: done }));
    const zapis: ReturnType<typeof setHabitCheck> =
      qty !== undefined
        ? setHabitProgress(h.id, today, qty)
        : minuty === undefined
          ? setHabitCheck(h.id, today, done)
          : setHabitCheck(h.id, today, done, minuty);
    const wynik = await zapis.catch(() => null);
    if (!wynik?.ok) {
      setNadpisane((n) => ({ ...n, [h.id]: !done }));
      toast.error("Nie udało się zapisać. Spróbuj ponownie.", {
        action: { label: "Ponów", onClick: () => void odhacz(h, done, cofniecie, qty, minuty) },
      });
      return;
    }
    if (!cofniecie) {
      toast(`„${h.name}” ${done ? "odhaczone" : "odznaczone"}`, {
        duration: 6000,
        action: { label: "Cofnij", onClick: () => void odhacz(h, !done, true, done ? wynik.removedQty : undefined, wynik.removedMinutes) },
      });
    }
    router.refresh();
  }
  // Przypięcie z listy „+” od razu na ekranie. Nadpisanie żyje, dopóki zapis tego nawyku trwa (wTrakcie);
  // zapisy jednego nawyku idą po kolei, więc wygrywa ostatni klik.
  // Błąd przywraca ostatnią potwierdzoną wartość.
  const nawyki = habits ?? BEZ_NAWYKOW;
  type Nawyk = NonNullable<SidebarData["habits"]>[number];
  const [przypiecia, setPrzypiecia] = React.useState<Record<string, { wartosc: boolean; wTrakcie: number }>>({});
  const [poprzedniaLista, setPoprzedniaLista] = React.useState(habits);
  if (poprzedniaLista !== habits) {
    setPoprzedniaLista(habits);
    // Pierwsze świeże dane po zakończonym zapisie wygrywają (zgodne czy nie); w trakcie zapisu nadpisanie zostaje
    setPrzypiecia((n) => Object.fromEntries(Object.entries(n).filter(([, e]) => e.wTrakcie > 0)));
  }
  const zapisy = React.useRef<Record<string, { kolejka: Promise<void>; potwierdzone: boolean }>>({});
  const przypiety = (h: Nawyk) => przypiecia[h.id]?.wartosc ?? h.pinned;
  function przypnij(h: Nawyk, wartosc: boolean) {
    const z = (zapisy.current[h.id] ??= { kolejka: Promise.resolve(), potwierdzone: h.pinned });
    // Bez zapisów w toku punktem wyjścia jest to, co widać teraz
    if ((przypiecia[h.id]?.wTrakcie ?? 0) === 0) z.potwierdzone = przypiety(h);
    setPrzypiecia((n) => ({ ...n, [h.id]: { wartosc, wTrakcie: (n[h.id]?.wTrakcie ?? 0) + 1 } }));
    z.kolejka = z.kolejka.then(async () => {
      const wynik = await setHabitPinned(h.id, wartosc).catch(() => null);
      if (wynik?.ok) z.potwierdzone = wartosc;
      else toast.error(wynik?.message ?? "Nie udało się zapisać. Spróbuj ponownie.");
      setPrzypiecia((n) => {
        const w = (n[h.id]?.wTrakcie ?? 1) - 1;
        return { ...n, [h.id]: { wartosc: w > 0 ? n[h.id].wartosc : z.potwierdzone, wTrakcie: w } };
      });
    });
  }
  // Wiersze paska z `habits` (kolejność jak na liście). Świeżo przypięty nawyk bierze dziś z listy,
  // a serię pokazuje jako „–” do świeżych danych z serwera
  const wierszeNawykow = nawyki
    .filter(przypiety)
    .map(
      (h): SidebarData["pinned"][number] | (Omit<SidebarData["pinned"][number], "streak"> & { streak: null }) =>
        pinned.find((p) => p.id === h.id) ?? { id: h.id, name: h.name, streak: null, doneToday: h.doneToday, scheduledToday: h.scheduledToday },
    );
  const zaplanowane = wierszeNawykow.filter((h) => h.scheduledToday);
  const zrobione = zaplanowane.filter(zrobiony).length;
  // Stan z SidebarProvider, którym steruje useSidebarState (ciasteczko rhytm_sidebar, Ctrl+\)
  const collapsed = useSidebar().state === "collapsed";
  const store = usePagesStore(pages);
  const strony = store.pages;
  // Skrót w keycapie zależy od systemu; na serwerze Ctrl, żeby HTML się zgadzał (po hydratacji ⌘ na Macu)
  const mac = React.useSyncExternalStore(
    () => () => {},
    () => /Mac|iPhone|iPad/.test(navigator.platform),
    () => false,
  );

  const [edytowana, setEdytowana] = React.useState<string | null>(null);
  const [szkic, setSzkic] = React.useState("");
  // Esc i Enter kończą edycję same; flaga blokuje drugi zapis z onBlur przy odmontowaniu pola
  const zakonczono = React.useRef(false);
  const [przeciagana, setPrzeciagana] = React.useState<string | null>(null);
  // Cel upuszczenia pod kursorem: wiersz (przed nim, po = false, albo za nim, po = true)
  // albo koniec sekcji (nagłówek i pas pod ostatnim wierszem) — Ulubione (true) lub Strony (false)
  const [nad, setNad] = React.useState<
    { typ: "wiersz"; id: string; po: boolean } | { typ: "koniec"; ulubione: boolean } | null
  >(null);

  const aktywnaStrona = strony.find((s) => sciezka === `/strony/${s.id}`);
  const aktywnaStronaId = aktywnaStrona?.id;
  const aktywnaStronaTytul = aktywnaStrona?.title;

  // F2 na aktywnej stronie włącza zmianę nazwy (poza polami tekstowymi)
  React.useEffect(() => {
    if (aktywnaStronaId === undefined) return;
    function przyKlawiszu(e: KeyboardEvent) {
      if (e.key !== "F2") return;
      const cel = e.target as HTMLElement | null;
      if (cel && (cel.closest("input, textarea, select, [contenteditable='true']") !== null)) return;
      e.preventDefault();
      zakonczono.current = false;
      setSzkic(aktywnaStronaTytul ?? "");
      setEdytowana(aktywnaStronaId ?? null);
    }
    window.addEventListener("keydown", przyKlawiszu);
    return () => window.removeEventListener("keydown", przyKlawiszu);
  }, [aktywnaStronaId, aktywnaStronaTytul]);

  function zapiszNazwe(strona: PageSummary) {
    if (zakonczono.current) return;
    zakonczono.current = true;
    setEdytowana(null);
    const nowa = szkic.trim();
    if (nowa !== strona.title.trim()) void store.rename(strona.id, nowa);
  }

  function upusc(cel: NonNullable<typeof nad>) {
    const zrodloId = przeciagana;
    setPrzeciagana(null);
    setNad(null);
    const zrodlo = strony.find((s) => s.id === zrodloId);
    if (!zrodlo) return;
    if (cel.typ === "wiersz" && cel.id === zrodlo.id) return;
    const ulubiona = cel.typ === "wiersz" ? strony.find((s) => s.id === cel.id)?.favorite : cel.ulubione;
    if (ulubiona === undefined) return;
    // Kolejność jest jedna dla ulubionych i pozostałych: wstawiamy stronę w pełnej liście,
    // więc wzajemny układ w obu sekcjach zostaje
    const stare = strony.map((s) => s.id);
    const ids = stare.filter((id) => id !== zrodlo.id);
    if (cel.typ === "wiersz") {
      const i = ids.indexOf(cel.id);
      ids.splice(cel.po ? i + 1 : i, 0, zrodlo.id);
    } else {
      // Koniec sekcji: za jej ostatnią stroną; pusta sekcja: strona zostaje na swoim miejscu w kolejności
      const wSekcji = ids.filter((id) => strony.find((s) => s.id === id)?.favorite === ulubiona);
      const ostatnia = wSekcji.at(-1);
      ids.splice(ostatnia === undefined ? stare.indexOf(zrodlo.id) : ids.indexOf(ostatnia) + 1, 0, zrodlo.id);
    }
    // Druga sekcja (Ulubione ↔ Strony): ulubione i kolejność jednym zapisem (move_page); ta sama — sama kolejność
    if (zrodlo.favorite !== ulubiona) void store.move(ids, zrodlo.id, ulubiona);
    else if (ids.join(",") !== stare.join(",")) void store.reorder(ids);
  }

  const ulubione = strony.filter((s) => s.favorite);
  const pozostale = strony.filter((s) => !s.favorite);
  const nowaStrona = () => window.dispatchEvent(new Event("rhytm:nowa-strona"));

  const aktywna = (href: string) => sciezka === href || sciezka.startsWith(`${href}/`);
  const aktywnaZPodstronami = (strona: PageSummary) => [strona.id, ...strona.children].some((id) => aktywna(`/strony/${id}`));
  // Kosz leży pod /ustawienia, ale ma własną pozycję w pasku
  const ustawieniaAktywne = aktywna("/ustawienia") && !aktywna("/ustawienia/kosz");
  const klasaPozycji = (wlaczona: boolean) => cn(POZYCJA, wlaczona ? POZYCJA_AKTYWNA : POZYCJA_ZWYKLA);
  const klasaSzyny = (wlaczona: boolean) =>
    cn(
      POZYCJA_SZYNY,
      wlaczona ? "bg-black/5 text-foreground" : "text-[rgba(24,24,27,.68)] hover:bg-black/[.04] hover:text-foreground",
    );
  const licznik = (key: string) => (counts as Record<string, number | string | undefined>)[key];
  // Przed Pieniędzmi góra paska, od nich grupa „Moduły”
  const gorne = NAV_MODULES.slice(0, NAV_MODULES.findIndex((m) => m.key === "pieniadze"));
  const naKoncie = (key: string) => !(MODULE_KEYS as string[]).includes(key) || (modules as string[]).includes(key);
  const dolne = NAV_MODULES.slice(gorne.length).filter((m) => naKoncie(m.key));

  if (collapsed) {
    // Szyna (NWSidebarCollapsed): shadcn Sidebar w trybie ikon, nazwy w dymkach SidebarMenuButton (tooltip)
    return (
      <Sidebar collapsible="icon" className="border-border-soft">
        <nav
          aria-label="Główna nawigacja (zwinięta)"
          // W niskim oknie szyna nadal się przewija, ale bez suwaka: na wąskim pasku wyglądał jak zbędne przyciski na dole
          className="flex h-full flex-col items-center gap-0.5 overflow-x-hidden overflow-y-auto bg-panel px-2.5 py-2 text-foreground [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          <SidebarHeader className="items-center gap-0.5 p-0">
            <span className="grid h-10 flex-none place-items-center">
              <RhytmLogo size={16} />
            </span>
            <SidebarMenu className="items-center">
              <SidebarMenuItem>
                <SidebarMenuButton
                  type="button"
                  onClick={() => openSearch()}
                  aria-label="Szukaj"
                  tooltip={`Szukaj · ${mac ? "⌘K" : "Ctrl K"}`}
                  className={cn(klasaSzyny(false), "cursor-pointer border-0 bg-transparent")}
                >
                  <Search size={16} aria-hidden="true" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarSeparator className={KRESKA_SZYNY} />
          <SidebarContent className="flex-none items-center gap-0.5 overflow-visible group-data-[collapsible=icon]:overflow-visible">
            {/* Moduły, a pod kreską strony i „Nowa strona” */}
            <SidebarMenu className="items-center gap-0.5">
              {[...gorne, ...dolne].map((m) => (
                <SidebarMenuItem key={m.key}>
                  <SidebarMenuButton asChild tooltip={m.label} className={klasaSzyny(aktywna(m.href))}>
                    <Link href={m.href} aria-label={m.label} aria-current={aktywna(m.href) ? "page" : undefined}>
                      <m.icon size={16} aria-hidden="true" />
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
            <SidebarSeparator className={KRESKA_SZYNY} />
            <SidebarMenu className="items-center gap-0.5">
              {[...ulubione, ...pozostale].map((strona) => {
                const href = `/strony/${strona.id}`;
                const tytul = strona.title.trim() === "" ? "Nowa strona" : strona.title;
                return (
                  <SidebarMenuItem key={strona.id}>
                    <SidebarMenuButton asChild tooltip={tytul} className={klasaSzyny(aktywnaZPodstronami(strona))}>
                      <Link href={href} aria-label={tytul} aria-current={aktywnaZPodstronami(strona) ? "page" : undefined}>
                        <PageIcon icon={strona.icon} pageColor={strona.color} size={16} />
                      </Link>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                );
              })}
              <SidebarMenuItem>
                <SidebarMenuButton
                  type="button"
                  onClick={nowaStrona}
                  aria-label="Nowa strona"
                  tooltip="Nowa strona"
                  className={cn(klasaSzyny(false), "cursor-pointer border-0 bg-transparent")}
                >
                  <Plus size={16} aria-hidden="true" />
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarContent>
          <span className="min-h-6 flex-1" />
          <SidebarFooter className="items-center gap-0.5 p-0">
            <SidebarMenu className="items-center gap-0.5">
              <SidebarMenuItem>
                <HelpMenu email={user.email} compact />
              </SidebarMenuItem>
              <SidebarMenuItem>
                <SidebarMenuButton asChild tooltip="Ustawienia" className={klasaSzyny(ustawieniaAktywne)}>
                  <Link
                    href="/ustawienia/ogolne"
                    aria-label="Ustawienia"
                    aria-current={ustawieniaAktywne ? "page" : undefined}
                  >
                    <Settings size={16} aria-hidden="true" />
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
            <AccountPopover user={user} compact />
          </SidebarFooter>
        </nav>
      </Sidebar>
    );
  }

  // Wiersz strony z menu „⋯”, przeciąganiem i polem nazwy (F2)
  const wiersz = (strona: PageSummary) => {
    const href = `/strony/${strona.id}`;
    const tytul = strona.title.trim() === "" ? "Nowa strona" : strona.title;
    return (
      <SidebarMenuItem
        key={strona.id}
        className={cn(
          // Grupa z nazwą: sam pasek też ma klasę group, więc najechanie na niego pokazywałoby wszystkie „⋯”
          "group/strona relative rounded-[8px]",
          // Linia wskaźnika upuszczenia 2 px nad albo pod wierszem, przeciągana strona przygaszona
          nad?.typ === "wiersz" &&
            nad.id === strona.id &&
            przeciagana !== strona.id &&
            (nad.po ? "shadow-[inset_0_-2px_0_var(--foreground)]" : "shadow-[inset_0_2px_0_var(--foreground)]"),
          przeciagana === strona.id && "opacity-[.45]",
        )}
        onDragStart={(e) => {
          setPrzeciagana(strona.id);
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = "move";
            e.dataTransfer.setData("text/plain", strona.id);
          }
        }}
        onDragOver={(e) => {
          if (przeciagana === null) return;
          e.preventDefault();
          if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
          const ramka = e.currentTarget.getBoundingClientRect();
          const po = e.clientY > ramka.top + ramka.height / 2;
          if (nad?.typ !== "wiersz" || nad.id !== strona.id || nad.po !== po) setNad({ typ: "wiersz", id: strona.id, po });
        }}
        onDrop={(e) => {
          e.preventDefault();
          upusc({ typ: "wiersz", id: strona.id, po: nad?.typ === "wiersz" && nad.id === strona.id && nad.po });
        }}
        onDragEnd={() => {
          setPrzeciagana(null);
          setNad(null);
        }}
      >
        {edytowana === strona.id ? (
          // Pole nazwy .inp: cały wiersz, ramka ring i halo 3 px
          <div className="flex h-8 items-center">
            <input
              autoFocus
              aria-label="Nazwa strony"
              value={szkic}
              maxLength={200}
              placeholder="Nowa strona"
              onFocus={(e) => e.currentTarget.select()}
              onChange={(e) => setSzkic(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  zapiszNazwe(strona);
                }
                if (e.key === "Escape") {
                  e.preventDefault();
                  zakonczono.current = true;
                  setEdytowana(null);
                }
              }}
              onBlur={() => zapiszNazwe(strona)}
              className={cn(FIELD, "border-ring shadow-halo")}
            />
          </div>
        ) : (
          <SidebarMenuButton
            asChild
            // Widoczne „⋯” (najechanie, fokus i otwarte menu) skraca nazwę, żeby na nią nie wchodziło
            className={cn(
              klasaPozycji(aktywnaZPodstronami(strona)),
              "group-hover/strona:pr-8 group-has-[button:focus-visible]/strona:pr-8 group-has-[button[aria-expanded=true]]/strona:pr-8",
            )}
          >
            <Link href={href} draggable aria-current={aktywnaZPodstronami(strona) ? "page" : undefined}>
              <PageIcon icon={strona.icon} pageColor={strona.color} size={16} />
              <span className="min-w-0 flex-1 truncate">{tytul}</span>
            </Link>
          </SidebarMenuButton>
        )}
        {edytowana !== strona.id && (
          <div className="absolute top-1 right-1">
            <PageMenu
              page={strona}
              pages={strony}
              store={store}
              onRename={() => {
                zakonczono.current = false;
                setSzkic(strona.title);
                setEdytowana(strona.id);
              }}
              // .btng.ic.xs .pdots: widoczny po najechaniu, z fokusem i przy otwartym menu
              triggerClassName="flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground opacity-0 outline-none group-hover/strona:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:shadow-focus aria-expanded:bg-accent aria-expanded:opacity-100 data-[state=open]:opacity-100 [&_svg]:opacity-80"
            />
          </div>
        )}
      </SidebarMenuItem>
    );
  };

  // Nagłówek sekcji i pas pod ostatnim wierszem: upuszczenie dopisuje stronę na koniec sekcji
  const celKonca = (ulubioneSekcja: boolean) => ({
    onDragOver: (e: React.DragEvent) => {
      if (przeciagana === null) return;
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = "move";
      if (nad?.typ !== "koniec" || nad.ulubione !== ulubioneSekcja) setNad({ typ: "koniec", ulubione: ulubioneSekcja });
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      upusc({ typ: "koniec", ulubione: ulubioneSekcja });
    },
  });
  const koniecAktywny = (ulubioneSekcja: boolean) => nad?.typ === "koniec" && nad.ulubione === ulubioneSekcja;
  // Pas pod ostatnim wierszem sekcji, widoczny tylko w trakcie przeciągania
  const pasKonca = (ulubioneSekcja: boolean) =>
    przeciagana !== null && (
      <div
        {...celKonca(ulubioneSekcja)}
        data-testid={`koniec-${ulubioneSekcja ? "ulubione" : "strony"}`}
        className={cn("h-3 rounded-md", koniecAktywny(ulubioneSekcja) && "shadow-[inset_0_2px_0_var(--foreground)]")}
      />
    );

  // Pozycja menu: SidebarMenuButton z linkiem, nasze klasy .sb-i nadpisują wygląd shadcn
  const pozycja = (href: string, tresc: React.ReactNode, klasa?: string, wlaczona = aktywna(href)) => (
    <SidebarMenuItem>
      <SidebarMenuButton asChild className={klasa ?? klasaPozycji(wlaczona)}>
        <Link href={href} aria-current={wlaczona ? "page" : undefined}>
          {tresc}
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );

  return (
    <Sidebar collapsible="icon" className="border-border-soft">
      <nav aria-label="Główna nawigacja" className="flex h-full flex-col bg-white px-2 py-3 text-sm text-foreground">
        {/* Logo z napisem (132 × 27,5) w wierszu 44 px; dzwonek i zwijanie są w górnym pasku ekranu */}
        <SidebarHeader className="gap-0 p-0">
          <div className="flex h-11 items-center gap-2 pr-1 pl-2">
            <RhytmLogo size={26} withWordmark className="mr-auto" />
          </div>

          {/* „Szukaj” w ramce .sb-search (34 px) z keycapem; ⌘K / Ctrl+K robi to samo z klawiatury */}
          <button
            type="button"
            onClick={() => openSearch()}
            className="mt-2 mb-2.5 flex h-[34px] flex-none cursor-pointer items-center gap-2 rounded-[8px] border border-[#ececef] bg-white px-2.5 text-left text-sm text-muted-foreground outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus"
          >
            <Search size={16} aria-hidden="true" />
            <span className="flex-1">Szukaj</span>
            <Kbd>{mac ? "⌘K" : "Ctrl K"}</Kbd>
          </button>
        </SidebarHeader>

        {/* overflow-auto przycina pierścień aktywnej pozycji i fokus: margines ujemny z paddingiem daje im miejsce */}
        <SidebarContent className="-mx-2 -mt-1 gap-[3px] px-2 pt-1">
          <SidebarMenu className="gap-[3px]">
            {gorne.map(({ key, label, href, icon: Ikona }) => (
              <React.Fragment key={key}>
                {pozycja(
                  href,
                  <>
                    <Ikona size={16} aria-hidden="true" />
                    <span>{label}</span>
                    {licznik(key) !== undefined && (
                      <>
                        {" "}
                        <span className={LICZNIK}>{licznik(key)}</span>
                      </>
                    )}
                  </>,
                )}
              </React.Fragment>
            ))}
          </SidebarMenu>

          {habits !== null && (
          <SidebarGroup className="gap-[3px] p-0">
            <SidebarGroupLabel className={cn(GRUPA, GRUPA_SHADCN, "pt-4 pr-1 pb-1 pl-2")}>
              Przypięte nawyki
              <span className={cn(LICZNIK, "mr-1")}>{`${zrobione}/${zaplanowane.length}`}</span>
              {nawyki.length > 0 && (
                <DropdownMenu modal={false}>
                  <DropdownMenuTrigger asChild>
                    <Button
                      variant="ghost"
                      size="xs"
                      icon
                      aria-label="Przypnij nawyk"
                      title="Przypnij nawyk"
                      className="text-muted-foreground aria-expanded:bg-black/[.06] aria-expanded:text-foreground"
                    >
                      <Plus size={14} aria-hidden="true" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="max-h-72 w-56 rounded-[8px] p-1">
                    {/* Klik przypina albo odpina i zostawia listę otwartą (preventDefault w onSelect) */}
                    {nawyki.map((h) => (
                      <DropdownMenuCheckboxItem
                        key={h.id}
                        checked={przypiety(h)}
                        onSelect={(e) => {
                          e.preventDefault();
                          przypnij(h, !przypiety(h));
                        }}
                        className="h-8 justify-between rounded-[4px] pl-2 text-[13px] [&>span:first-child]:hidden"
                      >
                        <span className="min-w-0 truncate">{h.name}</span>
                        <Check size={14} aria-hidden="true" className={cn("flex-none text-[#3f7350]", !przypiety(h) && "invisible")} />
                      </DropdownMenuCheckboxItem>
                    ))}
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </SidebarGroupLabel>
            <SidebarMenu className="gap-[3px]">
              {nawyki.length === 0 && (
                // Bez nawyków: wiersz prowadzący do pierwszego (CMEmptyToday)
                <SidebarMenuItem>
                  <SidebarMenuButton asChild className={cn(POZYCJA, POZYCJA_ZWYKLA, "text-muted-foreground")}>
                    <Link href="/nawyki">
                      <Plus size={16} aria-hidden="true" />
                      <span>Dodaj pierwszy nawyk</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
              {wierszeNawykow.map((h) => (
                <SidebarMenuItem key={h.id}>
                  <div className="flex h-[30px] items-center gap-2 rounded-[8px] pr-2 pl-3 text-[13px] text-[#3f3f46] hover:bg-[#f4f4f5]">
                    <Checkbox
                      aria-label={`Odhacz: ${h.name}`}
                      checked={zrobiony(h)}
                      disabled={!h.scheduledToday}
                      onCheckedChange={(v) => void odhacz(h, v === true)}
                      className={cn(
                        "size-4 flex-none data-[state=checked]:border-[#3f7350] data-[state=checked]:bg-[#3f7350] data-[state=checked]:text-white",
                        !h.scheduledToday && "border-dashed",
                      )}
                    />
                    <Link href={`/nawyki/${h.id}`} className="min-w-0 flex-1 truncate text-inherit no-underline hover:text-foreground hover:underline">
                      {h.name}
                    </Link>
                    <span
                      className="flex flex-none items-center gap-0.5 font-mono text-[11.5px] font-medium text-[#52525b] tabular-nums">
                      <Flame size={11} aria-hidden="true" />
                      <span aria-label={`Seria: ${h.streak ?? "brak danych"}`}>{h.streak ?? "–"}</span>
                    </span>
                  </div>
                </SidebarMenuItem>
              ))}
            </SidebarMenu>
          </SidebarGroup>
          )}

          {/* Wyjście kursora poza listy stron czyści wskaźnik upuszczenia */}
          <div
            className="flex flex-col gap-0.5"
            onDragLeave={(e) => {
              const dokad = e.relatedTarget as Node | null;
              if (dokad === null || !e.currentTarget.contains(dokad)) setNad(null);
            }}
          >
            {/* „Ulubione” tylko z ulubionymi; w trakcie przeciągania pusta sekcja pokazuje strefę upuszczenia */}
            {(ulubione.length > 0 || przeciagana !== null) && (
              <SidebarGroup className="gap-0.5 p-0">
                <SidebarGroupLabel {...celKonca(true)} className={cn(GRUPA, GRUPA_SHADCN, "px-2 pt-4 pb-1")}>
                  Ulubione
                </SidebarGroupLabel>
                <SidebarMenu className="gap-0.5">{ulubione.map(wiersz)}</SidebarMenu>
                {ulubione.length === 0 ? (
                  <div
                    {...celKonca(true)}
                    data-testid="strefa-ulubione"
                    className={cn(
                      "mx-1 rounded-md border border-dashed bg-muted px-2 py-2 text-center text-xs text-muted-foreground",
                      koniecAktywny(true) ? "border-primary bg-muted" : "border-border-strong",
                    )}
                  >
                    Upuść tutaj, aby dodać do ulubionych
                  </div>
                ) : (
                  pasKonca(true)
                )}
              </SidebarGroup>
            )}

            <SidebarGroup className="gap-0.5 p-0">
              <SidebarGroupLabel className={cn(GRUPA, GRUPA_SHADCN, "justify-between pt-4 pr-1 pb-1 pl-2")}>
                <SectionToggle id="pasek-moduly" open={!zwiniete.includes("moduly")} onToggle={() => przelaczSekcje("moduly")}>
                  Moduły
                </SectionToggle>
                <AddModuleMenu modules={modules} plan={plan} />
              </SidebarGroupLabel>
              <SectionList id="pasek-moduly" open={!zwiniete.includes("moduly")}>
                <SidebarMenu className="gap-0.5">
                  {dolne.map((m) => {
                    const usuwalny = MODULE_KEYS.find((k) => k === m.key);
                    return (
                      <SidebarMenuItem key={m.key} className="group/modul relative">
                        <SidebarMenuButton asChild className={klasaPozycji(aktywna(m.href))}>
                          <Link href={m.href} aria-current={aktywna(m.href) ? "page" : undefined}>
                            <m.icon size={16} aria-hidden="true" />
                            <span>{m.label}</span>
                            {licznik(m.key) !== undefined && (
                              <>
                                {" "}
                                <span
                                  className={cn(
                                    LICZNIK,
                                    // Licznik ustępuje miejsca „⋯”
                                    usuwalny && "group-hover/modul:invisible group-has-[button:focus-visible]/modul:invisible group-has-[button[aria-expanded=true]]/modul:invisible",
                                  )}
                                >
                                  {licznik(m.key)}
                                </span>
                              </>
                            )}
                          </Link>
                        </SidebarMenuButton>
                        {usuwalny && (
                          <div className="absolute top-1 right-1">
                            <ModuleMenu
                              moduleKey={usuwalny}
                              label={m.label}
                              modules={modules}
                              plan={plan}
                              className="flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground opacity-0 outline-none group-hover/modul:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:shadow-focus aria-expanded:bg-accent aria-expanded:opacity-100"
                            />
                          </div>
                        )}
                      </SidebarMenuItem>
                    );
                  })}
                </SidebarMenu>
              </SectionList>
            </SidebarGroup>

            {/* „Strony” z „+” (ghost xs, 16 px 4 px 4 px 8 px), także bez stron */}
            <SidebarGroup className="gap-0.5 p-0">
              <SidebarGroupLabel
                {...celKonca(false)}
                className={cn(GRUPA_SHADCN, "justify-between pt-4 pr-1 pb-1 pl-2")}
              >
                <SectionToggle id="pasek-strony" open={!zwiniete.includes("strony")} onToggle={() => przelaczSekcje("strony")}>
                  Strony
                </SectionToggle>
                <Button
                  variant="ghost"
                  size="xs"
                  icon
                  aria-label="Nowa strona"
                  title="Nowa strona"
                  className="text-muted-foreground"
                  onClick={nowaStrona}
                >
                  <Plus size={14} aria-hidden="true" />
                </Button>
              </SidebarGroupLabel>
              <SectionList id="pasek-strony" open={!zwiniete.includes("strony")}>
                <SidebarMenu className="gap-0.5">{pozostale.map(wiersz)}</SidebarMenu>
                {pasKonca(false)}
              </SectionList>
            </SidebarGroup>
          </div>

          <div className="min-h-6 flex-1" />
        </SidebarContent>

        <SidebarFooter className="gap-[3px] p-0">
          <SidebarMenu className="gap-[3px]">
            <SidebarMenuItem>
              <HelpMenu email={user.email} />
            </SidebarMenuItem>
            {/* Prowadzi wprost do „Ogólne”, ale aktywna jest każda podstrona /ustawienia */}
            {pozycja(
              "/ustawienia/ogolne",
              <>
                <Settings size={16} aria-hidden="true" />
                <span>Ustawienia</span>
              </>,
              undefined,
              ustawieniaAktywne,
            )}
            {/* Kosz zawsze czerwony (także po najechaniu); najechanie tło #fef2f2 */}
            {pozycja(
              "/ustawienia/kosz",
              <>
                <Trash2 size={16} aria-hidden="true" />
                <span>Kosz</span>
              </>,
              cn(
                POZYCJA,
                "text-[#b91c1c] hover:text-[#b91c1c] active:text-[#b91c1c]",
                aktywna("/ustawienia/kosz") ? TLO_AKTYWNE : "hover:bg-[#fef2f2]",
              ),
            )}
          </SidebarMenu>
          <AccountPopover user={user} plan={plan} />
        </SidebarFooter>
      </nav>
    </Sidebar>
  );
}
