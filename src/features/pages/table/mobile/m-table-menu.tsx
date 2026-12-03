"use client";

import * as React from "react";
import Link from "next/link";
import {
  ArrowUpDown,
  Check,
  ChevronLeft,
  ChevronRight,
  EyeOff,
  LayoutGrid,
  List,
  ListFilter,
  Pencil,
  Plus,
  Trash2,
  Upload,
  X,
} from "lucide-react";

import { FormDialog, Switch } from "@/components/controls";
import { cn } from "@/lib/utils";
import { rowsForm } from "../../rows-label";
import type { PhoneTableApi } from "../page-table";

// Klasy z MNTableMenu: .mn-grp (grupa), .mn-r (wiersz 56 px), .mn-av.s (kafelek ikony 30 px), .mn-r .v (wartość)
const GRUPA = "m-0 flex-none overflow-hidden rounded-2xl border border-black/8 bg-white p-0";
const WIERSZ =
  "flex min-h-14 w-full cursor-pointer items-center gap-3 border-x-0 border-t-0 border-b border-black/6 bg-white px-3.5 py-2.5 text-left font-[inherit] text-[15px] text-foreground no-underline last:border-b-0 hover:bg-[#fafafa]";
const KAFELEK = "grid size-[30px] flex-none place-items-center rounded-[9px] bg-[#f4f4f5] text-[#3f3f46]";
const WARTOSC = "flex items-center gap-1 text-sm whitespace-nowrap text-[#6b6b73]";
// Okrągły przycisk 34 px z makiety (✕, wstecz); pseudo-element poszerza pole dotyku do 44 px
const KOLKO =
  "relative grid size-[34px] flex-none cursor-pointer place-items-center rounded-full border border-black/10 bg-white p-0 text-foreground after:absolute after:-inset-[5px] after:content-['']";

const dalej = <ChevronRight size={18} aria-hidden="true" className="flex-none text-[#a1a1aa]" />;

// Menu tabeli na telefonie (MNTableMenu.dc.html): arkusz z tytułem modułu i ✕, grupy Sortuj / Grupuj / Filtr,
// Kolumny / Nowa kolumna / Import z CSV i Kosz / Ukryj moduł. Sortuj, Grupuj i Kolumny otwierają podarkusz w tym
// samym oknie; zmiany idą od razu do aktywnego widoku (`patchView`, `setGroupBy`), jak pasek tabeli na webie.
// Filtr, Nowa kolumna i Import zamykają menu i wołają obsługę ekranu (jego arkusz); bez obsługi wiersza nie ma. Na końcu „Nazwa, ikona i usunięcie
// strony” (makieta go nie ma): zamyka menu i otwiera menu strony (`pageMenu`), które rysujemy zawsze obok arkusza,
// żeby jego okno usuwania przetrwało zamknięcie menu.
export function MTableMenu({
  open,
  title,
  api,
  onClose,
  onFilter,
  onAddField,
  onImport,
  trashCount,
  onHide,
  pageMenu,
}: {
  open: boolean;
  title: string;
  api: Pick<PhoneTableApi, "fields" | "view" | "patchView" | "setGroupBy" | "readOnly">;
  onClose: () => void;
  onFilter?: () => void;
  onAddField?: () => void;
  onImport?: () => void;
  // Liczba usuniętych wierszy modułu; bez niej „Kosz” nie pokazuje liczby
  trashCount?: number;
  onHide?: () => void;
  // Menu strony (PageMenu) sterowane z zewnątrz: otwarte i zamknięcie
  pageMenu?: (open: boolean, onClose: () => void) => React.ReactNode;
}) {
  const [pod, setPod] = React.useState<"menu" | "sortuj" | "grupuj" | "kolumny">("menu");
  const [strona, setStrona] = React.useState(false);
  const { fields, view } = api;

  function zamknij() {
    setPod("menu");
    onClose();
  }

  // Pierwszy klucz sortu, którego pole istnieje (jak przycisk „Sortuj” na webie)
  const klucz = view.sort.find((k) => fields.some((f) => f.id === k.field_id));
  const poleSortu = klucz ? fields.find((f) => f.id === klucz.field_id) : undefined;
  const poleGrupy = fields.find((f) => f.id === view.groupBy);
  const ukryte = view.hiddenFieldIds.filter((id) => fields.some((f) => f.id === id));
  const formaFiltrow = rowsForm(view.filters.length);

  const wiersz = (
    ikona: React.ReactNode,
    nazwa: string,
    wartosc: React.ReactNode,
    onClick: () => void,
  ) => (
    <button type="button" onClick={onClick} className={WIERSZ}>
      <span aria-hidden="true" className={KAFELEK}>
        {ikona}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{nazwa}</span>
      <span className={WARTOSC}>
        {wartosc}
        {dalej}
      </span>
    </button>
  );

  // Pozycja wyboru w podarkuszu Sortuj i Grupuj
  const wybor = (klucz: string, nazwa: string, zaznaczone: boolean, onClick: () => void, dopisek?: string) => (
    <button key={klucz} type="button" role="menuitemradio" aria-checked={zaznaczone} onClick={onClick} className={WIERSZ}>
      <span className="min-w-0 flex-1 truncate">{nazwa}</span>
      {dopisek && <span className={WARTOSC}>{dopisek}</span>}
      {zaznaczone && <Check size={18} aria-hidden="true" className="flex-none text-[#3f7350]" />}
    </button>
  );

  let tresc: React.ReactNode;
  if (pod === "sortuj") {
    tresc = (
      <div role="menu" aria-label="Sortuj według" className={GRUPA}>
        {wybor("brak", "Bez sortowania", !poleSortu, () => void api.patchView({ sort: [] }))}
        {/* Sekretów (szyfrogramów) się nie sortuje; drugie stuknięcie sortowanego pola odwraca kierunek */}
        {fields
          .filter((f) => f.type !== "secret")
          .map((f) => {
            const sortowane = poleSortu?.id === f.id;
            return wybor(
              f.id,
              f.name,
              sortowane,
              () =>
                void api.patchView({
                  sort: [{ field_id: f.id, dir: sortowane && klucz?.dir === "asc" ? "desc" : "asc" }],
                }),
              sortowane ? (klucz?.dir === "asc" ? "↑" : "↓") : undefined,
            );
          })}
      </div>
    );
  } else if (pod === "grupuj") {
    tresc = (
      <div role="menu" aria-label="Grupuj według" className={GRUPA}>
        {wybor("brak", "Brak", !poleGrupy, () => void api.setGroupBy(null))}
        {fields
          .filter((f) => f.type === "select" || f.type === "status")
          .map((f) => wybor(f.id, f.name, poleGrupy?.id === f.id, () => void api.setGroupBy(f.id)))}
      </div>
    );
  } else if (pod === "kolumny") {
    tresc = (
      <div className={GRUPA}>
        {fields.map((f) => {
          const widoczne = !ukryte.includes(f.id);
          return (
            <div key={f.id} className={cn(WIERSZ, "cursor-default")}>
              <span className="min-w-0 flex-1 truncate">{f.name}</span>
              {/* Tytuł jest zawsze widoczny */}
              <Switch
                checked={widoczne}
                ariaLabel={f.name}
                disabled={f.isTitle}
                onChange={() =>
                  void api.patchView({
                    hidden_field_ids: widoczne ? [...ukryte, f.id] : ukryte.filter((id) => id !== f.id),
                  })
                }
              />
            </div>
          );
        })}
      </div>
    );
  } else {
    tresc = (
      <>
        <div className={GRUPA}>
          {wiersz(
            <ArrowUpDown size={16} />,
            "Sortuj",
            poleSortu ? `${poleSortu.name} ${klucz?.dir === "asc" ? "↑" : "↓"}` : "Brak",
            () => setPod("sortuj"),
          )}
          {wiersz(<List size={16} />, "Grupuj", poleGrupy ? poleGrupy.name : "Brak", () => setPod("grupuj"))}
          {onFilter &&
            wiersz(
              <ListFilter size={16} />,
              "Filtr",
              view.filters.length === 0
                ? "Brak"
                : `${view.filters.length} ${formaFiltrow === "one" ? "aktywny" : formaFiltrow === "few" ? "aktywne" : "aktywnych"}`,
              () => {
                zamknij();
                onFilter();
              },
            )}
        </div>
        <div className={GRUPA}>
          {wiersz(<LayoutGrid size={16} />, "Kolumny", `${fields.length - ukryte.length} z ${fields.length}`, () =>
            setPod("kolumny"),
          )}
          {!api.readOnly && onAddField && wiersz(<Plus size={16} />, "Nowa kolumna", null, () => {
              zamknij();
              onAddField();
            })}
          {!api.readOnly && onImport && wiersz(<Upload size={16} />, "Import z CSV", null, () => {
              zamknij();
              onImport();
            })}
        </div>
        <div className={GRUPA}>
          <Link href="/ustawienia/kosz" className={WIERSZ}>
            <span aria-hidden="true" className={KAFELEK}>
              <Trash2 size={16} />
            </span>
            <span className="min-w-0 flex-1 truncate font-medium">Kosz</span>
            <span className={WARTOSC}>
              {trashCount}
              {dalej}
            </span>
          </Link>
          {onHide && (
            <button type="button" onClick={onHide} className={WIERSZ}>
              <span aria-hidden="true" className={cn(KAFELEK, "bg-[#fef2f2] text-[#b91c1c]")}>
                <EyeOff size={16} />
              </span>
              <span className="flex min-w-0 flex-1 flex-col gap-px">
                <span className="truncate font-medium">Ukryj moduł</span>
                <span className="truncate text-[13px] text-[#6b6b73]">Wróci w Więcej → Moduły</span>
              </span>
              {dalej}
            </button>
          )}
        </div>
        {pageMenu && (
          <div className={GRUPA}>
            {wiersz(<Pencil size={16} />, "Nazwa, ikona i usunięcie strony", null, () => {
              zamknij();
              setStrona(true);
            })}
          </div>
        )}
      </>
    );
  }

  return (
    <>
      <FormDialog
        open={open}
        onOpenChange={(o) => {
          if (!o) zamknij();
        }}
        title={pod === "sortuj" ? "Sortuj" : pod === "grupuj" ? "Grupuj" : pod === "kolumny" ? "Kolumny" : title}
        titleClassName="max-[799px]:text-[19px] max-[799px]:font-bold"
        phoneClose={false}
        headerAction={
          <div className="flex gap-2 min-[800px]:hidden">
            {pod !== "menu" && (
              <button type="button" aria-label="Wróć" onClick={() => setPod("menu")} className={KOLKO}>
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            )}
            <button type="button" aria-label="Zamknij" onClick={zamknij} className={KOLKO}>
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        }
      >
        <div className="flex flex-col gap-3.5 pb-[max(20px,env(safe-area-inset-bottom))]">{tresc}</div>
      </FormDialog>
      {pageMenu?.(strona, () => setStrona(false))}
    </>
  );
}
