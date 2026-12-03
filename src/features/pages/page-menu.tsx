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
  Button,
  FIELD,
  FormDialog,
  MENU_ITEM,
  MENU_ITEM_DANGER,
  MENU_SEPARATOR,
} from "@/components/controls";
import { cn } from "@/lib/utils";
import { DeletePageDialog } from "./delete-page-dialog";
import { IconPicker } from "./icon-picker";
import { PageIcon } from "./page-icon";
import type { PageSummary } from "./load-pages";
import type { PagesStore } from "./use-pages-store";

const POZYCJA = MENU_ITEM;
// Telefon (CMPageMenu): pozycja to .m-row 44 px bez ikon, z linią pod spodem
const POZYCJA_ARKUSZA =
  "m-row min-h-11 w-full cursor-pointer border-x-0 border-t-0 bg-transparent px-4 text-left font-[inherit] text-base text-foreground hover:bg-panel";
// Skrót po prawej (.mi-sc)
const SKROT = "ml-auto text-xs tracking-[0.06em] text-muted-foreground";

// Menu strony (S2PageMenu.dc.html, S2Sidebar.dc.html): na webie dymek 240 px przy „⋯” strony w pasku bocznym
// (w nagłówku strony go nie ma), z `sheet` arkusz od dołu (telefon,
// CMPageMenu.dc.html: pozycje .m-row 44 px bez ikon).
// Web ma ikony lucide 16 px jak makieta.
// Kolejność: na webie „Przenieś w górę / w dół” (NWSidebar, obok przeciągania — WCAG 2.5.7), w arkuszu strzałki.
// `pages` to cała lista w kolejności (dla „Przenieś wyżej / niżej”), `store` — optymistyczne zmiany.
export function PageMenu({
  page,
  pages,
  store,
  onRename,
  sheet = false,
  triggerClassName,
  triggerLabel,
  meta,
  open,
  onOpenChange,
}: {
  page: PageSummary;
  pages: PageSummary[];
  store: PagesStore;
  onRename: () => void;
  sheet?: boolean;
  triggerClassName?: string;
  // Własna etykieta przycisku (telefon: „Więcej”); domyślnie z tytułem strony
  triggerLabel?: string;
  // Telefon: dopisek pod nazwą w nagłówku arkusza, np. „11 wierszy · 5 pól”
  meta?: string;
  // Arkusz sterowany z zewnątrz (MTableMenu, „Nazwa, ikona i usunięcie strony”): bez własnego przycisku
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const sciezka = usePathname();
  const [otwarteWlasne, setOtwarteWlasne] = React.useState(false);
  const otwarte = open ?? otwarteWlasne;
  const setOtwarte = onOpenChange ?? setOtwarteWlasne;
  const [widok, setWidok] = React.useState<"menu" | "ikony" | "nazwa">("menu");
  // Telefon: szkic nazwy w arkuszu „Zmień nazwę”
  const [szkicNazwy, setSzkicNazwy] = React.useState("");
  const [usuwanie, setUsuwanie] = React.useState(false);

  const tytul = page.title.trim() === "" ? "Bez tytułu" : page.title;
  // „Przenieś wyżej / niżej” działa w obrębie sekcji strony (Ulubione albo pozostałe), jak listy na telefonie;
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

  // Ikony pozycji: tylko web (lucide, muted-foreground); arkusz telefonu ma same napisy jak CMPageMenu
  const ikony = sheet
    ? { nazwa: null, ikona: null, dalej: null, usun: null, ulubione: null, wstecz: "←" }
    : {
        nazwa: <Pencil size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
        ikona: <Smile size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
        dalej: <ChevronRight size={14} aria-hidden="true" className="flex-none text-muted-foreground" />,
        ulubione: <Star size={16} aria-hidden="true" className="flex-none text-muted-foreground" />,
        usun: <Trash2 size={16} aria-hidden="true" className="flex-none" />,
        wstecz: <ChevronLeft size={16} aria-hidden="true" />,
      };
  const pozycja = sheet ? POZYCJA_ARKUSZA : POZYCJA;

  const zawartosc =
    widok === "nazwa" ? (
      // Telefon (CMPageMenu, „Zmień nazwę”): pole nazwy i „Anuluj · Zapisz”; zapis idzie przez magazyn stron
      <div className="flex flex-col gap-3">
        <h2 className="m-0 text-lg font-semibold">Zmień nazwę</h2>
        <label className="flex flex-col gap-2 text-sm font-medium text-foreground">
          Nazwa strony
          <input
            type="text"
            value={szkicNazwy}
            maxLength={200}
            placeholder="Bez tytułu"
            onChange={(e) => setSzkicNazwy(e.target.value)}
            className={FIELD}
          />
        </label>
        <div className="grid grid-cols-2 gap-2.5">
          <Button onClick={() => setWidok("menu")}>Anuluj</Button>
          <Button
            variant="primary"
            onClick={() => {
              zmienOtwarcie(false);
              if (szkicNazwy !== page.title) void store.rename(page.id, szkicNazwy);
            }}
          >
            Zapisz
          </Button>
        </div>
      </div>
    ) : widok === "ikony" ? (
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
        {/* Telefon: ikona strony i dopisek „N wierszy · M pól” pod tytułem arkusza */}
        {sheet && (
          <div className="flex items-center gap-2.5 px-4 pt-1 pb-2.5">
            <span
              aria-hidden="true"
              className="grid size-9 flex-none place-items-center rounded-md border border-border bg-white text-muted-foreground shadow-xs"
            >
              <PageIcon icon={page.icon} size={18} />
            </span>
            <span className="text-xs text-muted-foreground tabular-nums">{meta ?? ""}</span>
          </div>
        )}
        <button
          type="button"
          role="menuitem"
          className={pozycja}
          onClick={() => {
            if (sheet) {
              // Telefon: nazwę zmienia się w arkuszu (bez przenoszenia fokusu na tytuł strony)
              setSzkicNazwy(page.title);
              setWidok("nazwa");
              return;
            }
            zmienOtwarcie(false);
            onRename();
          }}
        >
          {ikony.nazwa}
          <span className="flex-1">Zmień nazwę</span>
          {!sheet && <span className={SKROT}>F2</span>}
        </button>
        <button
          type="button"
          role="menuitem"
          className={pozycja}
          onClick={() => setWidok("ikony")}
        >
          {ikony.ikona}
          <span className="flex-1">Zmień ikonę</span>
          {ikony.dalej}
        </button>
        {/* Tylko arkusz (telefon); makieta nie ma tej pozycji, ale telefon nie ma innego sposobu na zmianę kolejności */}
        {sheet && (
          <div className="m-row min-h-11 px-4">
            <span className="flex-1">Przenieś wyżej / niżej</span>
            <button
              type="button"
              aria-label="Przenieś wyżej"
              disabled={indeks <= 0}
              onClick={() => przenies(-1)}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded border border-input bg-white font-mono text-[11px] text-soft-foreground disabled:cursor-default disabled:opacity-40"
            >
              ↑
            </button>
            <button
              type="button"
              aria-label="Przenieś niżej"
              disabled={indeks < 0 || indeks >= sekcja.length - 1}
              onClick={() => przenies(1)}
              className="inline-flex size-11 cursor-pointer items-center justify-center rounded border border-input bg-white font-mono text-[11px] text-soft-foreground disabled:cursor-default disabled:opacity-40"
            >
              ↓
            </button>
          </div>
        )}
        <button
          type="button"
          role="menuitem"
          className={pozycja}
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
        {!sheet &&
          (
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
              className={cn(POZYCJA, "aria-disabled:cursor-not-allowed aria-disabled:opacity-50")}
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
        {!sheet && <div className={MENU_SEPARATOR} />}
        <button
          type="button"
          role="menuitem"
          className={cn(pozycja, sheet ? "text-destructive-foreground" : MENU_ITEM_DANGER)}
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
      aria-label={triggerLabel ?? `Menu strony ${tytul}`}
      aria-haspopup="menu"
      aria-expanded={otwarte}
      onClick={sheet ? () => zmienOtwarcie(true) : undefined}
      className={
        triggerClassName ??
        "flex size-6 cursor-pointer items-center justify-center rounded-[8px] border-0 bg-transparent text-foreground outline-none hover:bg-accent focus-visible:shadow-focus aria-expanded:bg-accent"
      }
    >
      <Ellipsis size={sheet ? 20 : 16} aria-hidden="true" />
    </button>
  );

  return (
    <>
      {sheet ? (
        <>
          {open === undefined && przycisk}
          <FormDialog open={otwarte} onOpenChange={zmienOtwarcie} title={tytul}>
            {zawartosc}
          </FormDialog>
        </>
      ) : (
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
      )}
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
