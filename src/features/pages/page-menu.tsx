"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Ellipsis,
  Pencil,
  Smile,
  Star,
  Trash2,
} from "lucide-react";

import {
  ActionPopover,
  MENU_ITEM,
  MENU_ITEM_DANGER,
  MENU_SEPARATOR,
} from "@/components/controls";
import { cn } from "@/lib/utils";
import { DeletePageDialog } from "./delete-page-dialog";
import { IconPicker } from "./icon-picker";
import type { PageSummary } from "./load-pages";
import type { PagesStore } from "./use-pages-store";

// Skrót po prawej (.mi-sc)
const SKROT = "ml-auto text-xs tracking-[0.06em] text-muted-foreground";

// Menu strony (S2PageMenu.dc.html, S2Sidebar.dc.html): na webie dymek 240 px przy „⋯” strony w pasku bocznym
// (w nagłówku strony go nie ma), z ikonami lucide 16 px jak makieta.
// Kolejność: „Przenieś w górę / w dół” (NWSidebar, obok przeciągania — WCAG 2.5.7).
// `pages` to cała lista w kolejności (dla „Przenieś wyżej / niżej”), `store` — optymistyczne zmiany.
export function PageMenu({
  page,
  pages,
  store,
  onRename,
  triggerClassName,
}: {
  page: PageSummary;
  pages: PageSummary[];
  store: PagesStore;
  onRename: () => void;
  triggerClassName?: string;
}) {
  const router = useRouter();
  const sciezka = usePathname();
  const [otwarte, setOtwarte] = React.useState(false);
  const [widok, setWidok] = React.useState<"menu" | "ikony">("menu");
  const [usuwanie, setUsuwanie] = React.useState(false);

  const tytul = page.title.trim() === "" ? "Bez tytułu" : page.title;
  // „Przenieś wyżej / niżej” działa w obrębie sekcji strony (Ulubione albo pozostałe);
  // ukryte moduły pomijamy, żeby przesunięcie zawsze było widać
  const sekcja = pages.filter((p) => p.favorite === page.favorite && !p.hidden);
  const indeks = sekcja.findIndex((p) => p.id === page.id);

  function zmienOtwarcie(nowe: boolean) {
    setOtwarte(nowe);
    // Po zamknięciu następne otwarcie zaczyna od listy pozycji
    if (!nowe) setWidok("menu");
  }

  function przenies(kierunek: -1 | 1) {
    const sasiad = sekcja[indeks + kierunek];
    if (indeks < 0 || sasiad === undefined) return;
    // Zamiana miejscami z sąsiadem z tej samej sekcji w pełnej kolejności stron
    const ids = pages.map((p) => p.id);
    const a = ids.indexOf(page.id);
    const b = ids.indexOf(sasiad.id);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    void store.reorder(ids);
  }

  const ikony = {
    nazwa: <Pencil size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
    ikona: <Smile size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
    dalej: <ChevronRight size={14} aria-hidden="true" className="flex-none text-muted-foreground" />,
    ulubione: <Star size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
    usun: <Trash2 size={16} aria-hidden="true" className="flex-none" />,
    wstecz: <ChevronLeft size={16} aria-hidden="true" />,
  };

  const zawartosc =
    widok === "ikony" ? (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5">
          {/* .btng.ic.xs */}
          <button
            type="button"
            aria-label="Wróć do menu"
            onClick={() => setWidok("menu")}
            className="inline-flex size-6 flex-none cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent p-0 font-[inherit] text-foreground outline-none hover:bg-accent focus-visible:shadow-focus max-[799px]:size-11"
          >
            {ikony.wstecz}
          </button>
          <span className="text-sm font-medium">Zmień ikonę</span>
        </div>
        <IconPicker
          value={page.icon}
          onPick={(ikona) => {
            zmienOtwarcie(false);
            if (ikona !== page.icon) void store.setIcon(page.id, ikona);
          }}
        />
      </div>
    ) : (
      <div role="menu" aria-label={`Strona ${tytul}`}>
        <button
          type="button"
          role="menuitem"
          className={MENU_ITEM}
          onClick={() => {
            zmienOtwarcie(false);
            onRename();
          }}
        >
          {ikony.nazwa}
          <span className="flex-1">Zmień nazwę</span>
          <span className={SKROT}>F2</span>
        </button>
        <button
          type="button"
          role="menuitem"
          className={MENU_ITEM}
          onClick={() => setWidok("ikony")}
        >
          {ikony.ikona}
          <span className="flex-1">Zmień ikonę</span>
          {ikony.dalej}
        </button>
        <button
          type="button"
          role="menuitem"
          className={MENU_ITEM}
          onClick={() => {
            zmienOtwarcie(false);
            void store.setFavorite(page.id, !page.favorite);
          }}
        >
          {/* Gwiazdka to tylko ikona (aria-hidden) — nazwa pozycji bez „★” */}
          {ikony.ulubione}
          <span className="flex-1">
            {page.favorite ? "Usuń z ulubionych" : "Dodaj do ulubionych"}
          </span>
        </button>
        {(
          [
            ["Przenieś w górę", ChevronUp, -1, indeks <= 0],
            ["Przenieś w dół", ChevronDown, 1, indeks < 0 || indeks >= sekcja.length - 1],
          ] as const
        ).map(([nazwa, Ikona, kierunek, wylaczone]) => (
            <button
              key={nazwa}
              type="button"
              role="menuitem"
              // aria-disabled (nie disabled): pozycja zostaje w kolejności klawiatury, jak w makiecie
              aria-disabled={wylaczone}
              className={cn(MENU_ITEM, "aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
              onClick={() => {
                if (wylaczone) return;
                zmienOtwarcie(false);
                przenies(kierunek);
              }}
            >
              <Ikona size={16} aria-hidden="true" className="flex-none text-muted-foreground" />
              <span className="flex-1">{nazwa}</span>
            </button>
          ))}
        <div className={MENU_SEPARATOR} />
        <button
          type="button"
          role="menuitem"
          className={cn(MENU_ITEM, MENU_ITEM_DANGER)}
          onClick={() => {
            zmienOtwarcie(false);
            setUsuwanie(true);
          }}
        >
          {ikony.usun}
          <span className="flex-1">Usuń stronę</span>
        </button>
      </div>
    );

  const przycisk = (
    <button
      type="button"
      aria-label={`Menu strony ${tytul}`}
      aria-haspopup="menu"
      aria-expanded={otwarte}
      className={
        triggerClassName ??
        "flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground outline-none hover:bg-accent focus-visible:shadow-focus aria-expanded:bg-accent"
      }
    >
      <Ellipsis size={16} aria-hidden="true" />
    </button>
  );

  return (
    <>
      <ActionPopover
        trigger={przycisk}
        open={otwarte}
        onOpenChange={zmienOtwarcie}
        // Menu 240 px (.pop, padding 4 px); wybór ikony 300 px z odstępem 8 px jak w CSidebar
        width={widok === "ikony" ? 300 : 240}
        className={widok === "menu" ? "p-1" : "p-2"}
        ariaLabel={`Menu strony ${tytul}`}
      >
        {zawartosc}
      </ActionPopover>
      <DeletePageDialog
        page={page}
        open={usuwanie}
        onOpenChange={setUsuwanie}
        // Usuwana strona jest otwarta: przechodzimy na /wiecej, zanim wróci odpowiedź. Nawigacja wypiera
        // trwającą akcję z kolejki routera, więc odświeżona trasa (404 usuniętej strony) się nie pokaże
        onDeleteStart={() => {
          if (sciezka === `/strony/${page.id}`) router.replace("/wiecej");
        }}
        onDeleted={() => store.removeLocal(page.id)}
      />
    </>
  );
}
