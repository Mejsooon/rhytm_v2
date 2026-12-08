"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Check, Search, Settings, Trash2 } from "lucide-react";

import { RhytmLogo } from "@/components/brand/rhytm-logo";
import { FIELD, Kbd } from "@/components/controls";
import type { PageSummary } from "@/features/pages/load-pages";
import { PageIcon } from "@/features/pages/page-icon";
import { PageMenu } from "@/features/pages/page-menu";
import { HelpMenu } from "@/features/help/help-menu";
import { NotificationBell } from "@/features/notifications/inbox";
import { openSearch } from "@/features/search/open-search";
import { usePagesStore } from "@/features/pages/use-pages-store";
import { cn } from "@/lib/utils";
import { AccountPopover, type SidebarUser } from "./account-popover";
import { AddModuleMenu } from "./add-module-menu";
import type { SidebarData } from "./load-sidebar";
import { NAV_MODULES } from "./nav-items";
import { useSidebarState } from "./sidebar-state";
import { SidebarToggle } from "./sidebar-toggle";

// Pozycja z NWSidebar: 32 px, odstęp 10 px, promień 8 px, 14 px / 500
const POZYCJA =
  "flex h-8 items-center gap-2.5 rounded-[8px] px-2 text-sm font-medium no-underline transition-colors outline-none focus-visible:shadow-focus";
// Aktywna pozycja .sb-i: białe tło z ramką i cieniem, ikona w kolorze brand
const TLO_AKTYWNE = "bg-white shadow-[0_0_0_1px_#e4e4e7,0_1px_2px_rgba(0,0,0,.05)]";
const POZYCJA_AKTYWNA = `${TLO_AKTYWNE} text-foreground [&>svg]:text-[#2f5239]`;
// Nieaktywna: tekst #3f3f46, ikona #71717a, najechanie tło #f4f4f5
const POZYCJA_ZWYKLA = "text-[#3f3f46] hover:bg-[#f4f4f5] hover:text-foreground [&>svg]:text-[#71717a]";
// Nagłówek grupy .sb-g z odstępem 16 px
const GRUPA = "text-xs font-medium text-[#71717a]";
// Licznik .sb-c
const LICZNIK = "ml-auto text-xs text-[#71717a] tabular-nums";

// Szyna schowanego paska (.rail z NWTable): przyciski i linki 36 px, promień 8 px
const POZYCJA_SZYNY =
  "grid size-9 flex-none place-items-center rounded-[8px] no-underline outline-none transition-colors focus-visible:shadow-focus";
// Kreska między grupami szyny: 24 × 1 px, 6 px odstępu
const KRESKA_SZYNY = "my-1.5 h-px w-6 flex-none bg-black/[.08]";

// Kropka przypiętego nawyku: kolor wg % dni (NWSidebar: 92 zielony, 86 szałwia, 64 bursztyn)
function kolorNawyku(procent: number) {
  if (procent >= 90) return "bg-[#ecfdf3] text-[#15803d]";
  if (procent >= 75) return "bg-[#f1f6f2] text-[#3f7350]";
  return "bg-[#fef6e0] text-[#92400e]";
}

// Stała pusta lista: nowa [] przy każdym renderze resetowałaby magazyn stron w pętli
const BEZ_STRON: PageSummary[] = [];

// Pasek boczny web (CMToday.dc.html, .sb-*): 240 px, przyklejony do góry, poniżej 800 px ukryty (jest TabBar).
// Kolejność: logo z dzwonkiem i zwijaniem, „Szukaj”, Dziś…Nawyki i sen z licznikami, Ulubione (gdy są),
// Moduły z „+” (Subskrypcje i Hasła pierwsze), Przypięte nawyki (gdy są), Pomoc, Ustawienia, Kosz, konto z planem.
// Schowany (Ctrl+\) zamienia się w szynę 56 px z ikonami (NWSidebarCollapsed).
// Moduły: kolejność z `position`, ukryte (przełącznik na telefonie) nie są pokazywane; ulubione są tylko
// w sekcji „Ulubione”. Przeciąganie w obrębie sekcji zmienia kolejność, upuszczenie w drugiej sekcji
// przełącza ulubione. F2 zmienia nazwę aktywnego, „⋯” otwiera menu modułu (PageMenu). Pusty tytuł → „Bez tytułu”.
export function AppSidebar({
  user,
  pages = BEZ_STRON,
  plan,
  counts = {},
  pinned = [],
}: {
  user: SidebarUser;
  pages?: PageSummary[];
  plan?: "free" | "pro";
  counts?: SidebarData["counts"];
  pinned?: SidebarData["pinned"];
}) {
  const sciezka = usePathname();
  const { collapsed } = useSidebarState();
  const store = usePagesStore(pages);
  const strony = store.pages;
  const widoczne = strony.filter((s) => !s.hidden);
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
  // albo koniec sekcji (nagłówek i pas pod ostatnim wierszem) — Ulubione (true) lub Moduły (false)
  const [nad, setNad] = React.useState<
    { typ: "wiersz"; id: string; po: boolean } | { typ: "koniec"; ulubione: boolean } | null
  >(null);

  const aktywnaStrona = widoczne.find((s) => sciezka === `/strony/${s.id}`);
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
    // Kolejność jest jedna dla ulubionych, pozostałych i ukrytych: wstawiamy moduł w pełnej liście,
    // więc wzajemny układ w obu sekcjach (i miejsca ukrytych) zostaje
    const stare = strony.map((s) => s.id);
    const ids = stare.filter((id) => id !== zrodlo.id);
    if (cel.typ === "wiersz") {
      const i = ids.indexOf(cel.id);
      ids.splice(cel.po ? i + 1 : i, 0, zrodlo.id);
    } else {
      // Koniec sekcji: za jej ostatnim widocznym modułem; pusta sekcja — moduł zostaje na swoim miejscu w kolejności
      const wSekcji = ids.filter((id) => widoczne.find((s) => s.id === id)?.favorite === ulubiona);
      const ostatnia = wSekcji.at(-1);
      ids.splice(ostatnia === undefined ? stare.indexOf(zrodlo.id) : ids.indexOf(ostatnia) + 1, 0, zrodlo.id);
    }
    // Druga sekcja (Ulubione ↔ Moduły): ulubione i kolejność jednym zapisem (move_page); ta sama — sama kolejność
    if (zrodlo.favorite !== ulubiona) void store.move(ids, zrodlo.id, ulubiona);
    else if (ids.join(",") !== stare.join(",")) void store.reorder(ids);
  }

  const ulubione = widoczne.filter((s) => s.favorite);
  const pozostale = widoczne.filter((s) => !s.favorite);

  const aktywna = (href: string) => sciezka === href || sciezka.startsWith(`${href}/`);
  // Kosz leży pod /ustawienia, ale ma własną pozycję w pasku
  const ustawieniaAktywne = aktywna("/ustawienia") && !aktywna("/ustawienia/kosz");
  const klasaPozycji = (wlaczona: boolean) => cn(POZYCJA, wlaczona ? POZYCJA_AKTYWNA : POZYCJA_ZWYKLA);
  const klasaSzyny = (wlaczona: boolean) =>
    cn(
      POZYCJA_SZYNY,
      wlaczona ? "bg-black/5 text-foreground" : "text-[rgba(24,24,27,.68)] hover:bg-black/[.04] hover:text-foreground",
    );
  const licznik = (key: string) => (counts as Record<string, number | string | undefined>)[key];
  const gorne = NAV_MODULES.filter((m) => m.key !== "hasla" && m.key !== "subskrypcje");
  const hasla = NAV_MODULES.find((m) => m.key === "hasla")!;
  const subskrypcje = NAV_MODULES.find((m) => m.key === "subskrypcje")!;

  if (collapsed) {
    return (
      <nav
        aria-label="Główna nawigacja (zwinięta)"
        className="sticky top-0 flex h-dvh w-14 flex-none flex-col items-center gap-0.5 overflow-y-auto border-r border-border-soft bg-panel px-2.5 py-2 text-foreground max-[799px]:hidden"
      >
        <span className="grid h-10 flex-none place-items-center">
          <RhytmLogo size={16} />
        </span>
        <SidebarToggle placement="rail" />
        <button
          type="button"
          onClick={openSearch}
          aria-label="Szukaj"
          title={`Szukaj · ${mac ? "⌘K" : "Ctrl K"}`}
          className={cn(klasaSzyny(false), "cursor-pointer border-0 bg-transparent")}
        >
          <Search size={16} aria-hidden="true" />
        </button>
        <NotificationBell compact />
        <span aria-hidden="true" className={KRESKA_SZYNY} />
        {/* Moduły stałe (Dziś…Nawyki, Hasła), potem Subskrypcje i moduły z katalogu */}
        {[...NAV_MODULES.filter((m) => m.key !== "subskrypcje"), null, subskrypcje].map((m) =>
          m === null ? (
            <span key="kreska" aria-hidden="true" className={KRESKA_SZYNY} />
          ) : (
            <Link
              key={m.key}
              href={m.href}
              aria-label={m.label}
              title={m.label}
              aria-current={aktywna(m.href) ? "page" : undefined}
              className={klasaSzyny(aktywna(m.href))}
            >
              <m.icon size={16} aria-hidden="true" />
            </Link>
          ),
        )}
        {[...ulubione, ...pozostale].map((strona) => {
          const href = `/strony/${strona.id}`;
          const tytul = strona.title.trim() === "" ? "Bez tytułu" : strona.title;
          return (
            <Link
              key={strona.id}
              href={href}
              aria-label={tytul}
              title={tytul}
              aria-current={aktywna(href) ? "page" : undefined}
              className={klasaSzyny(aktywna(href))}
            >
              <PageIcon icon={strona.icon} size={16} />
            </Link>
          );
        })}
        <span className="min-h-6 flex-1" />
        <HelpMenu email={user.email} compact />
        <Link
          href="/ustawienia/ogolne"
          aria-label="Ustawienia"
          title="Ustawienia"
          aria-current={ustawieniaAktywne ? "page" : undefined}
          className={klasaSzyny(ustawieniaAktywne)}
        >
          <Settings size={16} aria-hidden="true" />
        </Link>
        <AccountPopover user={user} compact />
      </nav>
    );
  }

  // Wiersz modułu z menu „⋯”, przeciąganiem i polem nazwy (F2)
  const wiersz = (strona: PageSummary) => {
    const href = `/strony/${strona.id}`;
    const tytul = strona.title.trim() === "" ? "Bez tytułu" : strona.title;
    return (
      <div
        key={strona.id}
        className={cn(
          "group relative rounded-[8px]",
          // Linia wskaźnika upuszczenia 2 px nad albo pod wierszem, przeciągany moduł przygaszony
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
              placeholder="Bez tytułu"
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
          <Link
            href={href}
            draggable
            aria-current={aktywna(href) ? "page" : undefined}
            className={cn(klasaPozycji(aktywna(href)), "pr-8")}
          >
            <PageIcon icon={strona.icon} size={16} />
            <span className="min-w-0 flex-1 truncate">{tytul}</span>
          </Link>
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
              // .btng.ic.xs .pdots: widoczny na aktywnym module, po najechaniu, z fokusem i przy otwartym menu
              triggerClassName={cn(
                "flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground outline-none hover:bg-accent focus-visible:opacity-100 focus-visible:shadow-focus aria-expanded:bg-accent data-[state=open]:opacity-100 [&_svg]:opacity-80",
                aktywna(href) ? "opacity-100" : "opacity-0 group-hover:opacity-100",
              )}
            />
          </div>
        )}
      </div>
    );
  };

  // Nagłówek sekcji i pas pod ostatnim wierszem: upuszczenie dopisuje moduł na koniec sekcji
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
        data-testid={`koniec-${ulubioneSekcja ? "ulubione" : "moduly"}`}
        className={cn("h-3 rounded-md", koniecAktywny(ulubioneSekcja) && "shadow-[inset_0_2px_0_var(--foreground)]")}
      />
    );

  return (
    <nav
      aria-label="Główna nawigacja"
      // Na telefonie nawigacja to dolny pasek
      className="sticky top-0 hidden h-dvh w-[240px] flex-none flex-col gap-[3px] overflow-y-auto border-r border-border-soft bg-white px-2 py-3 text-sm text-foreground min-[800px]:flex"
    >
      {/* Logo z napisem (132 × 27,5) w wierszu 44 px; dzwonek i zwijanie przejdą do górnego paska */}
      <div className="flex h-11 items-center gap-2 pr-1 pl-2">
        <RhytmLogo size={27.5} withWordmark className="mr-auto" />
        <NotificationBell />
        <SidebarToggle placement="sidebar" />
      </div>

      {/* „Szukaj” w ramce .sb-search (34 px) z keycapem; ⌘K / Ctrl+K robi to samo z klawiatury */}
      <button
        type="button"
        onClick={openSearch}
        className="mt-2 mb-2.5 flex h-[34px] flex-none cursor-pointer items-center gap-2 rounded-[8px] border border-[#ececef] bg-white px-2.5 text-left text-sm text-[#71717a] outline-none hover:bg-[#f4f4f5] focus-visible:shadow-focus"
      >
        <Search size={16} aria-hidden="true" />
        <span className="flex-1">Szukaj</span>
        <Kbd>{mac ? "⌘K" : "Ctrl K"}</Kbd>
      </button>

      {gorne.map(({ key, label, href, icon: Ikona }) => (
        <Link key={key} href={href} aria-current={aktywna(href) ? "page" : undefined} className={klasaPozycji(aktywna(href))}>
          <Ikona size={16} aria-hidden="true" />
          <span>{label}</span>
          {licznik(key) !== undefined && (
            <>
              {" "}
              <span className={LICZNIK}>{licznik(key)}</span>
            </>
          )}
        </Link>
      ))}

      {/* Wyjście kursora poza listy modułów czyści wskaźnik upuszczenia */}
      <div
        className="flex flex-col gap-0.5"
        onDragLeave={(e) => {
          const dokad = e.relatedTarget as Node | null;
          if (dokad === null || !e.currentTarget.contains(dokad)) setNad(null);
        }}
      >
        {/* „Ulubione” tylko z ulubionymi; w trakcie przeciągania pusta sekcja pokazuje strefę upuszczenia */}
        {(ulubione.length > 0 || przeciagana !== null) && (
          <>
            <div {...celKonca(true)} className={cn(GRUPA, "px-2 pt-4 pb-1")}>
              Ulubione
            </div>
            {ulubione.map(wiersz)}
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
          </>
        )}

        {/* „Moduły” z „+” (ghost xs, 16 px 4 px 4 px 8 px) */}
        <div {...celKonca(false)} className="flex items-center justify-between pt-4 pr-1 pb-1 pl-2">
          <span className={GRUPA}>Moduły</span>
          <AddModuleMenu pages={strony} />
        </div>
        <Link
          href={subskrypcje.href}
          aria-current={aktywna(subskrypcje.href) ? "page" : undefined}
          className={klasaPozycji(aktywna(subskrypcje.href))}
        >
          <subskrypcje.icon size={16} aria-hidden="true" />
          <span>{subskrypcje.label}</span>
          {counts.subskrypcje !== undefined && <span className={LICZNIK}>{counts.subskrypcje}</span>}
        </Link>
        <Link
          href={hasla.href}
          aria-current={aktywna(hasla.href) ? "page" : undefined}
          className={klasaPozycji(aktywna(hasla.href))}
        >
          <hasla.icon size={16} aria-hidden="true" />
          <span>{hasla.label}</span>
          {counts.hasla !== undefined && (
            <>
              {" "}
              <span className={LICZNIK}>{counts.hasla}</span>
            </>
          )}
        </Link>
        {pozostale.map(wiersz)}
        {pasKonca(false)}
      </div>

      {pinned.length > 0 && (
        <>
          <div className={cn(GRUPA, "flex items-center gap-1 px-2 pt-4 pb-1")}>
            Przypięte nawyki
            <ChevronDown size={12} aria-hidden="true" />
          </div>
          {pinned.map((h) => {
            const href = `/nawyki/${h.id}`;
            return (
              <Link
                key={h.id}
                href={href}
                aria-current={aktywna(href) ? "page" : undefined}
                className={klasaPozycji(aktywna(href))}
              >
                <span
                  aria-hidden="true"
                  className={cn("grid size-4 flex-none place-items-center rounded-[5px]", kolorNawyku(h.percent))}
                >
                  <Check size={10} strokeWidth={3} />
                </span>
                <span className="min-w-0 flex-1 truncate">{h.name}</span>
                <span className={LICZNIK} aria-label={`${h.percent}% dni w tym miesiącu`}>
                  {`${h.percent}%`}
                </span>
              </Link>
            );
          })}
        </>
      )}

      <div className="min-h-6 flex-1" />
      <HelpMenu email={user.email} />
      {/* Web prowadzi wprost do „Ogólne” (/ustawienia to na telefonie indeks), ale aktywna jest każda podstrona /ustawienia */}
      <Link
        href="/ustawienia/ogolne"
        aria-current={ustawieniaAktywne ? "page" : undefined}
        className={klasaPozycji(ustawieniaAktywne)}
      >
        <Settings size={16} aria-hidden="true" />
        <span>Ustawienia</span>
      </Link>
      {/* Kosz zawsze czerwony; najechanie tło #fef2f2 */}
      <Link
        href="/ustawienia/kosz"
        aria-current={aktywna("/ustawienia/kosz") ? "page" : undefined}
        className={cn(
          POZYCJA,
          "text-[#b91c1c]",
          aktywna("/ustawienia/kosz") ? TLO_AKTYWNE : "hover:bg-[#fef2f2]",
        )}
      >
        <Trash2 size={16} aria-hidden="true" />
        Kosz
      </Link>
      <AccountPopover user={user} plan={plan} />
    </nav>
  );
}
